// API tests: npm test
// Uses a throw-away in-memory database and a temporary upload folder,
// so it never touches the real demo data.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DB_PATH = ':memory:';
process.env.UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'helpigo-test-'));
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-that-is-long-enough';
process.env.AUTO_VERIFY_HELPERS = 'false';

const bcrypt = require('bcryptjs');
const { server } = require('../server');
const db = require('../db');

let base;
const tokens = {};

// 1x1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const image = () => new Blob([PNG], { type: 'image/png' });

async function call(method, url, token, body) {
  const isForm = body instanceof FormData;
  const res = await fetch(base + url, {
    method,
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body && !isForm ? { 'Content-Type': 'application/json' } : {})
    },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

const TASK = {
  service: 'custom',
  notes: 'Pay my electricity bill at the DESCO office',
  pickup: 'DESCO office, Lalmatia',
  dropoff: 'House 12, Road 5, Mohammadpur',
  area: 'Mohammadpur',
  distance_km: 2,
  shopping_est: 300
};

before(async () => {
  await new Promise(resolve => server.listen(0, resolve));
  base = `http://127.0.0.1:${server.address().port}`;

  // Admins cannot sign up – they are created by the operator (here: directly in the DB)
  db.prepare(`INSERT INTO users (role, name, phone, area, password_hash) VALUES ('admin', 'Admin', '01700000000', 'Dhanmondi', ?)`)
    .run(bcrypt.hashSync('password123', 4));
});

after(() => {
  server.close();
  fs.rmSync(process.env.UPLOAD_DIR, { recursive: true, force: true });
});

test('health check', async () => {
  const r = await call('GET', '/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
});

test('customer and helper can sign up; admin logs in', async () => {
  const c = new FormData();
  Object.entries({ role: 'customer', name: 'Tania Rahman', phone: '01711111111', area: 'Mohammadpur', password: 'password123' })
    .forEach(([k, v]) => c.append(k, v));
  let r = await call('POST', '/api/auth/register', null, c);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  tokens.customer = r.body.token;

  const h = new FormData();
  Object.entries({ role: 'helper', name: 'Rafiq Ahmed', phone: '01722222222', area: 'Mirpur', password: 'password123',
    nid: '1234567890', travel: 'rickshaw' }).forEach(([k, v]) => h.append(k, v));
  ['nid_front', 'nid_back', 'photo'].forEach(f => h.append(f, image(), f + '.png'));
  r = await call('POST', '/api/auth/register', null, h);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  tokens.helper = r.body.token;
  tokens.helperId = r.body.user.id;

  r = await call('POST', '/api/auth/login', null, { identifier: '01700000000', role: 'admin', password: 'password123' });
  assert.equal(r.status, 200);
  tokens.admin = r.body.token;
});

test('duplicate phone is rejected', async () => {
  const c = new FormData();
  Object.entries({ role: 'customer', name: 'Someone', phone: '01711111111', area: 'Mirpur', password: 'password123' })
    .forEach(([k, v]) => c.append(k, v));
  const r = await call('POST', '/api/auth/register', null, c);
  assert.equal(r.status, 409);
});

test('quote = shopping + ৳100 + ৳15/km + transport + ৳10', async () => {
  const r = await call('POST', '/api/tasks/quote', tokens.customer, { distance_km: 2, shopping_est: 300 });
  assert.equal(r.status, 200);
  assert.equal(r.body.vehicle, 'rickshaw');           // 2 km → rickshaw by default
  assert.equal(r.body.total, 300 + 100 + 30 + 60 + 10);
  assert.equal(r.body.helperEarning, 130);
});

test('a custom task needs a real description', async () => {
  const r = await call('POST', '/api/tasks', tokens.customer, { ...TASK, notes: 'help' });
  assert.equal(r.status, 400);
  assert.ok(r.body.errors.notes);
});

test('customer posts a custom task; only one active task at a time', async () => {
  let r = await call('POST', '/api/tasks', tokens.customer, TASK);
  assert.equal(r.status, 201);
  assert.equal(r.body.task.serviceKey, 'custom');
  tokens.taskId = r.body.task.id;

  r = await call('POST', '/api/tasks', tokens.customer, TASK);
  assert.equal(r.status, 409);
});

test('unverified helper cannot accept; admin sees NID and verifies', async () => {
  let r = await call('POST', `/api/helper/requests/${tokens.taskId}/accept`, tokens.helper);
  assert.equal(r.status, 403);

  r = await call('GET', '/api/admin/helpers?status=pending', tokens.admin);
  assert.equal(r.body.length, 1);
  assert.equal(r.body[0].hasNidFront, true);

  const nid = await fetch(`${base}/api/files/helper/${tokens.helperId}/nid_front`, { headers: { Authorization: 'Bearer ' + tokens.admin } });
  assert.equal(nid.status, 200);

  r = await call('POST', `/api/admin/helpers/${tokens.helperId}/verify`, tokens.admin, { verified: true });
  assert.equal(r.body.verified, true);
});

test('NID images are private', async () => {
  const res = await fetch(`${base}/api/files/helper/${tokens.helperId}/nid_front`, { headers: { Authorization: 'Bearer ' + tokens.customer } });
  assert.equal(res.status, 403);
});

test('full task flow: accept → receipt → extra fare → complete → rating', async () => {
  const id = tokens.taskId;

  let r = await call('GET', '/api/helper/dashboard', tokens.helper);
  assert.ok(r.body.requests.some(x => x.id === id && x.details.includes('DESCO')));

  r = await call('POST', `/api/helper/requests/${id}/accept`, tokens.helper);
  assert.equal(r.status, 200);

  r = await call('POST', `/api/helper/tasks/${id}/status`, tokens.helper);
  assert.equal(r.body.active.status, 'pickup');

  r = await call('POST', `/api/helper/tasks/${id}/status`, tokens.helper);
  assert.equal(r.status, 400, 'receipt is required before delivery');

  const form = new FormData();
  form.append('receipt', image(), 'receipt.png');
  form.append('amount', '280');
  r = await call('POST', `/api/helper/tasks/${id}/receipt`, tokens.helper, form);
  assert.equal(r.status, 200);

  r = await call('POST', `/api/helper/tasks/${id}/expenses`, tokens.helper, { amount: 90, note: 'Traffic' });
  assert.equal(r.status, 201);

  r = await call('POST', `/api/helper/tasks/${id}/status`, tokens.helper);
  assert.equal(r.body.active.status, 'delivery');

  r = await call('POST', `/api/helper/tasks/${id}/complete`, tokens.helper);
  assert.equal(r.status, 409, 'cannot finish while an expense waits for approval');

  r = await call('POST', `/api/tasks/${id}/approve`, tokens.customer);
  assert.equal(r.body.total, 280 + 100 + 30 + 90 + 10, 'actual receipt + approved fare replace the estimates');

  r = await call('POST', `/api/helper/tasks/${id}/complete`, tokens.helper);
  assert.equal(r.status, 200);
  assert.equal(r.body.earned, 130);

  r = await call('POST', `/api/tasks/${id}/rating`, tokens.customer, { rating: 5 });
  assert.equal(r.status, 200);
  r = await call('POST', `/api/tasks/${id}/rating`, tokens.customer, { rating: 4 });
  assert.equal(r.status, 409, 'rate only once');
});

test('admin stats include platform revenue and custom tasks', async () => {
  const r = await call('GET', '/api/admin/stats', tokens.admin);
  assert.equal(r.status, 200);
  assert.equal(r.body.platformRevenue, 10);
  assert.equal(r.body.tasks.custom, 1);
  assert.equal(r.body.tasks.completed, 1);
});

test('roles are enforced', async () => {
  assert.equal((await call('GET', '/api/admin/stats', tokens.customer)).status, 403);
  assert.equal((await call('GET', '/api/helper/dashboard', tokens.customer)).status, 403);
  assert.equal((await call('GET', '/api/customer/dashboard', null)).status, 401);
});

test('admin can cancel an active task', async () => {
  let r = await call('POST', '/api/tasks', tokens.customer, { ...TASK, service: 'grocery', notes: '' });
  const id = r.body.task.id;
  r = await call('POST', `/api/admin/tasks/${id}/cancel`, tokens.admin);
  assert.equal(r.body.cancelled, true);
  r = await call('POST', `/api/admin/tasks/${id}/cancel`, tokens.admin);
  assert.equal(r.status, 409);
});

test('blocked user is locked out at once, unblocked user is back', async () => {
  const users = (await call('GET', '/api/admin/users?role=customer', tokens.admin)).body;
  const id = users[0].id;

  await call('POST', `/api/admin/users/${id}/block`, tokens.admin, { blocked: true });
  assert.equal((await call('GET', '/api/customer/dashboard', tokens.customer)).status, 403, 'existing token stops working');
  const login = await call('POST', '/api/auth/login', null, { identifier: '01711111111', role: 'customer', password: 'password123' });
  assert.equal(login.status, 403);

  await call('POST', `/api/admin/users/${id}/block`, tokens.admin, { blocked: false });
  assert.equal((await call('GET', '/api/customer/dashboard', tokens.customer)).status, 200);
});

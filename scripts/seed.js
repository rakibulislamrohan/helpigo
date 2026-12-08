// Demo data for the showcase (password for every account: password123)
//
//   npm run seed           add demo accounts + sample tasks (keeps existing data)
//   npm run seed:reset     wipe ALL data first, then seed (a clean demo before presenting)
//
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { UPLOAD_DIR } = require('../lib/upload');
const { quote } = require('../lib/pricing');

const RESET = process.argv.includes('--reset');

if (RESET) {
  db.transaction(() => {
    ['notifications', 'expenses', 'task_rejections', 'tasks', 'addresses', 'helper_profiles', 'users']
      .forEach(t => db.prepare(`DELETE FROM ${t}`).run());
    db.prepare(`DELETE FROM sqlite_sequence`).run();
  })();
  // remove uploaded files (receipts, NID images) – keep .gitkeep
  for (const f of fs.readdirSync(UPLOAD_DIR)) if (f !== '.gitkeep') fs.unlinkSync(path.join(UPLOAD_DIR, f));
  console.log('Database and uploads cleared.');
}

/* ---------- Accounts ---------- */
const hash = bcrypt.hashSync('password123', 10);
const addUser = (role, name, phone, area, email = null) =>
  db.prepare('INSERT OR IGNORE INTO users (role, name, phone, email, area, password_hash) VALUES (?, ?, ?, ?, ?, ?)')
    .run(role, name, phone, email, area, hash);
const idOf = phone => db.prepare('SELECT id FROM users WHERE phone = ?').get(phone).id;

addUser('admin',    'HelpiGo Admin',  '01700000000', 'Dhanmondi', 'admin@helpigo.test');
addUser('customer', 'Tania Rahman',   '01711111111', 'Mohammadpur');
addUser('customer', 'Nusrat Karim',   '01733333333', 'Mirpur');
addUser('helper',   'Rafiq Ahmed',    '01722222222', 'Mirpur');
addUser('helper',   'Shakil Hossain', '01744444444', 'Dhanmondi');

const tania = idOf('01711111111'), nusrat = idOf('01733333333');
const rafiq = idOf('01722222222'), shakil = idOf('01744444444');

/* Sample NID card images for the pending helper (clearly marked as sample data) */
function sampleCard(file, side) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
  <rect width="640" height="400" rx="24" fill="#E0F4F2"/><rect x="16" y="16" width="608" height="368" rx="18" fill="#fff" stroke="#009688" stroke-width="3"/>
  <text x="40" y="70" font-family="Arial" font-size="26" font-weight="700" fill="#102A43">NATIONAL ID CARD – ${side}</text>
  <text x="40" y="104" font-family="Arial" font-size="16" fill="#E5484D" font-weight="700">SAMPLE FOR DEMO – NOT A REAL DOCUMENT</text>
  ${side === 'FRONT'
    ? `<rect x="40" y="140" width="150" height="190" rx="10" fill="#DBE8EE"/><circle cx="115" cy="210" r="38" fill="#B9CDDC"/><rect x="65" y="260" width="100" height="50" rx="25" fill="#B9CDDC"/>
       <text x="220" y="180" font-family="Arial" font-size="20" fill="#52687D">Name</text><text x="220" y="210" font-family="Arial" font-size="24" font-weight="700" fill="#102A43">Shakil Hossain</text>
       <text x="220" y="260" font-family="Arial" font-size="20" fill="#52687D">NID No.</text><text x="220" y="290" font-family="Arial" font-size="24" font-weight="700" fill="#102A43">9876543210</text>`
    : `<text x="40" y="180" font-family="Arial" font-size="20" fill="#52687D">Address</text><text x="40" y="212" font-family="Arial" font-size="22" fill="#102A43">Road 7, Dhanmondi, Dhaka</text>
       <rect x="40" y="260" width="560" height="70" fill="#102A43" opacity=".85"/>`}
</svg>`;
  fs.writeFileSync(path.join(UPLOAD_DIR, file), svg);
  return file;
}

db.prepare(`INSERT OR IGNORE INTO helper_profiles (user_id, travel, nid, verified, available) VALUES (?, ?, ?, 1, 1)`)
  .run(rafiq, JSON.stringify(['rickshaw', 'motorcycle']), '1234567890');
db.prepare(`INSERT OR IGNORE INTO helper_profiles (user_id, travel, nid, nid_front, nid_back, verified, available) VALUES (?, ?, ?, ?, ?, 0, 1)`)
  .run(shakil, JSON.stringify(['walking', 'rickshaw']), '9876543210',
       sampleCard('sample-nid-front.svg', 'FRONT'), sampleCard('sample-nid-back.svg', 'BACK'));

if (!db.prepare('SELECT 1 FROM addresses WHERE user_id = ?').get(tania)) {
  db.prepare('INSERT INTO addresses (user_id, label, line) VALUES (?, ?, ?)').run(tania, 'Home', 'House 12, Road 5, Mohammadpur');
  db.prepare('INSERT INTO addresses (user_id, label, line) VALUES (?, ?, ?)').run(tania, 'Office', 'Road 11, Gulshan 2');
}
db.prepare(`UPDATE users SET payment_method = 'bKash' WHERE id = ?`).run(tania);

/* ---------- Tasks ----------
   Tania (customer) and Rafiq (helper) start with NO active task, so the live demo
   can begin with "post a custom task" straight away. */
if (!db.prepare('SELECT 1 FROM tasks').get()) {
  const ins = db.prepare(`INSERT INTO tasks (customer_id, helper_id, service, pickup, dropoff, area, km, vehicle, notes, urgent, status,
      shopping_est, shopping_actual, service_fee, distance_fee, transport_est, transport_fee, platform_fee, helper_earning, payment_method,
      rating, created_at, accepted_at, completed_at)
    VALUES (@c, @h, @s, @p, @d, @a, @km, @v, @n, 0, @st, @sh, @sa, @svc, @dist, @tr, @tr, @plat, @earn, @pay, @r,
      datetime('now', @ago), datetime('now', @ago, '+5 minutes'), CASE WHEN @st = 'completed' THEN datetime('now', @ago, '+50 minutes') END)`);

  const task = (o) => {
    const q = quote({ km: o.km, vehicle: o.v, shopping: o.sh || 0 });
    ins.run({ h: null, n: null, sa: null, r: null, pay: 'bKash', ...o, sh: q.shopping,
      svc: q.service, dist: q.distance, tr: q.transport, plat: q.platform, earn: q.helperEarning, v: q.vehicle });
  };

  // completed history (gives Rafiq earnings + ratings, gives the admin revenue numbers)
  task({ c: tania,  h: rafiq, s: 'custom',   p: 'DESCO office, Lalmatia', d: 'House 12, Road 5, Mohammadpur', a: 'Mohammadpur', km: 1.8, v: 'rickshaw',
         n: 'Stand in the queue and pay my electricity bill. Bill copy is with the building guard.', st: 'completed', r: 5, ago: '-1 days' });
  task({ c: tania,  h: rafiq, s: 'grocery',  p: 'Shwapno, Gulshan 2', d: 'Road 11, Gulshan 2', a: 'Gulshan', km: 2.5, v: 'rickshaw',
         sh: 900, sa: 870, st: 'completed', r: 5, ago: '-3 days' });
  task({ c: nusrat, h: rafiq, s: 'medicine', p: 'Lazz Pharma, Mirpur 10', d: 'Mirpur 2', a: 'Mirpur', km: 3.2, v: 'rickshaw',
         sh: 350, sa: 340, st: 'completed', r: 4, ago: '-2 days' });
  task({ c: tania,  h: rafiq, s: 'parcel',   p: 'Banani 11', d: 'Road 11, Gulshan 2', a: 'Banani', km: 4, v: 'motorcycle',
         st: 'completed', ago: '-5 hours' });
  task({ c: nusrat, s: 'errands', p: 'Mirpur 1', d: 'Mirpur 2', a: 'Mirpur', km: 1.2, v: 'walking', st: 'cancelled', ago: '-4 days' });
  db.prepare(`UPDATE tasks SET cancelled_at = created_at, accepted_at = NULL WHERE status = 'cancelled'`).run();

  // one open request that helpers can see right away
  task({ c: nusrat, s: 'grocery', p: 'Mirpur 10 kitchen market', d: 'House 4, Road 2, Mirpur 2', a: 'Mirpur', km: 3.2, v: 'rickshaw',
         n: '2 kg rice (Miniket), 1 L soybean oil, 1 dozen eggs.', sh: 800, st: 'posted', ago: '-4 minutes' });
  db.prepare(`UPDATE tasks SET accepted_at = NULL WHERE status = 'posted'`).run();
}

console.log(`Seeded. Logins (password: password123)
  Admin     01700000000  → login.html#admin
  Customer  01711111111  Tania Rahman
  Customer  01733333333  Nusrat Karim
  Helper    01722222222  Rafiq Ahmed   (verified)
  Helper    01744444444  Shakil Hossain (pending – verify him from the admin console)`);

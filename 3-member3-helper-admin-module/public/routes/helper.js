const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { upload, removeFiles } = require('../lib/upload');
const { SERVICES } = require('../lib/format');
const { toId } = require('../lib/validate');
const notify = require('../lib/notify');
const realtime = require('../lib/realtime');
const V = require('../lib/views');

const router = express.Router();
router.use(requireAuth, requireRole('helper'));

const profileOf = id => db.prepare('SELECT * FROM helper_profiles WHERE user_id = ?').get(id);
const activeOf  = id => db.prepare(`SELECT * FROM tasks WHERE helper_id = ? AND status IN ('accepted','pickup','delivery')
                                    ORDER BY id DESC LIMIT 1`).get(id);
const ownTask   = (id, helperId) => { const n = toId(id); return n && db.prepare('SELECT * FROM tasks WHERE id = ? AND helper_id = ?').get(n, helperId); };

// Dhaka is UTC+6. Build the last 7 calendar days (oldest first, today last).
function lastSevenDays() {
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() + 6 * 3600e3 - i * 86400e3);
    out.push({ key: d.toISOString().slice(0, 10), day: d.toUTCString().slice(0, 3) });
  }
  return out;
}

router.get('/dashboard', (req, res) => {
  const u = req.user;
  const p = profileOf(u.id);
  const days = lastSevenDays();

  const sums = Object.fromEntries(db.prepare(`
    SELECT date(completed_at, '+6 hours') AS d, SUM(helper_earning) AS s, COUNT(*) AS n
    FROM tasks WHERE helper_id = ? AND status = 'completed' AND completed_at >= datetime('now', '-9 days')
    GROUP BY d`).all(u.id).map(r => [r.d, r]));

  const week = days.map(d => ({ day: d.day, value: sums[d.key]?.s || 0 }));
  const weekTasks = days.reduce((n, d) => n + (sums[d.key]?.n || 0), 0);
  const s = V.helperStats(u.id);

  let requests = [];
  if (p.verified && p.available) {
    requests = db.prepare(`SELECT * FROM tasks WHERE status = 'posted' AND helper_id IS NULL
        AND id NOT IN (SELECT task_id FROM task_rejections WHERE helper_id = ?)
        ORDER BY urgent DESC, id DESC LIMIT 20`).all(u.id).map(V.requestRow);
  }

  const active = activeOf(u.id);
  const recent = db.prepare(`SELECT * FROM tasks WHERE helper_id = ? AND status = 'completed'
                             ORDER BY completed_at DESC LIMIT 4`).all(u.id)
    .map(t => ({ title: SERVICES[t.service].title, area: t.area, amount: t.helper_earning, rating: t.rating }));

  res.json({
    user: { name: u.name, role: u.role, area: u.area },
    verified: !!p.verified,
    available: !!p.available,
    stats: { yesterday: week[5].value, weekTasks, completed: s.completed, rating: s.rating, reviews: s.reviews },
    week,
    requests,
    active: active ? V.helperActive(active) : null,
    recent,
    notifications: db.prepare(`SELECT id, title, body, is_read AS isRead, created_at AS createdAt
                               FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 5`).all(u.id)
  });
});

router.put('/availability', (req, res) => {
  const available = (req.body || {}).available ? 1 : 0;
  db.prepare('UPDATE helper_profiles SET available = ? WHERE user_id = ?').run(available, req.user.id);
  realtime.emit({}, 'helper:availability');
  res.json({ available: !!available });
});

router.post('/notifications/read', (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user.id);
  res.json({ ok: true });
});

/* ---------- Requests ---------- */
router.post('/requests/:id/accept', (req, res) => {
  const p = profileOf(req.user.id);
  if (!p.verified) return res.status(403).json({ error: 'Your ID is still being reviewed' });
  const id = toId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Request not found' });

  const result = db.transaction(() => {
    if (activeOf(req.user.id)) return 'busy';
    // single atomic UPDATE: only one helper can win the task
    const r = db.prepare(`UPDATE tasks SET helper_id = ?, status = 'accepted', accepted_at = datetime('now')
                          WHERE id = ? AND status = 'posted' AND helper_id IS NULL`).run(req.user.id, id);
    return r.changes === 1 ? 'ok' : 'gone';
  })();

  if (result === 'busy') return res.status(409).json({ error: 'Finish your current task before accepting a new one.' });
  if (result === 'gone') return res.status(409).json({ error: 'Sorry, this task was taken or cancelled.' });

  const t = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  notify(t.customer_id, 'Helper accepted', `${req.user.name.split(' ')[0]} accepted your ${SERVICES[t.service].title} task.`, 'task:accepted');
  realtime.emit({ helpers: true }, 'task:taken');                          // remove it from other helpers' lists
  res.json({ active: V.helperActive(t) });
});

router.post('/requests/:id/reject', (req, res) => {
  const id = toId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Request not found' });
  db.prepare('INSERT OR IGNORE INTO task_rejections (task_id, helper_id) SELECT id, ? FROM tasks WHERE id = ?')
    .run(req.user.id, id);
  res.json({ ok: true });
});

/* ---------- Active task ---------- */
// accepted -> pickup -> delivery
router.post('/tasks/:id/status', (req, res) => {
  const t = ownTask(req.params.id, req.user.id);
  if (!t) return res.status(404).json({ error: 'Task not found' });

  const next = { accepted: 'pickup', pickup: 'delivery' }[t.status];
  if (!next) return res.status(409).json({ error: t.status === 'delivery' ? 'Use “complete” to finish this task' : 'Task is not active' });
  if (t.status === 'pickup' && t.shopping_est > 0 && !t.receipt) {
    return res.status(400).json({ error: 'Upload the shopping receipt first.' });
  }

  db.prepare('UPDATE tasks SET status = ? WHERE id = ?').run(next, t.id);
  notify(t.customer_id, 'Helper update', next === 'pickup' ? 'Your helper is at the pickup point.' : 'Your helper is on the way to you.');
  res.json({ active: V.helperActive(db.prepare('SELECT * FROM tasks WHERE id = ?').get(t.id)) });
});

router.post('/tasks/:id/complete', (req, res) => {
  const t = ownTask(req.params.id, req.user.id);
  if (!t) return res.status(404).json({ error: 'Task not found' });
  if (t.status !== 'delivery') return res.status(409).json({ error: 'Finish the delivery step first' });

  const pending = db.prepare(`SELECT 1 FROM expenses WHERE task_id = ? AND status = 'pending'`).get(t.id);
  if (pending) return res.status(409).json({ error: 'Waiting for the customer to approve your expense' });

  db.prepare(`UPDATE tasks SET status = 'completed', completed_at = datetime('now') WHERE id = ?`).run(t.id);
  notify(t.customer_id, 'Order completed', `Your ${SERVICES[t.service].title} task is done. Please rate your helper.`);
  res.json({ earned: t.helper_earning });
});

router.post('/tasks/:id/expenses', (req, res) => {
  const t = ownTask(req.params.id, req.user.id);
  if (!t) return res.status(404).json({ error: 'Task not found' });
  if (!['accepted', 'pickup', 'delivery'].includes(t.status)) return res.status(409).json({ error: 'Task is not active' });

  const amount = Number((req.body || {}).amount);
  if (!Number.isInteger(amount) || amount < 1 || amount > 5000) return res.status(400).json({ error: 'Enter a valid amount.' });
  if (db.prepare(`SELECT 1 FROM expenses WHERE task_id = ? AND status = 'pending'`).get(t.id)) {
    return res.status(409).json({ error: 'You already have an expense waiting for approval' });
  }

  const note = String((req.body || {}).note || '').trim().slice(0, 80) || null;
  db.prepare('INSERT INTO expenses (task_id, amount, note) VALUES (?, ?, ?)').run(t.id, amount, note);
  notify(t.customer_id, 'Approval needed', `${req.user.name.split(' ')[0]} added a transport expense of ৳${amount}.`);
  res.status(201).json({ active: V.helperActive(t) });
});

/* multipart: field "receipt" (+ optional "amount" = actual shopping cost) */
router.post('/tasks/:id/receipt', upload.single('receipt'), (req, res) => {
  const t = ownTask(req.params.id, req.user.id);
  if (!t || !req.file) { removeFiles(req.file); return res.status(t ? 400 : 404).json({ error: t ? 'Please choose an image file.' : 'Task not found' }); }
  if (!['accepted', 'pickup', 'delivery'].includes(t.status)) { removeFiles(req.file); return res.status(409).json({ error: 'Task is not active' }); }

  let actual = t.shopping_actual;
  if (req.body && req.body.amount !== undefined && req.body.amount !== '') {
    const a = Number(req.body.amount);
    if (!Number.isInteger(a) || a < 0 || a > 50000) { removeFiles(req.file); return res.status(400).json({ error: 'Invalid amount' }); }
    actual = a;
  }

  removeFiles(t.receipt);                                   // replace old receipt
  db.prepare('UPDATE tasks SET receipt = ?, receipt_name = ?, shopping_actual = ? WHERE id = ?')
    .run(req.file.filename, String(req.file.originalname).slice(0, 80), actual, t.id);
  realtime.emit({ users: [t.customer_id] }, 'task:receipt');
  res.json({ receipt: req.file.originalname });
});

module.exports = router;

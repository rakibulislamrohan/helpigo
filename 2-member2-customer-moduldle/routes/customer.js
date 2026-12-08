const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { PAYMENT_METHODS, toId } = require('../lib/validate');
const V = require('../lib/views');

const router = express.Router();
router.use(requireAuth, requireRole('customer'));

/* Everything the customer dashboard needs, in the same shape as its `data` object */
router.get('/dashboard', (req, res) => {
  const u = req.user;
  const t = db.prepare(`SELECT * FROM tasks WHERE customer_id = ? AND status IN ${V.ACTIVE_SQL}
                        ORDER BY id DESC LIMIT 1`).get(u.id);

  const orders = db.prepare(`SELECT * FROM tasks WHERE customer_id = ? AND status IN ('completed','cancelled')
                             ORDER BY id DESC LIMIT 5`).all(u.id).map(V.orderRow);

  res.json({
    user: { name: u.name, role: u.role, area: u.area },
    task: t ? V.customerTask(t) : null,
    approval: t ? V.approvalOf(t) : { status: 'none' },
    costs: t ? V.costsOf(t) : { shopping: 0, service: 0, distance: 0, transport: 0, platform: 0 },
    payment: u.payment_method,
    orders,
    addresses: db.prepare('SELECT id, label, line FROM addresses WHERE user_id = ? ORDER BY id').all(u.id),
    notifications: db.prepare(`SELECT id, title, body, is_read AS isRead, created_at AS createdAt
                               FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 5`).all(u.id)
  });
});

router.put('/payment', (req, res) => {
  const method = (req.body || {}).method;
  if (!PAYMENT_METHODS.includes(method)) return res.status(400).json({ error: 'Invalid payment method' });
  db.prepare('UPDATE users SET payment_method = ? WHERE id = ?').run(method, req.user.id);
  res.json({ payment: method });
});

router.get('/addresses', (req, res) => {
  res.json(db.prepare('SELECT id, label, line FROM addresses WHERE user_id = ? ORDER BY id').all(req.user.id));
});

router.post('/addresses', (req, res) => {
  const label = String((req.body || {}).label || '').trim().slice(0, 30);
  const line  = String((req.body || {}).line || '').trim().slice(0, 200);
  if (!label || line.length < 3) return res.status(400).json({ error: 'Label and address are required' });
  const count = db.prepare('SELECT COUNT(*) c FROM addresses WHERE user_id = ?').get(req.user.id).c;
  if (count >= 10) return res.status(400).json({ error: 'You can save up to 10 addresses' });
  const { lastInsertRowid } = db.prepare('INSERT INTO addresses (user_id, label, line) VALUES (?, ?, ?)')
    .run(req.user.id, label, line);
  res.status(201).json({ id: lastInsertRowid, label, line });
});

router.delete('/addresses/:id', (req, res) => {
  const id = toId(req.params.id);
  const r = id && db.prepare('DELETE FROM addresses WHERE id = ? AND user_id = ?').run(id, req.user.id);
  if (!r || !r.changes) return res.status(404).json({ error: 'Address not found' });
  res.json({ ok: true });
});

router.post('/notifications/read', (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user.id);
  res.json({ ok: true });
});

module.exports = router;

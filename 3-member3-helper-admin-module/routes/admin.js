const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { toId } = require('../lib/validate');
const { SERVICES, taskTotal } = require('../lib/format');
const notify = require('../lib/notify');
const realtime = require('../lib/realtime');

const router = express.Router();
router.use(requireAuth, requireRole('admin'));

/* ---------- Overview ---------- */
router.get('/stats', (req, res) => {
  const one = sql => db.prepare(sql).get();
  const users = one(`SELECT
      SUM(role = 'customer') AS customers,
      SUM(role = 'helper')   AS helpers,
      SUM(blocked = 1)       AS blocked
    FROM users`);
  const helpers = one(`SELECT SUM(verified = 0) AS pending, SUM(verified = 1 AND available = 1) AS online
                       FROM helper_profiles`);
  const tasks = one(`SELECT
      COUNT(*) AS total,
      SUM(status IN ('posted','accepted','pickup','delivery')) AS active,
      SUM(status = 'completed') AS completed,
      SUM(status = 'cancelled') AS cancelled,
      SUM(date(created_at, '+6 hours') = date('now', '+6 hours')) AS today,
      SUM(service = 'custom') AS custom
    FROM tasks`);
  const money = one(`SELECT
      COALESCE(SUM(platform_fee), 0)   AS platformRevenue,
      COALESCE(SUM(helper_earning), 0) AS helperEarnings
    FROM tasks WHERE status = 'completed'`);

  res.json({
    customers: users.customers || 0,
    helpers: users.helpers || 0,
    blockedUsers: users.blocked || 0,
    pendingHelpers: helpers.pending || 0,
    onlineHelpers: helpers.online || 0,
    tasks: {
      total: tasks.total || 0, active: tasks.active || 0, completed: tasks.completed || 0,
      cancelled: tasks.cancelled || 0, today: tasks.today || 0, custom: tasks.custom || 0
    },
    platformRevenue: money.platformRevenue,
    helperEarnings: money.helperEarnings
  });
});

/* ---------- Helpers (ID verification) ---------- */
/* ?status=pending|verified|all */
router.get('/helpers', (req, res) => {
  const f = req.query.status === 'verified' ? 'AND p.verified = 1' : req.query.status === 'all' ? '' : 'AND p.verified = 0';
  const rows = db.prepare(`SELECT u.id, u.name, u.phone, u.area, u.blocked, p.nid, p.travel, p.verified,
                                  p.nid_front IS NOT NULL AS hasNidFront, p.nid_back IS NOT NULL AS hasNidBack,
                                  p.photo IS NOT NULL AS hasPhoto, u.created_at AS createdAt
                           FROM users u JOIN helper_profiles p ON p.user_id = u.id
                           WHERE 1 = 1 ${f} ORDER BY u.id DESC`).all();
  res.json(rows.map(r => ({
    ...r, travel: JSON.parse(r.travel || '[]'), verified: !!r.verified, blocked: !!r.blocked,
    hasNidFront: !!r.hasNidFront, hasNidBack: !!r.hasNidBack, hasPhoto: !!r.hasPhoto
  })));
});

/* body: { verified: true|false } — documents: GET /api/files/helper/:id/nid_front etc. */
router.post('/helpers/:id/verify', (req, res) => {
  const id = toId(req.params.id);
  const verified = (req.body || {}).verified === false ? 0 : 1;
  const r = id && db.prepare('UPDATE helper_profiles SET verified = ? WHERE user_id = ?').run(verified, id);
  if (!r || !r.changes) return res.status(404).json({ error: 'Helper not found' });
  notify(id, verified ? 'ID verified' : 'ID rejected',
    verified ? 'You can now accept tasks.' : 'We could not verify your ID. Please contact support.', 'helper:verified');
  realtime.emit({}, 'helper:verified');
  res.json({ id, verified: !!verified });
});

/* ---------- Tasks (monitor + intervene) ---------- */
/* ?status=active|completed|cancelled|all */
router.get('/tasks', (req, res) => {
  const s = req.query.status;
  const where = s === 'active' ? `t.status IN ('posted','accepted','pickup','delivery')`
              : s === 'completed' ? `t.status = 'completed'`
              : s === 'cancelled' ? `t.status = 'cancelled'`
              : '1 = 1';
  const rows = db.prepare(`SELECT t.*, c.name AS customerName, h.name AS helperName
                           FROM tasks t
                           JOIN users c ON c.id = t.customer_id
                           LEFT JOIN users h ON h.id = t.helper_id
                           WHERE ${where} ORDER BY t.id DESC LIMIT 100`).all();
  res.json(rows.map(t => ({
    id: t.id,
    service: SERVICES[t.service].title,
    serviceKey: t.service,
    details: t.notes || '',
    customer: t.customerName,
    helper: t.helperName || null,
    area: t.area,
    route: `${t.pickup} → ${t.dropoff}`,
    status: t.status,
    total: taskTotal(t),
    platformFee: t.platform_fee,
    hasReceipt: !!t.receipt,
    createdAt: t.created_at
  })));
});

router.post('/tasks/:id/cancel', (req, res) => {
  const id = toId(req.params.id);
  const t = id && db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!t) return res.status(404).json({ error: 'Task not found' });
  if (!['posted', 'accepted', 'pickup', 'delivery'].includes(t.status)) {
    return res.status(409).json({ error: 'Only active tasks can be cancelled' });
  }

  db.prepare(`UPDATE tasks SET status = 'cancelled', cancelled_at = datetime('now') WHERE id = ?`).run(t.id);
  const title = SERVICES[t.service].title;
  notify(t.customer_id, 'Task cancelled by HelpiGo', `Our team cancelled your “${title}” task. Contact support for details.`, 'task:cancelled');
  if (t.helper_id) notify(t.helper_id, 'Task cancelled by HelpiGo', `“${title}” was cancelled by our team.`, 'task:cancelled');
  realtime.emit({ helpers: t.status === 'posted' }, 'task:cancelled');
  res.json({ cancelled: true });
});

/* ---------- Users (block / unblock) ---------- */
/* ?role=customer|helper */
router.get('/users', (req, res) => {
  const role = ['customer', 'helper'].includes(req.query.role) ? req.query.role : null;
  const rows = db.prepare(`SELECT u.id, u.role, u.name, u.phone, u.email, u.area, u.blocked, u.created_at AS createdAt,
                                  (SELECT COUNT(*) FROM tasks t WHERE t.customer_id = u.id OR t.helper_id = u.id) AS tasks
                           FROM users u
                           WHERE u.role != 'admin' ${role ? 'AND u.role = ?' : ''}
                           ORDER BY u.id DESC LIMIT 200`).all(...(role ? [role] : []));
  res.json(rows.map(r => ({ ...r, blocked: !!r.blocked })));
});

/* body: { blocked: true|false } */
router.post('/users/:id/block', (req, res) => {
  const id = toId(req.params.id);
  const blocked = (req.body || {}).blocked === false ? 0 : 1;
  const r = id && db.prepare(`UPDATE users SET blocked = ? WHERE id = ? AND role != 'admin'`).run(blocked, id);
  if (!r || !r.changes) return res.status(404).json({ error: 'User not found' });
  if (blocked) db.prepare('UPDATE helper_profiles SET available = 0 WHERE user_id = ?').run(id);
  realtime.emit({ users: [id] }, 'user:blocked');
  res.json({ id, blocked: !!blocked });
});

module.exports = router;

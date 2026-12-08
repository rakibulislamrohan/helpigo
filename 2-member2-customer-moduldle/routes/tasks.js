const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { SERVICES, taskTotal } = require('../lib/format');
const { quote, TRANSPORT } = require('../lib/pricing');
const { PAYMENT_METHODS, toId } = require('../lib/validate');
const notify = require('../lib/notify');
const realtime = require('../lib/realtime');
const V = require('../lib/views');

const router = express.Router();
router.use(requireAuth, requireRole('customer'));

const ACTIVE = ['posted', 'accepted', 'pickup', 'delivery'];

function parseTask(b = {}) {
  const errors = {};
  const service = String(b.service || '');
  if (!SERVICES[service]) errors.service = 'Choose a valid service';

  const pickup  = String(b.pickup || '').trim();
  const dropoff = String(b.dropoff || '').trim();
  if (pickup.length < 3 || pickup.length > 200)   errors.pickup = 'Enter the pickup location';
  if (dropoff.length < 3 || dropoff.length > 200) errors.dropoff = 'Enter the drop-off location';

  const km = Math.round(Number(b.distance_km) * 10) / 10;
  if (!(km >= 0.1 && km <= 50)) errors.distance_km = 'Distance must be between 0.1 and 50 km';

  const shopping = b.shopping_est === undefined || b.shopping_est === '' ? 0 : Number(b.shopping_est);
  if (!(Number.isInteger(shopping) && shopping >= 0 && shopping <= 50000)) errors.shopping_est = 'Invalid shopping amount';

  if (b.vehicle && !(b.vehicle in TRANSPORT)) errors.vehicle = 'Invalid vehicle';
  if (b.payment_method && !PAYMENT_METHODS.includes(b.payment_method)) errors.payment_method = 'Invalid payment method';

  // A custom task is only useful if the helper knows exactly what to do.
  const notes = String(b.notes || '').trim();
  if (service === 'custom' && notes.length < 10) errors.notes = 'Describe your task (at least 10 characters)';
  if (notes.length > 500) errors.notes = 'Keep the description under 500 characters';

  return {
    errors,
    value: {
      service, pickup, dropoff, km, shopping,
      vehicle: b.vehicle, payment_method: b.payment_method,
      notes: notes.slice(0, 500),
      area: String(b.area || '').trim().slice(0, 40)
    }
  };
}

const getOwn = (id, userId) => {
  const n = toId(id);
  return n && db.prepare('SELECT * FROM tasks WHERE id = ? AND customer_id = ?').get(n, userId);
};

/* Price preview (“see the full cost before you confirm”) */
router.post('/quote', (req, res) => {
  const { errors, value } = parseTask(req.body);
  // only the fields that change the price matter for a preview
  const priceErrors = ['distance_km', 'shopping_est', 'vehicle'].filter(k => errors[k]);
  if (priceErrors.length) {
    return res.status(400).json({ error: 'Please check the form', errors: Object.fromEntries(priceErrors.map(k => [k, errors[k]])) });
  }
  res.json(quote({ km: value.km, vehicle: value.vehicle, shopping: value.shopping }));
});

/* Create task */
router.post('/', (req, res) => {
  const { errors, value: v } = parseTask(req.body);
  if (Object.keys(errors).length) return res.status(400).json({ error: 'Please check the form', errors });

  const open = db.prepare(`SELECT id FROM tasks WHERE customer_id = ? AND status IN ${V.ACTIVE_SQL}`).get(req.user.id);
  if (open) return res.status(409).json({ error: 'You already have an active task. Complete or cancel it first.' });

  const q = quote({ km: v.km, vehicle: v.vehicle, shopping: v.shopping });
  const { lastInsertRowid } = db.prepare(`
    INSERT INTO tasks (customer_id, service, pickup, dropoff, area, km, vehicle, notes, urgent, shopping_est,
                       service_fee, distance_fee, transport_est, transport_fee, platform_fee, helper_earning, payment_method)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(req.user.id, v.service, v.pickup, v.dropoff, v.area || req.user.area, v.km, q.vehicle, v.notes,
         v.service === 'emergency' ? 1 : 0, q.shopping, q.service, q.distance, q.transport, q.transport,
         q.platform, q.helperEarning, v.payment_method || req.user.payment_method);

  const t = db.prepare('SELECT * FROM tasks WHERE id = ?').get(lastInsertRowid);
  realtime.emit({ users: [req.user.id], helpers: true }, 'task:new');      // helpers see the request instantly
  res.status(201).json({ task: V.customerTask(t), cost: q });
});

/* Order history: ?status=active|completed|cancelled&page=1&limit=20 */
router.get('/', (req, res) => {
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const offset = (Math.max(1, Number(req.query.page) || 1) - 1) * limit;
  const status = req.query.status;

  const where = status === 'active' ? `status IN ${V.ACTIVE_SQL}`
              : status === 'completed' ? `status = 'completed'`
              : status === 'cancelled' ? `status = 'cancelled'`
              : '1 = 1';

  const rows = db.prepare(`SELECT * FROM tasks WHERE customer_id = ? AND ${where} ORDER BY id DESC LIMIT ? OFFSET ?`)
    .all(req.user.id, limit, offset);
  res.json(rows.map(V.orderRow));
});

router.get('/:id', (req, res) => {
  const t = getOwn(req.params.id, req.user.id);
  if (!t) return res.status(404).json({ error: 'Task not found' });
  res.json({
    ...V.orderRow(t), task: V.customerTask(t), approval: V.approvalOf(t),
    costs: V.costsOf(t), total: taskTotal(t), pickup: t.pickup, dropoff: t.dropoff, payment: t.payment_method
  });
});

/* Approve / decline the helper's extra transport expense */
function resolveExpense(decision) {
  return (req, res) => {
    const t = getOwn(req.params.id, req.user.id);
    if (!t) return res.status(404).json({ error: 'Task not found' });

    const e = db.prepare(`SELECT * FROM expenses WHERE task_id = ? AND status = 'pending' ORDER BY id DESC LIMIT 1`).get(t.id);
    if (!e) return res.status(409).json({ error: 'Nothing to approve' });

    db.transaction(() => {
      db.prepare('UPDATE expenses SET status = ? WHERE id = ?').run(decision, e.id);
      // approved: actual fare replaces the estimate (never charged twice). declined: estimate stays.
      if (decision === 'approved') db.prepare('UPDATE tasks SET transport_fee = ? WHERE id = ?').run(e.amount, t.id);
    })();

    if (t.helper_id) {
      notify(t.helper_id, decision === 'approved' ? 'Expense approved' : 'Expense declined',
        `Customer ${decision} your transport expense of ৳${e.amount}.`, 'expense:resolved');
    }
    const fresh = db.prepare('SELECT * FROM tasks WHERE id = ?').get(t.id);
    res.json({ approval: V.approvalOf(fresh), costs: V.costsOf(fresh), total: taskTotal(fresh) });
  };
}
router.post('/:id/approve', resolveExpense('approved'));
router.post('/:id/decline', resolveExpense('declined'));

/* Cancel */
router.post('/:id/cancel', (req, res) => {
  const t = getOwn(req.params.id, req.user.id);
  if (!t) return res.status(404).json({ error: 'Task not found' });
  if (!ACTIVE.includes(t.status)) return res.status(409).json({ error: 'This task can no longer be cancelled' });

  db.prepare(`UPDATE tasks SET status = 'cancelled', cancelled_at = datetime('now') WHERE id = ?`).run(t.id);
  if (t.helper_id) notify(t.helper_id, 'Task cancelled', `The customer cancelled “${SERVICES[t.service].title}”.`, 'task:cancelled');
  realtime.emit({ users: [req.user.id], helpers: t.status === 'posted' }, 'task:cancelled');

  // a fee may apply once a helper has started (decide the amount with your own policy)
  res.json({ cancelled: true, feeMayApply: t.status !== 'posted' });
});

/* Rate helper */
router.post('/:id/rating', (req, res) => {
  const t = getOwn(req.params.id, req.user.id);
  if (!t) return res.status(404).json({ error: 'Task not found' });
  if (t.status !== 'completed') return res.status(409).json({ error: 'You can rate after the task is completed' });

  const rating = Number((req.body || {}).rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return res.status(400).json({ error: 'Rating must be 1 to 5' });

  const r = db.prepare('UPDATE tasks SET rating = ?, review = ? WHERE id = ? AND rating IS NULL')
    .run(rating, String((req.body || {}).review || '').trim().slice(0, 300) || null, t.id);
  if (!r.changes) return res.status(409).json({ error: 'You already rated this task' });
  if (t.helper_id) notify(t.helper_id, 'New rating', `You received ${rating} star${rating > 1 ? 's' : ''} for “${SERVICES[t.service].title}”.`, 'task:rated');
  res.json({ rating });
});

module.exports = router;

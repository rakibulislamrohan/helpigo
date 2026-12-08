// Turns DB rows into the exact shapes the dashboards already use.
const db = require('../db');
const { SERVICES, taka, shortName, ago, dateShort, taskTotal } = require('./format');

const CUSTOMER_STEPS = ['Posted', 'Accepted', 'Pickup', 'Delivery', 'Complete'];
const HELPER_STEPS   = ['Accepted', 'Pickup', 'Delivery', 'Done'];
const STATUS_INDEX   = { posted: 0, accepted: 1, pickup: 2, delivery: 3, completed: 4 };
const ACTIVE_SQL     = `('posted','accepted','pickup','delivery')`;
const VEHICLE_LABEL  = { walking: 'Walking', rickshaw: 'Rickshaw', cng: 'CNG', motorcycle: 'Motorcycle' };

const etaOf = t => Math.max(3, Math.round(t.km * 4) - Math.max(0, STATUS_INDEX[t.status] - 1) * 4);

function helperStats(helperId) {
  const r = db.prepare(`SELECT COUNT(*) AS completed, COUNT(rating) AS reviews, ROUND(AVG(rating), 1) AS rating
                        FROM tasks WHERE helper_id = ? AND status = 'completed'`).get(helperId);
  return { completed: r.completed, reviews: r.reviews, rating: r.rating || 0 };
}

const costsOf = t => ({
  shopping:  t.shopping_actual ?? t.shopping_est,
  service:   t.service_fee,
  distance:  t.distance_fee,
  transport: t.transport_fee,
  platform:  t.platform_fee
});

/* ---------- customer side ---------- */
function customerTask(t) {
  let helper = null;
  let status = 'Waiting for a nearby helper to accept';

  if (t.helper_id) {
    const h = db.prepare('SELECT id, name, phone FROM users WHERE id = ?').get(t.helper_id);
    const s = helperStats(h.id);
    const first = h.name.split(' ')[0];
    helper = {
      id: h.id, name: shortName(h.name), initial: h.name[0].toUpperCase(),
      rating: s.rating, vehicle: VEHICLE_LABEL[t.vehicle], phone: h.phone
    };
    status = t.status === 'accepted'
      ? `${first} accepted and is heading to the pickup point`
      : `${first} is on the job · ETA ${etaOf(t)} min`;
  }

  return {
    id: t.id,
    service: SERVICES[t.service].title,
    area: t.area,
    serviceKey: t.service,
    details: t.notes || '',
    pickup: t.pickup,
    dropoff: t.dropoff,
    km: t.km,
    stepIndex: STATUS_INDEX[t.status],
    steps: CUSTOMER_STEPS,
    statusKey: t.status,
    status,
    receipt: !!t.receipt,
    payment: t.payment_method,
    total: taskTotal(t),
    helper
  };
}

function approvalOf(t) {
  const e = db.prepare('SELECT * FROM expenses WHERE task_id = ? ORDER BY id DESC LIMIT 1').get(t.id);
  if (!e) return { status: 'none' };
  const h = t.helper_id ? db.prepare('SELECT name FROM users WHERE id = ?').get(t.helper_id) : null;
  return {
    id: e.id,
    status: e.status,                                    // pending | approved | declined
    title: `${h ? h.name.split(' ')[0] : 'Your helper'} added a transport expense`,
    note: e.note || '',
    estimated: t.transport_est,
    actual: e.amount
  };
}

function orderRow(t) {
  const when = t.completed_at || t.cancelled_at || t.created_at;
  const total = taskTotal(t);
  return {
    id: t.id,
    icon: SERVICES[t.service].icon,
    title: SERVICES[t.service].title,
    meta: `${t.area || ''} · ${dateShort(when)} · ${taka(total)}`,
    status: t.status === 'completed' ? 'Completed' : 'Cancelled',
    rating: t.rating,
    total,
    date: when
  };
}

/* ---------- helper side ---------- */
function requestRow(t) {
  const c = db.prepare('SELECT name FROM users WHERE id = ?').get(t.customer_id);
  return {
    id: t.id,
    icon: SERVICES[t.service].icon,
    title: SERVICES[t.service].title,
    serviceKey: t.service,
    details: t.notes || '',
    route: `${t.pickup} → ${t.dropoff}`,
    km: t.km,
    ago: ago(t.created_at),
    vehicle: VEHICLE_LABEL[t.vehicle],
    shopping: t.shopping_est,
    earning: t.helper_earning,
    urgent: !!t.urgent,
    customer: shortName(c.name)
  };
}

function helperActive(t) {
  const c = db.prepare('SELECT name, phone FROM users WHERE id = ?').get(t.customer_id);
  const expenses = db.prepare('SELECT amount, note, status FROM expenses WHERE task_id = ? ORDER BY id').all(t.id);
  return {
    id: t.id,
    title: SERVICES[t.service].title,
    serviceKey: t.service,
    details: t.notes || '',
    customer: shortName(c.name),
    customerPhone: c.phone,
    area: t.area,
    status: t.status,
    from: t.pickup,
    to: t.dropoff,
    eta: etaOf(t),
    stepIndex: STATUS_INDEX[t.status] - 1,
    steps: HELPER_STEPS,
    earning: t.helper_earning,
    shopping: t.shopping_est,
    shoppingActual: t.shopping_actual,
    receipt: t.receipt ? (t.receipt_name || 'Receipt uploaded') : null,
    expenses
  };
}

module.exports = {
  CUSTOMER_STEPS, HELPER_STEPS, STATUS_INDEX, ACTIVE_SQL, VEHICLE_LABEL,
  helperStats, costsOf, customerTask, approvalOf, orderRow, requestRow, helperActive
};

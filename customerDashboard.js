/* =========================================================
   HelpiGo – Customer Dashboard
   Data comes from GET /api/customer/dashboard and refreshes live (Socket.io).
   ========================================================= */

const user = session.require('customer');

const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];


/* ===== 1. Icons ===== */
const iconPaths = {
  dashboard: 'M4 4h6v7H4z M14 4h6v4h-6z M14 12h6v8h-6z M4 15h6v5H4z',
  plus:      'M12 5v14 M5 12h14',
  bolt:      'M13 2L4 14h7l-1 8 9-12h-7z',
  pin:       'M12 21s7-6.2 7-11.5A7 7 0 005 9.5C5 14.8 12 21 12 21z M12 12a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  clock:     'M12 7v5l3 2 M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  wallet:    'M3 7h16a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z M3 7l12-3v3 M17 14h2',
  user:      'M12 12a4 4 0 100-8 4 4 0 000 8z M4 21c0-4 4-6 8-6s8 2 8 6',
  chat:      'M4 5h16v11H9l-5 4z',
  bell:      'M6 16V11a6 6 0 0112 0v5l2 2H4z M10 21h4',
  grocery:   'M3 4h2l2.4 11h10.2L20 7H6 M9 19.5h.01 M17 19.5h.01',
  medicine:  'M9.5 8.5l6 6 M4.5 15.5l6-6.5a3.5 3.5 0 015 5l-6 6.5a3.5 3.5 0 01-5-5z',
  shopping:  'M5 8h14l-1 12H6z M9 8a3 3 0 016 0',
  parcel:    'M3 7.5L12 3l9 4.5v9L12 21l-9-4.5z M3 7.5l9 4.5 9-4.5 M12 12v9',
  errands:   'M9 6h11 M9 12h11 M9 18h11 M4 6l1 1 2-2 M4 12l1 1 2-2 M4 18l1 1 2-2',
  custom:    'M4 20h4L19 9l-4-4L4 16z M14 6l4 4',
  check:     'M5 12.5l4.5 4.5L19 7.5',
  menu:      'M4 6h16 M4 12h16 M4 18h16',
  logout:    'M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4 M16 17l5-5-5-5 M21 12H9'
};

const icon = name =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${iconPaths[name] || iconPaths.errands}"/></svg>`;

function injectIcons(root = document) {
  $$('[data-icon]', root).forEach(el => { el.innerHTML = icon(el.dataset.icon); });
}


/* ===== 2. State ===== */
let data = null;               // last response from the API
let lastSeenStep = null;       // to announce progress changes


/* ===== 3. Header (greeting, avatar, badge) ===== */
function renderHeader() {
  const h = new Date().getHours();
  const part = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const first = data.user.name.trim().split(' ')[0];

  $('#greeting').textContent = `${part}, ${first}`;
  $('#avatarBtn').textContent = first.charAt(0).toUpperCase();

  $('#subGreeting').textContent = data.task
    ? `Your ${data.task.service} task is ${data.task.statusKey === 'posted' ? 'waiting for a helper' : 'in progress'}.`
    : 'You have no active tasks right now.';

  const badge = $('#taskBadge');
  badge.hidden = !data.task;
}


/* ===== 4. Notifications ===== */
function renderNotifications() {
  const list = data.notifications || [];
  const unread = list.filter(n => !n.isRead).length;
  $('#bellDot').hidden = unread === 0;
  $('#notifList').innerHTML = list.length
    ? list.map(n => `
        <div class="notif-item ${n.isRead ? '' : 'unread'}">
          <b>${esc(n.title)}</b><span>${esc(n.body)}</span><time>${esc(timeAgo(n.createdAt))}</time>
        </div>`).join('')
    : '<p class="notif-empty">No notifications yet.</p>';
}


/* ===== 5. Active task ===== */
function renderTask() {
  const card = $('#taskCard');
  const t = data.task;

  if (!t) {
    card.innerHTML = `
      <div class="card-head"><h2>Your active task</h2></div>
      <div class="empty">
        <span class="empty-ico">${icon('bolt')}</span>
        <h3>No active task</h3>
        <p>Describe any errand and a verified helper nearby will pick it up.</p>
        <a class="btn btn-primary btn-lg" href="book-task.html?service=custom">+ Post a custom task</a>
      </div>`;
    return;
  }

  const steps = t.steps.map((label, i) => {
    const cls = i < t.stepIndex ? 'done' : i === t.stepIndex ? 'current' : 'todo';
    return `<li class="step ${cls}">
      <span class="dot">${cls === 'done' ? icon('check') : ''}</span>
      <span class="step-label">${esc(label)}</span></li>`;
  }).join('');

  const pill = t.statusKey === 'posted'
    ? '<span class="pill amber">Finding a helper</span>'
    : '<span class="pill teal">In progress</span>';

  const helper = t.helper ? `
    <div class="helper">
      <span class="helper-av">${esc(t.helper.initial)}</span>
      <div class="helper-info">
        <b>${esc(t.helper.name)}</b>
        <span>★ ${t.helper.rating || 'New'} · ${esc(t.helper.vehicle)} · ID verified</span>
      </div>
      <div class="helper-actions">
        <a class="btn btn-outline btn-sm" href="tel:${esc(t.helper.phone)}">Call</a>
      </div>
    </div>` : '';

  const details = t.details
    ? `<div class="task-details"><small>Task details</small>${esc(t.details)}</div>` : '';

  card.innerHTML = `
    <div class="card-head"><h2>Your active task</h2>${pill}</div>
    <p class="task-title">#${t.id} · ${esc(t.service)} · ${esc(t.area || '')}</p>
    ${details}

    <ol class="stepper">${steps}</ol>

    ${helper}

    <div class="map">
      <svg viewBox="0 0 592 170" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <path d="M46 138Q196 48 316 98T556 36" fill="none" stroke="#009688" stroke-width="3" stroke-dasharray="6 5"/>
        <circle cx="46" cy="138" r="8" fill="#102A43"/>
        <circle cx="556" cy="36" r="8" fill="#009688"/>
        ${t.helper ? `<circle class="pulse" cx="${[46, 136, 236, 400][Math.min(t.stepIndex, 3)]}" cy="${[138, 104, 78, 70][Math.min(t.stepIndex, 3)]}" r="10" fill="#009688" opacity=".4"/>` : ''}
      </svg>
      <div class="map-label">${esc(t.pickup)} → ${esc(t.dropoff)} · ${esc(t.status)}</div>
    </div>

    <div class="btn-row">
      <button class="btn btn-outline" data-action="cancel-task">Cancel task</button>
    </div>`;
}


/* ===== 6. Approval + cost summary ===== */
function renderApproval() {
  const card = $('#approvalCard');
  const ap = data.approval;
  const t = data.task;

  if (!t) {
    card.innerHTML = `
      <div class="card-head"><h2>Approval needed</h2><span class="pill teal">All clear</span></div>
      <div class="empty"><h3>Nothing to approve</h3><p>Extra expenses from helpers will show up here.</p></div>`;
    return;
  }

  let badge, body;
  if (ap.status === 'pending') {
    badge = '<span class="pill amber">1 request</span>';
    body = `
      <div class="approval">
        <b>${esc(ap.title)}</b>
        ${ap.note ? `<p>${esc(ap.note)}</p>` : ''}
        <div class="change">Estimated ${taka(ap.estimated)} &nbsp;→&nbsp; Actual ${taka(ap.actual)}</div>
        <div class="btn-row">
          <button class="btn btn-outline" data-action="decline">Decline</button>
          <button class="btn btn-primary" data-action="approve">Approve</button>
        </div>
      </div>`;
  } else if (ap.status === 'none') {
    badge = '<span class="pill teal">All clear</span>';
    body = '<div class="resolved">No extra expenses on this task.</div>';
  } else {
    badge = '<span class="pill teal">All clear</span>';
    body = `<div class="resolved">${
      ap.status === 'approved'
        ? `You approved the transport fare of ${taka(ap.actual)}.`
        : `You declined the change. The estimated fare of ${taka(ap.estimated)} stays.`
    }</div>`;
  }

  const c = data.costs;
  const transportLabel = ap.status === 'pending'  ? 'Transport (pending approval)'
                       : ap.status === 'approved' ? 'Transport (approved)'
                       : 'Transport (estimated)';
  const lines = [
    [t.receipt ? 'Shopping (from receipt)' : 'Shopping (estimated)', c.shopping],
    ['Helper service fee', c.service],
    [`Distance fee (${t.km} km)`, c.distance],
    [transportLabel, c.transport],
    ['Platform fee', c.platform]
  ];
  const rows = lines.map(l => `<div class="cost-row"><span>${esc(l[0])}</span><span>${taka(l[1])}</span></div>`).join('');

  card.innerHTML = `
    <div class="card-head"><h2>Approval needed</h2>${badge}</div>
    ${body}
    <div class="cost">
      <h3>Cost summary</h3>
      ${rows}
      <div class="cost-total"><span>${t.receipt ? 'Total' : 'Estimated total'}</span><span>${taka(t.total)}</span></div>
      <div class="cost-final"><span>Receipt</span><span>${t.receipt ? 'Uploaded by helper ✓' : 'Pending'}</span></div>
      <div class="pay-with"><span>Pay with</span><b>${esc(t.payment)}</b></div>
    </div>`;
}


/* ===== 7. Recent orders ===== */
let ratingOrderId = null;
let pickedStars = 0;

const statusPill = status => status === 'Cancelled'
  ? '<span class="pill grey">Cancelled</span>'
  : '<span class="pill teal">Completed</span>';

function renderOrders() {
  const rows = data.orders.length ? data.orders.map(o => {
    let extra = '';
    if (o.status === 'Completed') {
      extra = o.rating
        ? `<span class="stars" aria-label="${o.rating} stars">${'★'.repeat(o.rating)}${'☆'.repeat(5 - o.rating)}</span>`
        : `<button class="rate-btn" data-action="rate" data-id="${o.id}">Rate helper</button>`;
    }
    return `
      <div class="order">
        <span class="order-ico">${icon(o.icon)}</span>
        <div class="order-info"><b>${esc(o.title)}</b><span>${esc(o.meta)}</span></div>
        <div class="order-side">${statusPill(o.status)}${extra}</div>
      </div>`;
  }).join('') : '<div class="empty"><h3>No orders yet</h3><p>Your completed tasks will appear here.</p></div>';

  $('#ordersCard').innerHTML = `
    <div class="card-head"><h2>Recent orders</h2></div>
    ${rows}`;
}


/* ===== 8. Addresses + payment methods ===== */
function renderAddresses() {
  const addr = data.addresses.length ? data.addresses.map(a => `
    <div class="addr">
      <span class="addr-ico">${icon('pin')}</span>
      <div><b>${esc(a.label)}</b><span>${esc(a.line)}</span></div>
      <button class="addr-del" data-action="delete-address" data-id="${a.id}" aria-label="Remove ${esc(a.label)}">Remove</button>
    </div>`).join('') : '<p class="note-sm">No saved addresses. You can save one when you post a task.</p>';

  const chips = ['bKash', 'Nagad', 'Cash', 'Online'].map(m =>
    `<button class="chip ${m === data.payment ? 'selected' : ''}" data-action="select-pay" data-method="${m}">${m}</button>`
  ).join('');

  $('#addressCard').innerHTML = `
    <div class="card-head"><h2>Saved addresses</h2></div>
    ${addr}
    <hr class="divider">
    <p class="sub-title">Default payment method</p>
    <div class="pay-chips">${chips}</div>`;
}


/* ===== 9. Toast + modals ===== */
let toastTimer;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

function openModal(id) {
  $('#' + id).hidden = false;
  document.body.classList.add('no-scroll');
}
function closeModals() {
  $$('.modal').forEach(m => { m.hidden = true; });
  document.body.classList.remove('no-scroll');
}
$$('.modal').forEach(m => {
  m.addEventListener('click', e => { if (e.target === m) closeModals(); });
});


/* ===== 10. Rating stars ===== */
const starBtns = $$('#starsPick button');
const paintStars = n => starBtns.forEach(b => b.classList.toggle('on', Number(b.dataset.star) <= n));

starBtns.forEach(b => {
  b.addEventListener('mouseenter', () => paintStars(Number(b.dataset.star)));
  b.addEventListener('mouseleave', () => paintStars(pickedStars));
  b.addEventListener('click', () => {
    pickedStars = Number(b.dataset.star);
    paintStars(pickedStars);
    $('#submitRating').disabled = false;
  });
});


/* ===== 11. Actions ===== */
async function run(promise, okMessage) {
  try {
    await promise;
    if (okMessage) toast(okMessage);
  } catch (err) {
    toast(err.message);
  }
  await load();
}

document.addEventListener('click', e => {
  const btn = e.target.closest('[data-action]');
  if (!btn || !data) return;
  const t = data.task;

  switch (btn.dataset.action) {
    case 'approve':
      run(api.post(`/api/tasks/${t.id}/approve`), 'Transport expense approved.');
      break;

    case 'decline':
      run(api.post(`/api/tasks/${t.id}/decline`), 'Request declined. The estimate stays.');
      break;

    case 'cancel-task':
      openModal('cancelModal');
      break;

    case 'confirm-cancel':
      closeModals();
      run(api.post(`/api/tasks/${t.id}/cancel`), 'Task cancelled.');
      break;

    case 'rate':
      ratingOrderId = Number(btn.dataset.id);
      pickedStars = 0;
      paintStars(0);
      $('#submitRating').disabled = true;
      openModal('rateModal');
      break;

    case 'submit-rating':
      closeModals();
      run(api.post(`/api/tasks/${ratingOrderId}/rating`, { rating: pickedStars }), 'Thanks for your feedback!');
      break;

    case 'select-pay':
      run(api.put('/api/customer/payment', { method: btn.dataset.method }), `Default payment: ${btn.dataset.method}`);
      break;

    case 'delete-address':
      run(api.del(`/api/customer/addresses/${btn.dataset.id}`), 'Address removed.');
      break;

    case 'close-modal':
      closeModals();
      break;
  }
});


/* ===== 12. Dropdowns (bell + avatar) ===== */
const bellBtn    = $('#bellBtn');
const bellMenu   = $('#bellMenu');
const avatarBtn  = $('#avatarBtn');
const avatarMenu = $('#avatarMenu');

function closeMenus() {
  bellMenu.hidden = true;
  avatarMenu.hidden = true;
}

bellBtn.addEventListener('click', e => {
  e.stopPropagation();
  const open = bellMenu.hidden;
  closeMenus();
  bellMenu.hidden = !open;
  if (open && !$('#bellDot').hidden) {
    $('#bellDot').hidden = true;
    api.post('/api/customer/notifications/read').catch(() => {});
  }
});

avatarBtn.addEventListener('click', e => {
  e.stopPropagation();
  const open = avatarMenu.hidden;
  closeMenus();
  avatarMenu.hidden = !open;
});

document.addEventListener('click', e => {
  if (!e.target.closest('.menu-wrap')) closeMenus();
});

$('#logoutBtn').addEventListener('click', session.logout);

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeMenus(); closeModals(); closeSidebar(); }
});


/* ===== 13. Mobile sidebar ===== */
const sidebar = $('#sidebar');
const scrim   = $('#scrim');

function openSidebar()  { sidebar.classList.add('open');    scrim.classList.add('show'); }
function closeSidebar() { sidebar.classList.remove('open'); scrim.classList.remove('show'); }

$('#menuBtn').addEventListener('click', openSidebar);
scrim.addEventListener('click', closeSidebar);
$$('.nav-item').forEach(link => link.addEventListener('click', closeSidebar));


/* ===== 14. Load + live refresh ===== */
function renderAll() {
  renderHeader();
  renderNotifications();
  renderTask();
  renderApproval();
  renderOrders();
  renderAddresses();
}

async function load() {
  try {
    const fresh = await api.get('/api/customer/dashboard');
    const step = fresh.task ? `${fresh.task.id}:${fresh.task.statusKey}` : null;
    if (data && lastSeenStep && step !== lastSeenStep && fresh.task) toast(fresh.task.status);
    lastSeenStep = step;
    data = fresh;
    renderAll();
  } catch (err) {
    if (!data) $('#taskCard').innerHTML = `<p class="loading">Could not load your dashboard: ${esc(err.message)}</p>`;
  }
}

if (user) {
  injectIcons();
  $('#taskCard').innerHTML = '<p class="loading">Loading…</p>';
  load();
  connectLive(load);
  if (new URLSearchParams(location.search).get('posted')) {
    toast('Task posted! Nearby helpers can see it now.');
    history.replaceState(null, '', 'customerDashboard.html');
  }
}

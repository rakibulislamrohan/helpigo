/* =========================================================
   HelpiGo – Helper Dashboard
   Data comes from GET /api/helper/dashboard and refreshes live (Socket.io).
   ========================================================= */

const user = session.require('helper');

const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];


/* ===== 1. Icons ===== */
const iconPaths = {
  dashboard: 'M4 4h6v7H4z M14 4h6v4h-6z M14 12h6v8h-6z M4 15h6v5H4z',
  bolt:      'M13 2L4 14h7l-1 8 9-12h-7z',
  pin:       'M12 21s7-6.2 7-11.5A7 7 0 005 9.5C5 14.8 12 21 12 21z M12 12a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  wallet:    'M3 7h16a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z M3 7l12-3v3 M17 14h2',
  user:      'M12 12a4 4 0 100-8 4 4 0 000 8z M4 21c0-4 4-6 8-6s8 2 8 6',
  bell:      'M6 16V11a6 6 0 0112 0v5l2 2H4z M10 21h4',
  grocery:   'M3 4h2l2.4 11h10.2L20 7H6 M9 19.5h.01 M17 19.5h.01',
  medicine:  'M9.5 8.5l6 6 M4.5 15.5l6-6.5a3.5 3.5 0 015 5l-6 6.5a3.5 3.5 0 01-5-5z',
  shopping:  'M5 8h14l-1 12H6z M9 8a3 3 0 016 0',
  parcel:    'M3 7.5L12 3l9 4.5v9L12 21l-9-4.5z M3 7.5l9 4.5 9-4.5 M12 12v9',
  errands:   'M9 6h11 M9 12h11 M9 18h11 M4 6l1 1 2-2 M4 12l1 1 2-2 M4 18l1 1 2-2',
  custom:    'M4 20h4L19 9l-4-4L4 16z M14 6l4 4',
  check:     'M5 12.5l4.5 4.5L19 7.5',
  star:      'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  shield:    'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M8.5 12l2.5 2.5 4.5-5',
  clock:     'M12 7v5l3 2 M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  menu:      'M4 6h16 M4 12h16 M4 18h16',
  logout:    'M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4 M16 17l5-5-5-5 M21 12H9'
};

const icon = name =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${iconPaths[name] || iconPaths.errands}"/></svg>`;

function injectIcons(root = document) {
  $$('[data-icon]', root).forEach(el => { el.innerHTML = icon(el.dataset.icon); });
}


/* ===== 2. State ===== */
let data = null;                 // last response from the API
let seenRequests = null;         // request ids already shown (to announce new ones)


/* ===== 3. Header + sidebar ===== */
function renderHeader() {
  const h = new Date().getHours();
  const part = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const first = data.user.name.trim().split(' ')[0];
  const n = data.requests.length;

  $('#greeting').textContent = `${part}, ${first}`;
  $('#avatarBtn').textContent = first.charAt(0).toUpperCase();

  $('#verifyTitle').textContent = data.verified ? 'ID verified' : 'ID under review';
  $('#verifyName').textContent = `${data.user.name}${data.user.area ? ' · ' + data.user.area : ''}`;
  $('#verifySub').textContent = data.verified ? 'Verified helper' : 'Waiting for admin approval';
  $('#verifyCard').classList.toggle('pending', !data.verified);
  $('#reviewBanner').hidden = data.verified;

  $('#subGreeting').textContent = !data.verified
    ? 'You can accept tasks once an admin verifies your ID.'
    : !data.available
      ? 'You’re offline. Go online to get task requests.'
      : data.active
        ? `You’re on task #${data.active.id}. Finish it to accept a new one.`
        : n > 0
          ? `You have ${n} new task request${n > 1 ? 's' : ''} nearby.`
          : 'No new requests right now. They appear here instantly.';

  const badge = $('#reqBadge');
  badge.textContent = n;
  badge.hidden = n === 0;

  const btn = $('#availBtn');
  btn.classList.toggle('on', data.available);
  btn.classList.toggle('off', !data.available);
  btn.setAttribute('aria-checked', String(data.available));
  $('#availText').textContent = data.available ? 'Available' : 'Offline';
}


/* ===== 4. Notifications ===== */
function renderNotifications() {
  const list = data.notifications || [];
  $('#bellDot').hidden = !list.some(n => !n.isRead);
  $('#notifList').innerHTML = list.length
    ? list.map(n => `
        <div class="notif-item ${n.isRead ? '' : 'unread'}">
          <b>${esc(n.title)}</b><span>${esc(n.body)}</span><time>${esc(timeAgo(n.createdAt))}</time>
        </div>`).join('')
    : '<p class="notif-empty">No notifications yet.</p>';
}


/* ===== 5. Stats ===== */
function renderStats() {
  const today = data.week[data.week.length - 1].value;
  const weekTotal = data.week.reduce((s, d) => s + d.value, 0);
  const diff = today - data.stats.yesterday;
  const s = data.stats;

  const cards = [
    { ico: 'wallet',    label: 'Today’s earnings', value: taka(today),
      sub: `${diff >= 0 ? '↑' : '↓'} ${taka(Math.abs(diff))} vs yesterday`, up: diff >= 0 },
    { ico: 'dashboard', label: 'This week',        value: taka(weekTotal), sub: `7 days, ${s.weekTasks} task${s.weekTasks === 1 ? '' : 's'}` },
    { ico: 'check',     label: 'Tasks completed',  value: String(s.completed), sub: 'All time' },
    { ico: 'star',      label: 'Rating',           value: s.rating ? String(s.rating) : '–',
      sub: s.reviews ? `${s.reviews} review${s.reviews === 1 ? '' : 's'}` : 'No reviews yet' }
  ];

  $('#stats').innerHTML = cards.map(c => `
    <div class="card stat">
      <span class="stat-ico">${icon(c.ico)}</span>
      <span class="stat-label">${c.label}</span>
      <span class="stat-value">${c.value}</span>
      <span class="stat-sub ${c.up ? 'up' : ''}">${c.sub}</span>
    </div>`).join('');
}


/* ===== 6. Task requests ===== */
function emptyState(ico, title, text, action = '') {
  return `<div class="empty"><span class="empty-ico">${icon(ico)}</span><h3>${title}</h3><p>${text}</p>${action}</div>`;
}

function renderRequests() {
  const card = $('#requestsCard');
  const head = n => `<div class="card-head"><h2 id="requests">New task requests nearby</h2>${n ? `<span class="pill teal">${n} open</span>` : ''}</div>`;

  if (!data.verified) {
    card.innerHTML = head(0) + emptyState('shield', 'Verification pending',
      'Requests appear here after an admin verifies your NID.');
    return;
  }
  if (!data.available) {
    card.innerHTML = head(0) + emptyState('bolt', 'You’re offline',
      'Turn on availability to receive nearby task requests.',
      '<button class="btn btn-primary btn-lg" data-action="go-online">Go online</button>');
    return;
  }
  if (!data.requests.length) {
    card.innerHTML = head(0) + emptyState('check', 'You’re all caught up',
      'New requests will appear here as soon as a customer posts one.');
    return;
  }

  const busy = !!data.active;
  const list = data.requests.map(r => `
    <article class="req ${seenRequests && !seenRequests.has(r.id) ? 'fresh' : ''}" data-id="${r.id}">
      <span class="req-ico">${icon(r.serviceKey === 'custom' ? 'custom' : r.icon)}</span>
      <div class="req-main">
        <div class="req-title">
          <b>${esc(r.title)}</b>
          ${r.serviceKey === 'custom' ? '<span class="pill navy">Custom</span>' : ''}
          ${r.urgent ? '<span class="pill red">Urgent</span>' : ''}
        </div>
        ${r.details ? `<p class="req-details">“${esc(r.details)}”</p>` : ''}
        <p>${esc(r.route)} · ${Number(r.km).toFixed(1)} km · ${esc(r.ago)} · ${esc(r.customer)}</p>
        <div class="chips-row">
          <span class="chip-sm teal">${esc(r.vehicle)}</span>
          <span class="chip-sm">${r.shopping > 0 ? 'Shopping budget ' + taka(r.shopping) : 'No shopping'}</span>
        </div>
      </div>
      <div class="req-side">
        <b class="earn">${taka(r.earning)}</b><span>your earning</span>
        <div class="req-actions">
          <button class="btn btn-outline btn-sm" data-action="reject" data-id="${r.id}">Skip</button>
          <button class="btn btn-primary btn-sm" data-action="accept" data-id="${r.id}" ${busy ? 'disabled title="Finish your current task first"' : ''}>Accept</button>
        </div>
      </div>
    </article>`).join('');

  card.innerHTML = head(data.requests.length) + `<div class="req-list">${list}</div>`;
}


/* ===== 7. Active task ===== */
const NEXT_ACTION = {
  accepted: { label: 'I’m at the pickup point', action: 'update-status' },
  pickup:   { label: 'Picked up – start delivery', action: 'update-status' },
  delivery: { label: 'Delivered – complete task', action: 'complete' }
};

function renderActive() {
  const card = $('#activeCard');
  const a = data.active;

  if (!a) {
    card.innerHTML = `<div class="card-head"><h2 id="active">Active task</h2></div>` +
      emptyState('bolt', 'No active task', 'Accept a request to get started.');
    return;
  }

  const steps = a.steps.map((label, i) => {
    const cls = i < a.stepIndex ? 'done' : i === a.stepIndex ? 'current' : 'todo';
    return `<li class="step ${cls}">
      <span class="dot">${cls === 'done' ? icon('check') : ''}</span>
      <span class="step-label">${esc(label)}</span></li>`;
  }).join('');

  let receipt;
  if (a.shopping <= 0) {
    receipt = '<div class="receipt-ok">No shopping on this task, so no receipt is needed.</div>';
  } else if (a.receipt) {
    receipt = `<button class="btn btn-lg full btn-done" data-action="open-receipt">
      ✓ Receipt uploaded · ${taka(a.shoppingActual ?? a.shopping)} (tap to replace)</button>`;
  } else {
    receipt = `<button class="btn btn-primary btn-lg full" data-action="open-receipt">
      Upload receipt (budget ${taka(a.shopping)})</button>`;
  }

  const expenses = a.expenses.map(x => {
    const state = { pending: 'waiting for customer approval', approved: 'approved ✓', declined: 'declined' }[x.status];
    return `<div class="expense-note ${x.status}">Transport ${taka(x.amount)}${x.note ? ' · ' + esc(x.note) : ''} · ${state}</div>`;
  }).join('');

  const next = NEXT_ACTION[a.status];
  const needsReceipt = a.status === 'pickup' && a.shopping > 0 && !a.receipt;

  card.innerHTML = `
    <div class="card-head"><h2 id="active">Active task #${a.id}</h2><span class="pill teal">${esc(a.steps[a.stepIndex] || 'In progress')}</span></div>
    <p class="task-title">${esc(a.title)} · ${esc(a.customer)} · <a href="tel:${esc(a.customerPhone)}">Call</a></p>
    ${a.details ? `<div class="task-details"><small>What the customer needs</small>${esc(a.details)}</div>` : ''}

    <ol class="stepper four">${steps}</ol>

    <div class="addr-box">
      <div><small>Pick up from</small><b>${esc(a.from)}</b></div>
      <div><small>Deliver to</small><b>${esc(a.to)}</b></div>
    </div>

    ${receipt}

    <button class="btn btn-primary btn-lg full" data-action="${next.action}" ${needsReceipt ? 'disabled' : ''}>${next.label}</button>
    ${needsReceipt ? '<p class="note-sm">Upload the receipt before starting the delivery.</p>' : ''}

    <div class="btn-row two">
      <button class="btn btn-outline" data-action="add-expense">Add transport expense</button>
      <span class="earn-inline">You earn <b>${taka(a.earning)}</b></span>
    </div>
    ${expenses}
    <p class="note-sm">Extra fares are added only after the customer approves them.</p>`;
}


/* ===== 8. Earnings chart ===== */
function renderEarnings() {
  const total = data.week.reduce((s, d) => s + d.value, 0);
  const max = Math.max(1, ...data.week.map(d => d.value));
  const last = data.week.length - 1;

  const bars = data.week.map((d, i) => `
    <div class="bar-col">
      <div class="bar ${i === last ? 'today' : ''}" tabindex="0"
           style="height:${Math.max(2, d.value / max * 100).toFixed(1)}%"
           aria-label="${d.day}: ${taka(d.value)}">
        <span class="bar-val">${taka(d.value)}</span>
      </div>
      <span class="bar-day">${d.day}</span>
    </div>`).join('');

  $('#earningsCard').innerHTML = `
    <div class="card-head"><h2 id="earnings">Earnings this week</h2><span class="week-total">${taka(total)}</span></div>
    <div class="chart">
      <div class="gridline g100"></div><div class="gridline g50"></div><div class="gridline g0"></div>
      <div class="bars">${bars}</div>
    </div>`;
}


/* ===== 9. Recent completed ===== */
function renderRecent() {
  const rows = data.recent.length ? data.recent.map(t => `
    <div class="done-row">
      <span class="done-ico">${icon('check')}</span>
      <div class="done-info">
        <b>${esc(t.title)}</b>
        <span>${esc(t.area || '')} · ${t.rating
          ? `<span class="stars">${'★'.repeat(t.rating)}</span>`
          : 'awaiting rating'}</span>
      </div>
      <span class="done-amount">${taka(t.amount)}</span>
    </div>`).join('') : '<p class="note-sm">Completed tasks will appear here.</p>';

  $('#recentCard').innerHTML = `
    <div class="card-head"><h2 id="recent">Recent completed tasks</h2></div>
    ${rows}`;
}


/* ===== 10. Toast + modals ===== */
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


/* ===== 11. Actions ===== */
async function run(promise, okMessage) {
  try {
    const result = await promise;
    if (okMessage) toast(typeof okMessage === 'function' ? okMessage(result) : okMessage);
  } catch (err) {
    toast(err.message);
  }
  await load();
}

document.addEventListener('click', e => {
  const btn = e.target.closest('[data-action]');
  if (!btn || !data) return;
  const id = Number(btn.dataset.id);
  const a = data.active;

  switch (btn.dataset.action) {
    case 'go-online':
      run(api.put('/api/helper/availability', { available: true }), 'You’re online. Requests will appear here.');
      break;

    case 'accept':
      btn.disabled = true;
      run(api.post(`/api/helper/requests/${id}/accept`), 'Task accepted. Head to the pickup point!')
        .then(() => $('#activeCard').scrollIntoView({ behavior: 'smooth', block: 'center' }));
      break;

    case 'reject': {
      const row = btn.closest('.req');
      if (row) row.classList.add('leaving');
      setTimeout(() => run(api.post(`/api/helper/requests/${id}/reject`), 'Request skipped.'), 230);
      break;
    }

    case 'update-status':
      btn.disabled = true;
      run(api.post(`/api/helper/tasks/${a.id}/status`), r => `Status updated: ${r.active.steps[r.active.stepIndex]}`);
      break;

    case 'complete':
      $('#doneText').textContent = `Make sure the customer has received everything. You’ll earn ${taka(a.earning)}.`;
      openModal('completeModal');
      break;

    case 'confirm-complete':
      closeModals();
      run(api.post(`/api/helper/tasks/${a.id}/complete`), r => `Task completed! You earned ${taka(r.earned)}.`);
      break;

    case 'add-expense':
      $('#expAmount').value = '';
      $('#expNote').value = '';
      $('#expError').hidden = true;
      openModal('expenseModal');
      setTimeout(() => $('#expAmount').focus(), 50);
      break;

    case 'save-expense': {
      const amount = Number($('#expAmount').value);
      if (!Number.isInteger(amount) || amount < 1 || amount > 5000) { $('#expError').hidden = false; break; }
      closeModals();
      run(api.post(`/api/helper/tasks/${a.id}/expenses`, { amount, note: $('#expNote').value.trim() }),
        'Expense sent for customer approval.');
      break;
    }

    case 'open-receipt':
      $('#rcFile').value = '';
      $('#rcAmount').value = a.shoppingActual ?? a.shopping;
      $('#rcText').textContent = `Customer’s budget was ${taka(a.shopping)}. Enter the real amount from the receipt.`;
      $('#rcError').hidden = true;
      openModal('receiptModal');
      break;

    case 'save-receipt': {
      const file = $('#rcFile').files[0];
      const amount = $('#rcAmount').value;
      const fail = msg => { $('#rcError').textContent = msg; $('#rcError').hidden = false; };
      if (!file) return fail('Choose a photo of the receipt.');
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return fail('Use a JPG, PNG or WebP image.');
      if (file.size > 5 * 1024 * 1024) return fail('Image must be smaller than 5 MB.');
      if (amount === '' || !Number.isInteger(Number(amount)) || Number(amount) < 0) return fail('Enter the receipt amount in whole taka.');

      const form = new FormData();
      form.append('receipt', file);
      form.append('amount', amount);
      closeModals();
      run(api.post(`/api/helper/tasks/${a.id}/receipt`, form), 'Receipt uploaded. The customer can see it now.');
      break;
    }

    case 'close-modal':
      closeModals();
      break;
  }
});

// Available / Offline
$('#availBtn').addEventListener('click', () => {
  if (!data) return;
  const next = !data.available;
  run(api.put('/api/helper/availability', { available: next }),
    next ? 'You’re online. Requests will appear here.' : 'You’re offline.');
});


/* ===== 12. Dropdowns, sidebar, nav ===== */
const bellBtn    = $('#bellBtn');
const bellMenu   = $('#bellMenu');
const avatarBtn  = $('#avatarBtn');
const avatarMenu = $('#avatarMenu');

function closeMenus() { bellMenu.hidden = true; avatarMenu.hidden = true; }

bellBtn.addEventListener('click', e => {
  e.stopPropagation();
  const open = bellMenu.hidden;
  closeMenus();
  bellMenu.hidden = !open;
  if (open && !$('#bellDot').hidden) {
    $('#bellDot').hidden = true;
    api.post('/api/helper/notifications/read').catch(() => {});
  }
});
avatarBtn.addEventListener('click', e => {
  e.stopPropagation();
  const open = avatarMenu.hidden;
  closeMenus();
  avatarMenu.hidden = !open;
});
document.addEventListener('click', e => { if (!e.target.closest('.menu-wrap')) closeMenus(); });

$('#logoutBtn').addEventListener('click', session.logout);

const sidebar = $('#sidebar');
const scrim   = $('#scrim');
const openSidebar  = () => { sidebar.classList.add('open');    scrim.classList.add('show'); };
const closeSidebar = () => { sidebar.classList.remove('open'); scrim.classList.remove('show'); };
$('#menuBtn').addEventListener('click', openSidebar);
scrim.addEventListener('click', closeSidebar);

$$('.nav-item').forEach(link => {
  link.addEventListener('click', () => {
    $$('.nav-item').forEach(l => l.classList.remove('active'));
    link.classList.add('active');
    closeSidebar();
  });
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeMenus(); closeModals(); closeSidebar(); }
});


/* ===== 13. Load + live refresh ===== */
function renderAll() {
  renderHeader();
  renderNotifications();
  renderStats();
  renderRequests();
  renderActive();
  renderEarnings();
  renderRecent();
}

async function load(reason) {
  try {
    const fresh = await api.get('/api/helper/dashboard');
    const wasVerified = data && data.verified;
    const newOnes = seenRequests ? fresh.requests.filter(r => !seenRequests.has(r.id)) : [];
    data = fresh;
    renderAll();
    seenRequests = new Set(fresh.requests.map(r => r.id));

    if (newOnes.length && reason !== 'poll') toast(`New request: ${newOnes[0].title}`);
    else if (newOnes.length) toast(`${newOnes.length} new request${newOnes.length > 1 ? 's' : ''} nearby`);
    if (data.verified && wasVerified === false) toast('Your ID is verified. You can accept tasks now!');
  } catch (err) {
    if (!data) $('#requestsCard').innerHTML = `<p class="loading">Could not load your dashboard: ${esc(err.message)}</p>`;
  }
}

if (user) {
  injectIcons();
  $('#requestsCard').innerHTML = '<p class="loading">Loading…</p>';
  load();
  connectLive(load);
}

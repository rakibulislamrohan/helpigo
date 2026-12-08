/* =========================================================
   HelpiGo – Admin console
   Overview · Helper verification · Task monitor · Users
   Uses /api/admin/* and refreshes live (Socket.io "admins" room).
   ========================================================= */

const user = session.require('admin');

const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];


/* ===== 1. Icons ===== */
const iconPaths = {
  dashboard: 'M4 4h6v7H4z M14 4h6v4h-6z M14 12h6v8h-6z M4 15h6v5H4z',
  shield:    'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M8.5 12l2.5 2.5 4.5-5',
  errands:   'M9 6h11 M9 12h11 M9 18h11 M4 6l1 1 2-2 M4 12l1 1 2-2 M4 18l1 1 2-2',
  user:      'M12 12a4 4 0 100-8 4 4 0 000 8z M4 21c0-4 4-6 8-6s8 2 8 6',
  menu:      'M4 6h16 M4 12h16 M4 18h16'
};
$$('[data-icon]').forEach(el => {
  el.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${iconPaths[el.dataset.icon]}"/></svg>`;
});


/* ===== 2. State ===== */
const VIEWS = {
  overview: { title: 'Overview',            sub: 'Platform health at a glance.' },
  helpers:  { title: 'Helper verification', sub: 'Check NID documents before a helper can accept tasks.' },
  tasks:    { title: 'Task monitor',        sub: 'Every task on the platform. Step in when something goes wrong.' },
  users:    { title: 'Users',               sub: 'Block accounts that break the rules. Blocked users are signed out at once.' }
};
const filters = { helpers: 'pending', tasks: 'active', users: '' };
let view = 'overview';
let blobUrls = [];                       // object URLs for private images – revoked on re-render

const STATUS_LABEL = { posted: 'Finding helper', accepted: 'Accepted', pickup: 'At pickup', delivery: 'Delivering', completed: 'Completed', cancelled: 'Cancelled' };
const dateTime = ts => new Date(String(ts).replace(' ', 'T') + 'Z')
  .toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dhaka' });


/* ===== 3. Overview ===== */
async function renderOverview() {
  const [s, recent] = await Promise.all([api.get('/api/admin/stats'), api.get('/api/admin/tasks?status=all')]);
  setPendingBadge(s.pendingHelpers);

  const kpi = (label, value, sub, cls = '') =>
    `<div class="card kpi ${cls}"><small>${label}</small><b>${value}</b><span>${sub}</span></div>`;

  $('#kpis').innerHTML = [
    kpi('Platform revenue', taka(s.platformRevenue), `From ${s.tasks.completed} completed task${s.tasks.completed === 1 ? '' : 's'}`, 'accent'),
    kpi('Active tasks', s.tasks.active, `${s.tasks.today} posted today`),
    kpi('Custom tasks', s.tasks.custom, `${s.tasks.total ? Math.round(s.tasks.custom / s.tasks.total * 100) : 0}% of all tasks`),
    kpi('Helper payouts', taka(s.helperEarnings), 'Earned by helpers'),
    kpi('Customers', s.customers, `${s.blockedUsers} blocked account${s.blockedUsers === 1 ? '' : 's'} (all roles)`),
    kpi('Helpers', s.helpers, `${s.onlineHelpers} online now`),
    kpi('Pending verification', s.pendingHelpers, s.pendingHelpers ? '<a class="link-btn" href="#helpers">Review now →</a>' : 'All caught up', s.pendingHelpers ? 'warn' : ''),
    kpi('Cancelled', s.tasks.cancelled, `${s.tasks.total} tasks in total`)
  ].join('');

  const bars = [
    ['Active', s.tasks.active, 'amber'],
    ['Completed', s.tasks.completed, ''],
    ['Cancelled', s.tasks.cancelled, 'grey'],
    ['Custom', s.tasks.custom, 'navy']
  ];
  const max = Math.max(1, s.tasks.total);
  $('#statusBars').innerHTML = bars.map(([l, n, c]) => `
    <div class="sbar"><span>${l}</span>
      <div class="sbar-track"><div class="sbar-fill ${c}" style="width:${(n / max * 100).toFixed(1)}%"></div></div>
      <b>${n}</b></div>`).join('');

  $('#recentTasks').innerHTML = recent.length ? `<table class="grid"><tbody>${recent.slice(0, 6).map(t => `
      <tr><td><b>#${t.id}</b> ${esc(t.service)}${t.serviceKey === 'custom' ? '<span class="custom-tag">Custom</span>' : ''}
        <small>${esc(t.customer)}${t.helper ? ' → ' + esc(t.helper) : ''} · ${esc(timeAgo(t.createdAt))}</small></td>
        <td><span class="st ${t.status}">${STATUS_LABEL[t.status]}</span></td></tr>`).join('')}</tbody></table>`
    : '<p class="empty-row">No tasks yet.</p>';
}

function setPendingBadge(n) {
  $('#pendingBadge').textContent = n;
  $('#pendingBadge').hidden = !n;
}


/* ===== 4. Helper verification ===== */
async function renderHelpers() {
  const list = await api.get(`/api/admin/helpers?status=${filters.helpers}`);
  if (filters.helpers === 'pending') setPendingBadge(list.length);

  if (!list.length) {
    $('#helperList').innerHTML = `<section class="card"><p class="empty-row">${
      filters.helpers === 'pending' ? 'No helpers waiting for verification.' : 'No helpers found.'}</p></section>`;
    return;
  }

  $('#helperList').innerHTML = list.map(h => {
    const doc = (field, label, has) => has
      ? `<button class="doc" data-action="view-doc" data-id="${h.id}" data-field="${field}" data-label="${esc(h.name)} – ${label}">
           <span data-img="/api/files/helper/${h.id}/${field}">Loading…</span><em>${label}</em></button>`
      : `<div class="doc missing">No ${label.toLowerCase()} uploaded</div>`;

    return `
      <section class="card hcard">
        <div class="hcard-top">
          <span class="hcard-av" ${h.hasPhoto ? `data-img="/api/files/helper/${h.id}/photo"` : ''}>${esc(h.name.charAt(0))}</span>
          <div><b>${esc(h.name)}</b><span>${esc(h.area || '')} · joined ${esc(timeAgo(h.createdAt))}</span></div>
          <span class="pill ${h.verified ? 'teal' : 'amber'}" style="margin-left:auto">${h.verified ? 'Verified' : 'Pending'}</span>
        </div>
        <dl>
          <dt>Phone</dt><dd>${esc(h.phone)}</dd>
          <dt>NID no.</dt><dd>${esc(h.nid)}</dd>
          <dt>Travels by</dt><dd>${esc(h.travel.join(', ') || '–')}</dd>
          ${h.blocked ? '<dt>Account</dt><dd style="color:var(--red)">Blocked</dd>' : ''}
        </dl>
        <div class="docs">${doc('nid_front', 'NID front', h.hasNidFront)}${doc('nid_back', 'NID back', h.hasNidBack)}</div>
        <div class="btn-row">
          ${h.verified
            ? `<button class="btn btn-outline" data-action="unverify" data-id="${h.id}" data-name="${esc(h.name)}">Revoke verification</button>`
            : `<button class="btn btn-outline" data-action="reject-helper" data-id="${h.id}" data-name="${esc(h.name)}">Reject</button>
               <button class="btn btn-primary" data-action="verify" data-id="${h.id}" data-name="${esc(h.name)}">Approve helper</button>`}
        </div>
      </section>`;
  }).join('');

  loadPrivateImages($('#helperList'));
}

/* NID images are private: fetch with the token, show as blob URLs */
function loadPrivateImages(root) {
  $$('[data-img]', root).forEach(async el => {
    try {
      const url = await api.imageUrl(el.dataset.img);
      blobUrls.push(url);
      el.innerHTML = `<img src="${url}" alt="">`;
      if (el.tagName === 'SPAN' && el.parentElement.classList.contains('doc')) el.replaceWith(el.firstChild);
    } catch {
      if (!el.classList.contains('hcard-av')) el.textContent = 'Image not available';
    }
  });
}


/* ===== 5. Task monitor ===== */
async function renderTasks() {
  const list = await api.get(`/api/admin/tasks?status=${filters.tasks}`);
  if (!list.length) { $('#taskTable').innerHTML = '<p class="empty-row">No tasks in this list.</p>'; return; }

  const active = ['posted', 'accepted', 'pickup', 'delivery'];
  $('#taskTable').innerHTML = `
    <table class="grid">
      <thead><tr><th>Task</th><th>Customer → Helper</th><th>Route</th><th>Status</th><th>Total</th><th></th></tr></thead>
      <tbody>${list.map(t => `
        <tr>
          <td><b>#${t.id} ${esc(t.service)}</b>${t.serviceKey === 'custom' ? '<span class="custom-tag">Custom</span>' : ''}
            ${t.details ? `<small>“${esc(t.details)}”</small>` : ''}<small>${esc(dateTime(t.createdAt))}</small></td>
          <td>${esc(t.customer)}<small>${t.helper ? '→ ' + esc(t.helper) : 'No helper yet'}</small></td>
          <td>${esc(t.area || '')}<small>${esc(t.route)}</small></td>
          <td><span class="st ${t.status}">${STATUS_LABEL[t.status]}</span></td>
          <td>${taka(t.total)}<small>fee ${taka(t.platformFee)}</small></td>
          <td>
            ${t.hasReceipt ? `<button class="btn btn-outline btn-sm" data-action="view-receipt" data-id="${t.id}">Receipt</button>` : ''}
            ${active.includes(t.status) ? `<button class="btn btn-outline btn-sm danger" data-action="cancel-task" data-id="${t.id}">Cancel</button>` : ''}
          </td>
        </tr>`).join('')}
      </tbody>
    </table>`;
}


/* ===== 6. Users ===== */
async function renderUsers() {
  const list = await api.get(`/api/admin/users${filters.users ? '?role=' + filters.users : ''}`);
  if (!list.length) { $('#userTable').innerHTML = '<p class="empty-row">No users.</p>'; return; }

  $('#userTable').innerHTML = `
    <table class="grid">
      <thead><tr><th>Name</th><th>Role</th><th>Phone / email</th><th>Area</th><th>Tasks</th><th>Joined</th><th></th></tr></thead>
      <tbody>${list.map(u => `
        <tr class="${u.blocked ? 'is-blocked' : ''}">
          <td><b>${esc(u.name)}</b>${u.blocked ? '<small style="color:var(--red)">Blocked</small>' : ''}</td>
          <td style="text-transform:capitalize">${esc(u.role)}</td>
          <td>${esc(u.phone)}<small>${esc(u.email || '')}</small></td>
          <td>${esc(u.area || '–')}</td>
          <td>${u.tasks}</td>
          <td>${esc(dateTime(u.createdAt))}</td>
          <td>${u.blocked
            ? `<button class="btn btn-outline btn-sm" data-action="unblock" data-id="${u.id}" data-name="${esc(u.name)}">Unblock</button>`
            : `<button class="btn btn-outline btn-sm danger" data-action="block" data-id="${u.id}" data-name="${esc(u.name)}">Block</button>`}</td>
        </tr>`).join('')}
      </tbody>
    </table>`;
}


/* ===== 7. Router (sidebar sections) ===== */
const RENDER = { overview: renderOverview, helpers: renderHelpers, tasks: renderTasks, users: renderUsers };

async function refresh() {
  blobUrls.forEach(URL.revokeObjectURL);
  blobUrls = [];
  try {
    await RENDER[view]();
  } catch (err) {
    toast(err.message);
  }
}

function showView(name) {
  view = VIEWS[name] ? name : 'overview';
  $$('.view').forEach(v => { v.hidden = v.id !== 'view-' + view; });
  $$('.nav-item').forEach(a => a.classList.toggle('active', a.dataset.view === view));
  $('#viewTitle').textContent = VIEWS[view].title;
  $('#viewSub').textContent = VIEWS[view].sub;
  closeSidebar();
  refresh();
}
window.addEventListener('hashchange', () => showView(location.hash.slice(1)));

$$('.tabs').forEach(tabs => tabs.addEventListener('click', e => {
  const b = e.target.closest('.tab');
  if (!b) return;
  $$('.tab', tabs).forEach(t => t.classList.toggle('active', t === b));
  filters[tabs.dataset.filter] = b.dataset.value;
  refresh();
}));


/* ===== 8. Actions ===== */
let toastTimer;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

function closeModals() {
  $$('.modal').forEach(m => { m.hidden = true; });
  document.body.classList.remove('no-scroll');
}
$$('.modal').forEach(m => m.addEventListener('click', e => { if (e.target === m) closeModals(); }));

function confirmAction(title, text, okLabel, fn) {
  $('#cfTitle').textContent = title;
  $('#cfText').textContent = text;
  $('#cfOk').textContent = okLabel;
  $('#cfOk').onclick = async () => {
    closeModals();
    try { await fn(); } catch (err) { toast(err.message); }
    refresh();
  };
  $('#confirmModal').hidden = false;
  document.body.classList.add('no-scroll');
}

async function showImage(url, title) {
  try {
    const src = await api.imageUrl(url);
    blobUrls.push(src);
    $('#imgTitle').textContent = title;
    $('#imgView').src = src;
    $('#imageModal').hidden = false;
    document.body.classList.add('no-scroll');
  } catch (err) { toast(err.message); }
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-action]');
  if (!b) return;
  const { id, name } = b.dataset;

  switch (b.dataset.action) {
    case 'verify':
      b.disabled = true;
      api.post(`/api/admin/helpers/${id}/verify`, { verified: true })
        .then(() => toast(`${name} is verified and can accept tasks now.`))
        .catch(err => toast(err.message))
        .finally(refresh);
      break;
    case 'reject-helper':
    case 'unverify':
      confirmAction(b.dataset.action === 'unverify' ? 'Revoke verification?' : 'Reject this helper?',
        `${name} will not be able to accept tasks. They get a notification.`, 'Yes, continue',
        () => api.post(`/api/admin/helpers/${id}/verify`, { verified: false }).then(() => toast('Helper set to unverified.')));
      break;
    case 'view-doc':
      showImage(`/api/files/helper/${id}/${b.dataset.field}`, b.dataset.label);
      break;
    case 'view-receipt':
      showImage(`/api/files/receipt/${id}`, `Receipt for task #${id}`);
      break;
    case 'cancel-task':
      confirmAction(`Cancel task #${id}?`, 'The customer and helper are notified at once. This cannot be undone.', 'Cancel task',
        () => api.post(`/api/admin/tasks/${id}/cancel`).then(() => toast(`Task #${id} cancelled.`)));
      break;
    case 'block':
      confirmAction(`Block ${name}?`, 'They are signed out immediately and cannot log in until unblocked.', 'Block user',
        () => api.post(`/api/admin/users/${id}/block`, { blocked: true }).then(() => toast(`${name} is blocked.`)));
      break;
    case 'unblock':
      api.post(`/api/admin/users/${id}/block`, { blocked: false })
        .then(() => toast(`${name} is unblocked.`))
        .catch(err => toast(err.message))
        .finally(refresh);
      break;
    case 'close-modal':
      closeModals();
      break;
  }
});


/* ===== 9. Sidebar + session ===== */
const sidebar = $('#sidebar');
const scrim = $('#scrim');
function closeSidebar() { sidebar.classList.remove('open'); scrim.classList.remove('show'); }
$('#menuBtn').addEventListener('click', () => { sidebar.classList.add('open'); scrim.classList.add('show'); });
scrim.addEventListener('click', closeSidebar);
$('#logoutBtn').addEventListener('click', session.logout);
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeModals(); closeSidebar(); } });


/* ===== 10. Start ===== */
if (user) {
  $('#adminName').textContent = user.name;
  showView(location.hash.slice(1));
  // Don't re-render under an open dialog: the admin may be mid-decision
  connectLive(() => { if ($$('.modal').every(m => m.hidden)) refresh(); }, { fallbackMs: 30000 });
}

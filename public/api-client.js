/* =========================================================
   HelpiGo – shared browser client
   Load it BEFORE the page script:  <script src="api-client.js"></script>
   ========================================================= */

/* Escape text before it goes into innerHTML (prevents XSS). */
const esc = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const taka = n => '৳' + Number(n || 0).toLocaleString('en-US');

const HOME_FOR_ROLE = { customer: 'customerDashboard.html', helper: 'helper-dashboard.html', admin: 'admin.html' };

const api = {
  token: () => localStorage.getItem('helpigo_token'),

  async request(method, url, body) {
    const isForm = body instanceof FormData;
    const res = await fetch(url, {
      method,
      headers: {
        ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}),
        ...(api.token() ? { Authorization: 'Bearer ' + api.token() } : {})
      },
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined
    });
    const data = await res.json().catch(() => ({}));

    const authRoute = url.startsWith('/api/auth/login') || url.startsWith('/api/auth/register') || url.startsWith('/api/auth/otp');
    if ((res.status === 401 || (res.status === 403 && /blocked/i.test(data.error || ''))) && !authRoute) {
      session.clear();                                    // expired session or blocked account
      location.href = 'login.html';
    }
    if (!res.ok) throw Object.assign(new Error(data.error || 'Request failed'), { status: res.status, errors: data.errors });
    return data;
  },

  get:  url        => api.request('GET', url),
  post: (url, b)   => api.request('POST', url, b || {}),
  put:  (url, b)   => api.request('PUT', url, b),
  del:  url        => api.request('DELETE', url),

  /* Private images (NID, receipts) need the Bearer header, so fetch them and use a blob URL. */
  async imageUrl(url) {
    const res = await fetch(url, { headers: { Authorization: 'Bearer ' + api.token() } });
    if (!res.ok) throw new Error('Image not available');
    return URL.createObjectURL(await res.blob());
  }
};

const session = {
  save(token, user) {
    localStorage.setItem('helpigo_token', token);
    localStorage.setItem('helpigo_user', JSON.stringify(user));
  },
  user() {
    try { return JSON.parse(localStorage.getItem('helpigo_user')); } catch { return null; }
  },
  clear() {
    localStorage.removeItem('helpigo_token');
    localStorage.removeItem('helpigo_user');
  },
  /* Call at the top of a protected page. Sends the visitor to the right place if needed. */
  require(role) {
    const user = session.user();
    if (!api.token() || !user) { location.replace('login.html' + (role === 'helper' ? '#helper' : role === 'admin' ? '#admin' : '')); return null; }
    if (role && user.role !== role) { location.replace(HOME_FOR_ROLE[user.role] || 'login.html'); return null; }
    return user;
  },
  logout() {
    session.clear();
    location.href = 'login.html';
  }
};

/* Live updates: the server sends "refresh" when something changes; the page re-fetches.
   A slow polling fallback keeps the page correct even if the socket drops. */
function connectLive(onRefresh, { fallbackMs = 20000 } = {}) {
  let timer = null;
  const run = reason => { clearTimeout(timer); timer = setTimeout(() => onRefresh(reason), 150); };

  if (window.io && api.token()) {
    const socket = window.io({ auth: { token: api.token() } });
    socket.on('refresh', msg => run(msg && msg.reason));
    socket.on('connect', () => document.documentElement.dataset.live = 'on');
    socket.on('disconnect', () => document.documentElement.dataset.live = 'off');
  }
  setInterval(() => { if (!document.hidden) onRefresh('poll'); }, fallbackMs);
}

/* "2 min ago" for SQLite UTC timestamps */
function timeAgo(ts) {
  const d = new Date(String(ts).replace(' ', 'T') + 'Z');
  const m = Math.max(0, Math.round((Date.now() - d.getTime()) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} hr ago` : `${Math.round(h / 24)} d ago`;
}

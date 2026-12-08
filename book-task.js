/* =========================================================
   HelpiGo – Post a task
   Live price from POST /api/tasks/quote, then POST /api/tasks.
   ========================================================= */

const user = session.require('customer');

const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];


/* ===== 1. Static data (mirrors the server lists) ===== */
const iconPaths = {
  dashboard: 'M4 4h6v7H4z M14 4h6v4h-6z M14 12h6v8h-6z M4 15h6v5H4z',
  plus:      'M12 5v14 M5 12h14',
  menu:      'M4 6h16 M4 12h16 M4 18h16',
  bolt:      'M13 2L4 14h7l-1 8 9-12h-7z',
  grocery:   'M3 4h2l2.4 11h10.2L20 7H6 M9 19.5h.01 M17 19.5h.01',
  medicine:  'M9.5 8.5l6 6 M4.5 15.5l6-6.5a3.5 3.5 0 015 5l-6 6.5a3.5 3.5 0 01-5-5z',
  shopping:  'M5 8h14l-1 12H6z M9 8a3 3 0 016 0',
  parcel:    'M3 7.5L12 3l9 4.5v9L12 21l-9-4.5z M3 7.5l9 4.5 9-4.5 M12 12v9',
  errands:   'M9 6h11 M9 12h11 M9 18h11 M4 6l1 1 2-2 M4 12l1 1 2-2 M4 18l1 1 2-2',
  custom:    'M4 20h4L19 9l-4-4L4 16z M14 6l4 4'
};
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${iconPaths[name]}"/></svg>`;

const SERVICES = [
  { key: 'custom',    title: 'Custom task', sub: 'Anything you need done – describe it in your own words' },
  { key: 'grocery',   title: 'Grocery' },
  { key: 'medicine',  title: 'Medicine' },
  { key: 'shopping',  title: 'Shopping' },
  { key: 'parcel',    title: 'Parcel' },
  { key: 'errands',   title: 'Daily errands' },
  { key: 'emergency', title: 'Emergency', icon: 'bolt' }
];
const AREAS = ['Dhanmondi', 'Gulshan', 'Banani', 'Uttara', 'Mirpur', 'Mohammadpur', 'Motijheel',
  'Bashundhara R/A', 'Badda', 'Rampura', 'Khilgaon', 'Old Dhaka', 'Tejgaon', 'Farmgate', 'Wari'];
const PAYMENT_METHODS = ['bKash', 'Nagad', 'Cash', 'Online'];
const VEHICLE_LABEL = { walking: 'Walking', rickshaw: 'Rickshaw', cng: 'CNG', motorcycle: 'Motorcycle' };


/* ===== 2. State ===== */
const params = new URLSearchParams(location.search);
let service = SERVICES.some(s => s.key === params.get('service')) ? params.get('service') : 'custom';
let payment = 'Cash';
let lastQuote = null;


/* ===== 3. Render the pickers ===== */
function renderServices() {
  $('#svcGrid').innerHTML = SERVICES.map(s => `
    <button type="button" role="radio" class="svc ${s.key === 'custom' ? 'custom' : ''}"
            data-service="${s.key}" aria-checked="${s.key === service}">
      <span class="ico svc-ico">${icon(s.icon || s.key)}</span>
      <span>${esc(s.title)}${s.sub ? `<small>${esc(s.sub)}</small>` : ''}</span>
    </button>`).join('');

  const custom = service === 'custom';
  $('#detailsBadge').textContent = custom ? 'Required for custom tasks' : 'Optional';
  $('#detailsBadge').className = 'pill ' + (custom ? 'amber' : 'teal');
}

function renderPayment() {
  $('#payChips').innerHTML = PAYMENT_METHODS.map(m =>
    `<button type="button" class="chip ${m === payment ? 'selected' : ''}" data-method="${m}">${m}</button>`).join('');
}

$('#area').innerHTML = AREAS.map(a => `<option>${esc(a)}</option>`).join('');


/* ===== 4. Form helpers ===== */
const form = $('#taskForm');

function values() {
  return {
    service,
    notes: $('#notes').value.trim(),
    pickup: $('#pickup').value.trim(),
    dropoff: $('#dropoff').value.trim(),
    area: $('#area').value,
    distance_km: Number($('#distance').value),
    shopping_est: $('#shopping').value === '' ? 0 : Number($('#shopping').value),
    vehicle: $('#vehicle').value || undefined,
    payment_method: payment
  };
}

function setFieldError(name, message) {
  const field = $('#f-' + name);
  if (!field) return;
  field.classList.toggle('has-error', !!message);
  $('.f-error', field).textContent = message || '';
}

function clearErrors() {
  $$('.f-field').forEach(f => { f.classList.remove('has-error'); $('.f-error', f).textContent = ''; });
  $('#formError').hidden = true;
}

/* Same rules as the server, so the user gets instant feedback */
function validate(v) {
  const errors = {};
  if (v.service === 'custom' && v.notes.length < 10) errors.notes = 'Describe your task (at least 10 characters)';
  if (v.pickup.length < 3)  errors.pickup  = 'Enter the pickup location';
  if (v.dropoff.length < 3) errors.dropoff = 'Enter the drop-off location';
  if (!(v.distance_km >= 0.1 && v.distance_km <= 50)) errors.distance_km = 'Distance must be between 0.1 and 50 km';
  if (!(Number.isInteger(v.shopping_est) && v.shopping_est >= 0 && v.shopping_est <= 50000)) errors.shopping_est = 'Enter a whole amount from 0 to 50,000';
  return errors;
}


/* ===== 5. Live quote ===== */
let quoteTimer, quoteSeq = 0;

function renderQuote(q) {
  const rows = [
    ['Shopping budget', q.shopping],
    ['Helper service fee', q.service],
    [`Distance fee (${values().distance_km} km × ৳15)`, q.distance],
    [`Transport (${VEHICLE_LABEL[q.vehicle]})`, q.transport],
    ['Platform fee', q.platform]
  ];
  const box = $('#quoteRows');
  box.className = '';
  box.innerHTML = rows.map(r => `<div class="cost-row"><span>${esc(r[0])}</span><span>${taka(r[1])}</span></div>`).join('') +
    `<div class="cost-total"><span>Estimated total</span><span>${taka(q.total)}</span></div>`;
}

function requestQuote() {
  clearTimeout(quoteTimer);
  quoteTimer = setTimeout(async () => {
    const seq = ++quoteSeq;
    const v = values();
    try {
      const q = await api.post('/api/tasks/quote', v);
      if (seq !== quoteSeq) return;                   // a newer request is on its way
      lastQuote = q;
      ['distance_km', 'shopping_est', 'vehicle'].forEach(k => setFieldError(k, ''));
      renderQuote(q);
    } catch (err) {
      if (seq !== quoteSeq) return;
      Object.entries(err.errors || {}).forEach(([k, m]) => setFieldError(k, m));
      $('#quoteRows').className = 'loading';
      $('#quoteRows').textContent = 'Fix the highlighted fields to see the price.';
    }
  }, 250);
}


/* ===== 6. Events ===== */
$('#svcGrid').addEventListener('click', e => {
  const b = e.target.closest('[data-service]');
  if (!b) return;
  service = b.dataset.service;
  renderServices();
  setFieldError('notes', '');
  history.replaceState(null, '', `book-task.html?service=${service}`);
});

$('#payChips').addEventListener('click', e => {
  const b = e.target.closest('[data-method]');
  if (!b) return;
  payment = b.dataset.method;
  renderPayment();
});

$('#notes').addEventListener('input', () => {
  $('#notesCount').textContent = `${$('#notes').value.length} / 500`;
  if ($('#f-notes').classList.contains('has-error') && $('#notes').value.trim().length >= 10) setFieldError('notes', '');
});

$('#examples').addEventListener('click', e => {
  const b = e.target.closest('[data-example]');
  if (!b) return;
  $('#notes').value = b.dataset.example;
  $('#notes').dispatchEvent(new Event('input'));
  if (service !== 'custom') { service = 'custom'; renderServices(); }
});

['#distance', '#shopping', '#vehicle'].forEach(sel => {
  $(sel).addEventListener('input', requestQuote);
  $(sel).addEventListener('change', requestQuote);
});

['#pickup', '#dropoff'].forEach(sel =>
  $(sel).addEventListener('input', () => { if ($(sel).value.trim().length >= 3) setFieldError(sel.slice(1), ''); }));

form.addEventListener('submit', async e => {
  e.preventDefault();
  clearErrors();

  const v = values();
  const errors = validate(v);
  if (Object.keys(errors).length) {
    Object.entries(errors).forEach(([k, m]) => setFieldError(k, m));
    $('#f-' + Object.keys(errors)[0])?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  const btn = $('#submitBtn');
  btn.disabled = true;
  btn.textContent = 'Posting…';
  try {
    await api.post('/api/tasks', v);
    if ($('#saveAddress').checked) {
      await api.post('/api/customer/addresses', { label: v.area, line: v.dropoff }).catch(() => {});
    }
    location.href = 'customerDashboard.html?posted=1';
  } catch (err) {
    Object.entries(err.errors || {}).forEach(([k, m]) => setFieldError(k, m));
    const box = $('#formError');
    box.innerHTML = esc(err.message) +
      (err.status === 409 ? ' <a href="customerDashboard.html">Open your active task →</a>' : '');
    box.hidden = false;
    btn.disabled = false;
    btn.textContent = 'Confirm & post task';
  }
});


/* ===== 7. Mobile sidebar ===== */
const sidebar = $('#sidebar');
const scrim = $('#scrim');
$('#menuBtn').addEventListener('click', () => { sidebar.classList.add('open'); scrim.classList.add('show'); });
scrim.addEventListener('click', () => { sidebar.classList.remove('open'); scrim.classList.remove('show'); });


/* ===== 8. Start ===== */
async function init() {
  $$('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });
  renderServices();
  renderPayment();
  requestQuote();

  // Prefill from the customer's profile: default payment + saved addresses
  try {
    const d = await api.get('/api/customer/dashboard');
    payment = d.payment || payment;
    renderPayment();
    if (AREAS.includes(d.user.area)) $('#area').value = d.user.area;
    $('#savedAddresses').innerHTML = d.addresses.map(a => `<option value="${esc(a.line)}">${esc(a.label)}</option>`).join('');
    if (d.addresses[0] && !$('#dropoff').value) $('#dropoff').value = d.addresses[0].line;
    if (d.task) {
      $('#formError').innerHTML = 'You already have an active task. <a href="customerDashboard.html">Open it →</a>';
      $('#formError').hidden = false;
    }
  } catch { /* the form still works without the prefill */ }

  if (service === 'custom') $('#notes').focus();
}

if (user) init();

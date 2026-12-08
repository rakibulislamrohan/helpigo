/* =========================================================
   HelpiGo – Register page script
   ========================================================= */

// Already logged in? Go straight to the right dashboard.
(() => {
  const u = session.user();
  if (api.token() && u && HOME_FOR_ROLE[u.role]) location.replace(HOME_FOR_ROLE[u.role]);
})();

const tabs        = document.querySelectorAll('.role-tab');
const panels      = document.querySelectorAll('[data-role-panel]');
const langBtn     = document.getElementById('langBtn');
const forms       = document.querySelectorAll('.reg-form');

let currentLang = localStorage.getItem('lang') || 'en';
let currentRole = 'customer';

/* ===== 1. Messages (error + success) ===== */
const messages = {
  en: {
    required: 'This field is required',
    phone:    'Enter a valid number like 01XXXXXXXXX',
    email:    'Enter a valid email address',
    nid:      'NID must be 10 or 17 digits',
    password: 'Use at least 8 characters',
    file:     'Please upload a photo',
    fileType: 'Please choose an image file',
    fileSize: 'Image must be smaller than 5 MB',
    terms:    'Please accept the Terms and Privacy Policy',
    travel:   'Select at least one option',
    success:  'Account created! Taking you to your dashboard…',
    duplicate:'An account with this phone or email already exists'
  },
  bn: {
    required: 'এই ঘরটি পূরণ করুন',
    phone:    '01XXXXXXXXX ধরনের সঠিক নম্বর দিন',
    email:    'সঠিক ইমেইল ঠিকানা দিন',
    nid:      'এনআইডি ১০ বা ১৭ সংখ্যার হতে হবে',
    password: 'কমপক্ষে ৮ অক্ষর ব্যবহার করুন',
    file:     'একটি ছবি আপলোড করুন',
    fileType: 'একটি ছবির ফাইল বেছে নিন',
    fileSize: 'ছবি ৫ MB এর কম হতে হবে',
    terms:    'শর্তাবলী ও প্রাইভেসি পলিসিতে সম্মত হোন',
    travel:   'কমপক্ষে একটি অপশন বেছে নিন',
    success:  'অ্যাকাউন্ট তৈরি হয়েছে! ড্যাশবোর্ডে নিয়ে যাওয়া হচ্ছে…',
    duplicate:'এই ফোন বা ইমেইলে আগেই অ্যাকাউন্ট আছে'
  }
};


/* ===== 2. Role tabs (Customer / Helper) ===== */
function setRole(role) {
  currentRole = role;

  tabs.forEach(tab => {
    const active = tab.dataset.role === role;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', active);
  });

  panels.forEach(panel => {
    panel.hidden = panel.dataset.rolePanel !== role;
  });

  history.replaceState(null, '', '#' + role);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

tabs.forEach(tab => {
  tab.addEventListener('click', () => setRole(tab.dataset.role));
});

// #helper দিয়ে সরাসরি Helper ট্যাব খোলা যাবে (যেমন register.html#helper)
setRole(location.hash === '#helper' ? 'helper' : 'customer');


/* ===== 3. Show / hide password ===== */
function updateToggleText(btn, input) {
  const showing = input.type === 'text';
  if (currentLang === 'bn') btn.textContent = showing ? 'লুকান' : 'দেখান';
  else                      btn.textContent = showing ? 'Hide'   : 'Show';
}

document.querySelectorAll('.toggle-pass').forEach(btn => {
  const input = btn.closest('.password-wrap').querySelector('input');
  btn.addEventListener('click', () => {
    input.type = input.type === 'password' ? 'text' : 'password';
    updateToggleText(btn, input);
  });
});


/* ===== 4. Input helpers (শুধু সংখ্যা) ===== */
document.querySelectorAll('input[data-rule="phone"]').forEach(input => {
  input.addEventListener('input', () => {
    input.value = input.value.replace(/\D/g, '').slice(0, 11);
  });
});

document.querySelectorAll('input[data-rule="nid"]').forEach(input => {
  input.addEventListener('input', () => {
    input.value = input.value.replace(/\D/g, '').slice(0, 17);
  });
});


/* ===== 5. Photo upload preview ===== */
document.querySelectorAll('.upload').forEach(label => {
  const input    = label.querySelector('input[type="file"]');
  const nameEl   = label.querySelector('.file-name');
  let previewUrl = null;

  input.addEventListener('change', () => {
    const file = input.files[0];
    const field = label.closest('.field');

    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }

    if (!file) {
      resetUpload(label, nameEl);
      return;
    }
    if (!file.type.startsWith('image/')) {
      input.value = '';
      resetUpload(label, nameEl);
      showError(field, 'fileType');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      input.value = '';
      resetUpload(label, nameEl);
      showError(field, 'fileSize');
      return;
    }

    previewUrl = URL.createObjectURL(file);
    label.style.backgroundImage = `url("${previewUrl}")`;
    label.classList.add('has-file');
    nameEl.textContent = file.name;
    showError(field, '');
  });
});

function resetUpload(label, nameEl) {
  label.style.backgroundImage = '';
  label.classList.remove('has-file');
  nameEl.textContent = '';
}


/* ===== 6. Validation ===== */
function showError(field, key) {
  field.dataset.err = key || '';
  field.classList.toggle('has-error', !!key);
  const msg = field.querySelector('.error-msg');
  if (msg) msg.textContent = key ? messages[currentLang][key] : '';
}

function checkInput(input) {
  const rule  = input.dataset.rule;
  const value = input.value.trim();

  switch (rule) {
    case 'required':
      return value ? '' : 'required';
    case 'phone':
      if (!value) return 'required';
      return /^01[3-9]\d{8}$/.test(value) ? '' : 'phone';
    case 'email':
      if (!value) return '';                       // ঐচ্ছিক
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? '' : 'email';
    case 'nid':
      if (!value) return 'required';
      return /^(\d{10}|\d{17})$/.test(value) ? '' : 'nid';
    case 'password':
      if (!value) return 'required';
      return value.length >= 8 ? '' : 'password';
    case 'file':
      return input.files.length ? '' : 'file';
    case 'terms':
      return input.checked ? '' : 'terms';
    default:
      return '';
  }
}

function validateForm(form) {
  let firstInvalid = null;

  // সাধারণ ইনপুট, select, file, checkbox
  form.querySelectorAll('[data-rule]').forEach(input => {
    const field = input.closest('.field');
    const key = checkInput(input);
    showError(field, key);
    if (key && !firstInvalid) firstInvalid = input.type === 'file' ? input.closest('.upload') : input;
  });

  // Travel mode (অন্তত একটি)
  const travel = form.querySelector('[data-group="travel"]');
  if (travel) {
    const any = travel.querySelectorAll('input:checked').length > 0;
    showError(travel, any ? '' : 'travel');
    if (!any && !firstInvalid) firstInvalid = travel;
  }

  return firstInvalid;
}

// লেখার সময় error সরিয়ে দেওয়া
forms.forEach(form => {
  form.addEventListener('input', e => {
    const input = e.target;
    if (input.dataset.rule && input.type !== 'file') {
      const field = input.closest('.field');
      if (field.classList.contains('has-error')) showError(field, checkInput(input));
    }
  });
  form.addEventListener('change', e => {
    const input = e.target;
    const field = input.closest('.field');
    if (input.dataset.rule === 'terms' || input.dataset.rule === 'required') {
      if (field.classList.contains('has-error')) showError(field, checkInput(input));
    }
    if (field && field.dataset.group === 'travel') {
      showError(field, field.querySelectorAll('input:checked').length ? '' : 'travel');
    }
  });
});


/* ===== 7. Submit  →  POST /api/auth/register ===== */
// Server-side field errors use the same keys as the messages above.
function applyServerErrors(form, errors) {
  let first = null;
  Object.entries(errors || {}).forEach(([name, key]) => {
    const input = form.querySelector(`[name="${name}"]`);
    const field = input && input.closest('.field');
    if (!field) return;
    showError(field, messages[currentLang][key] ? key : 'required');
    if (!first) first = field;
  });
  return first;
}

forms.forEach(form => {
  form.addEventListener('submit', async e => {
    e.preventDefault();

    const firstInvalid = validateForm(form);
    if (firstInvalid) {
      firstInvalid.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (firstInvalid.focus) firstInvalid.focus({ preventScroll: true });
      return;
    }

    const btn = form.querySelector('.btn-submit');
    const success = form.querySelector('.form-success');
    const errorBox = form.querySelector('.form-error');
    errorBox.hidden = true;
    btn.disabled = true;

    const data = new FormData(form);
    data.append('role', currentRole);

    try {
      const { token, user } = await api.post('/api/auth/register', data);
      session.save(token, user);
      success.textContent = messages[currentLang].success;
      success.hidden = false;
      setTimeout(() => { location.href = HOME_FOR_ROLE[user.role]; }, 900);
    } catch (err) {
      btn.disabled = false;
      const dup = err.status === 409;
      const first = applyServerErrors(form, dup ? Object.fromEntries(Object.keys(err.errors || {}).map(k => [k, 'duplicate'])) : err.errors);
      if (first) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
      errorBox.textContent = dup ? messages[currentLang].duplicate : err.message;
      errorBox.hidden = false;
    }
  });
});


/* ===== 8. Language toggle (English <-> বাংলা) ===== */
// প্রথমে ইংরেজি টেক্সট ও placeholder সংরক্ষণ
document.querySelectorAll('[data-bn]').forEach(el => { el.dataset.en = el.innerHTML; });
document.querySelectorAll('[data-bn-ph]').forEach(el => { el.dataset.enPh = el.placeholder; });

function applyLanguage(lang) {
  currentLang = lang;

  document.querySelectorAll('[data-bn]').forEach(el => {
    el.innerHTML = lang === 'bn' ? el.dataset.bn : el.dataset.en;
  });
  document.querySelectorAll('[data-bn-ph]').forEach(el => {
    el.placeholder = lang === 'bn' ? el.dataset.bnPh : el.dataset.enPh;
  });

  // Show/Hide বাটন
  document.querySelectorAll('.toggle-pass').forEach(btn => {
    updateToggleText(btn, btn.closest('.password-wrap').querySelector('input'));
  });

  // দেখানো error গুলো নতুন ভাষায়
  document.querySelectorAll('.field.has-error').forEach(field => {
    showError(field, field.dataset.err);
  });

  // সফল বার্তা
  document.querySelectorAll('.form-success:not([hidden])').forEach(el => {
    el.textContent = messages[lang].success;
  });

  document.documentElement.lang = lang;
  langBtn.textContent = lang === 'en' ? 'বাংলা' : 'English';
  localStorage.setItem('lang', lang);
}

langBtn.addEventListener('click', () => {
  applyLanguage(currentLang === 'en' ? 'bn' : 'en');
});

applyLanguage(currentLang);
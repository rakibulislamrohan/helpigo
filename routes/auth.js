const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { upload, removeFiles } = require('../lib/upload');
const { createOtp, verifyOtp, sendSms } = require('../lib/otp');
const { requireAuth } = require('../middleware/auth');
const V = require('../lib/validate');

const router = express.Router();
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);   // keeps timing equal for unknown users

const sign = user => jwt.sign({ sub: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });
const publicUser = u => ({ id: u.id, name: u.name, role: u.role, phone: u.phone, area: u.area });

/* ---------- Register ---------- */
const registerUpload = upload.fields([
  { name: 'nid_front', maxCount: 1 },
  { name: 'nid_back',  maxCount: 1 },
  { name: 'photo',     maxCount: 1 }
]);

router.post('/register', registerUpload, async (req, res) => {
  const files = req.files || {};
  const all = Object.values(files).flat();
  const fail = (status, errors, error = 'Please check the form') => {
    removeFiles(all);
    return res.status(status).json({ error, errors });
  };

  const b = req.body || {};
  const role = b.role;
  if (!['customer', 'helper'].includes(role)) return fail(400, { role: 'invalid' });

  const errors = {};
  const name  = String(b.name || '').trim();
  const phone = V.normalizePhone(b.phone);
  const email = String(b.email || '').trim().toLowerCase() || null;
  const area  = String(b.area || '').trim();
  const password = String(b.password || '');

  if (!name || name.length > 80)        errors.name = 'required';
  if (!V.PHONE_RE.test(phone))          errors.phone = 'phone';
  if (email && !V.EMAIL_RE.test(email)) errors.email = 'email';
  if (!V.AREAS.includes(area))          errors.area = 'required';
  if (password.length < 8 || password.length > 72) errors.password = 'password';   // bcrypt max is 72 bytes

  let travel = [], nid = null;
  if (role === 'helper') {
    nid = String(b.nid || '').trim();
    if (!V.NID_RE.test(nid)) errors.nid = 'nid';

    travel = [].concat(b.travel || []).flatMap(x => String(x).split(','))
      .map(x => x.trim()).filter(x => V.TRAVEL_MODES.includes(x));
    if (!travel.length) errors.travel = 'travel';

    ['nid_front', 'nid_back', 'photo'].forEach(f => { if (!files[f]) errors[f] = 'file'; });
  }
  if (Object.keys(errors).length) return fail(400, errors);

  const dup = db.prepare('SELECT phone, email FROM users WHERE phone = ? OR (email IS NOT NULL AND email = ?)').get(phone, email);
  if (dup) return fail(409, { [dup.phone === phone ? 'phone' : 'email']: 'duplicate' }, 'An account with this phone/email already exists');

  const hash = await bcrypt.hash(password, 10);
  const autoVerify = process.env.AUTO_VERIFY_HELPERS === 'true' ? 1 : 0;

  const user = db.transaction(() => {
    const { lastInsertRowid } = db.prepare(
      'INSERT INTO users (role, name, phone, email, area, password_hash) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(role, name, phone, email, area, hash);

    if (role === 'helper') {
      db.prepare(`INSERT INTO helper_profiles (user_id, travel, nid, nid_front, nid_back, photo, verified)
                  VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .run(lastInsertRowid, JSON.stringify(travel), nid,
             files.nid_front[0].filename, files.nid_back[0].filename, files.photo[0].filename, autoVerify);
    }
    return db.prepare('SELECT * FROM users WHERE id = ?').get(lastInsertRowid);
  })();

  res.status(201).json({
    token: sign(user),
    user: publicUser(user),
    message: role === 'helper' && !autoVerify
      ? 'Account created. Our team will review your ID before you can accept tasks.'
      : 'Account created.'
  });
});

/* ---------- Login (password or OTP) ---------- */
router.post('/login', async (req, res) => {
  const { identifier = '', password = '', otp = '', role } = req.body || {};
  const id = String(identifier).trim();
  if (!id) return res.status(400).json({ error: 'Enter your phone number or email' });

  const looksLikePhone = /^[+\d][\d\s-]*$/.test(id);
  const user = looksLikePhone
    ? db.prepare('SELECT * FROM users WHERE phone = ?').get(V.normalizePhone(id))
    : db.prepare('SELECT * FROM users WHERE email = ?').get(id.toLowerCase());

  let ok = false;
  if (otp) {
    ok = !!user && verifyOtp(user.phone, String(otp));
  } else {
    const match = await bcrypt.compare(String(password), user ? user.password_hash : DUMMY_HASH);
    ok = !!user && match;
  }
  if (!ok) return res.status(401).json({ error: 'Invalid login details' });
  if (user.blocked) return res.status(403).json({ error: 'This account has been blocked. Please contact support.' });

  if (role && user.role !== role) {
    return res.status(403).json({ error: `This is not a ${role} account. Switch the tab and try again.` });
  }
  res.json({ token: sign(user), user: publicUser(user) });
});

/* ---------- Send OTP ---------- */
router.post('/otp/send', async (req, res) => {
  const phone = V.normalizePhone((req.body || {}).phone);
  if (!V.PHONE_RE.test(phone)) return res.status(400).json({ error: 'Enter a valid number like 01XXXXXXXXX' });

  const user = db.prepare('SELECT id FROM users WHERE phone = ?').get(phone);
  if (user) {
    const code = createOtp(phone);
    if (!code) return res.status(429).json({ error: 'Please wait before requesting another code' });
    await sendSms(phone, code);
  }
  // same answer whether or not the number exists (no account enumeration)
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

module.exports = router;

// In-memory OTP store (fine for one server process; use Redis if you run several).
const crypto = require('crypto');
const store = new Map();   // phone -> { code, expires, attempts, sentAt }

const TTL_MS = 5 * 60 * 1000;
const COOLDOWN_MS = 30 * 1000;

function createOtp(phone) {
  const prev = store.get(phone);
  if (prev && Date.now() - prev.sentAt < COOLDOWN_MS) return null;      // too soon
  const code = String(crypto.randomInt(100000, 1000000));
  store.set(phone, { code, expires: Date.now() + TTL_MS, attempts: 0, sentAt: Date.now() });
  return code;
}

function verifyOtp(phone, code) {
  const rec = store.get(phone);
  if (!rec || rec.expires < Date.now() || rec.attempts >= 5) return false;
  rec.attempts++;
  const a = Buffer.from(rec.code), b = Buffer.from(String(code));
  const ok = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (ok) store.delete(phone);
  return ok;
}

// TODO: plug in your SMS gateway here (SSL Wireless, Alpha SMS, Banglalink, ...)
async function sendSms(phone, code) {
  console.log(`[OTP] ${phone} -> ${code}`);
}

module.exports = { createOtp, verifyOtp, sendSms };

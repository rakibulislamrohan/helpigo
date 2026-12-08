const PHONE_RE = /^01[3-9]\d{8}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NID_RE   = /^(\d{10}|\d{17})$/;

const AREAS = ['Dhanmondi','Gulshan','Banani','Uttara','Mirpur','Mohammadpur','Motijheel',
  'Bashundhara R/A','Badda','Rampura','Khilgaon','Old Dhaka','Tejgaon','Farmgate','Wari'];
const TRAVEL_MODES = ['walking','rickshaw','cng','motorcycle'];
const PAYMENT_METHODS = ['bKash','Nagad','Cash','Online'];

// +8801XXXXXXXXX / 8801XXXXXXXXX / 01XXXXXXXXX  ->  01XXXXXXXXX
function normalizePhone(v) {
  let p = String(v || '').replace(/[\s-]/g, '');
  if (p.startsWith('+880')) p = '0' + p.slice(4);
  else if (p.startsWith('880')) p = '0' + p.slice(3);
  return p;
}

function toId(v) {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

module.exports = { PHONE_RE, EMAIL_RE, NID_RE, AREAS, TRAVEL_MODES, PAYMENT_METHODS, normalizePhone, toId };

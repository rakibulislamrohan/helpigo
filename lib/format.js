const SERVICES = {
  grocery:   { title: 'Grocery Shopping',         icon: 'grocery'  },
  medicine:  { title: 'Medicine Pickup',          icon: 'medicine' },
  shopping:  { title: 'Personal Shopping',        icon: 'shopping' },
  parcel:    { title: 'Parcel Pickup & Delivery', icon: 'parcel'   },
  errands:   { title: 'Daily Errands',            icon: 'errands'  },
  emergency: { title: 'Emergency Assistance',     icon: 'bolt'     },
  custom:    { title: 'Custom Task',              icon: 'custom'   }
};

const taka = n => '৳' + Number(n).toLocaleString('en-US');

// "Nusrat Karim" -> "Nusrat K."
function shortName(name = '') {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return parts[0] || '';
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

// SQLite datetime('now') is UTC "YYYY-MM-DD HH:MM:SS"
const toDate = ts => new Date(String(ts).replace(' ', 'T') + 'Z');

function ago(ts) {
  const m = Math.max(0, Math.round((Date.now() - toDate(ts).getTime()) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} hr ago` : `${Math.round(h / 24)} d ago`;
}

const dateShort = ts =>
  toDate(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Dhaka' });

const taskTotal = t =>
  (t.shopping_actual ?? t.shopping_est) + t.service_fee + t.distance_fee + t.transport_fee + t.platform_fee;

module.exports = { SERVICES, taka, shortName, ago, dateShort, taskTotal };

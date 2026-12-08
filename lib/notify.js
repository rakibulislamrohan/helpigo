const db = require('../db');
const realtime = require('./realtime');

// Saves an in-app notification and pushes a live refresh to that user.
function notify(userId, title, body, reason = 'notification') {
  db.prepare('INSERT INTO notifications (user_id, title, body) VALUES (?, ?, ?)').run(userId, title, body);
  realtime.emit({ users: [userId] }, reason);
}
module.exports = notify;

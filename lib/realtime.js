// Real-time updates over Socket.io.
// Clients only receive a small "refresh" signal and then re-fetch their data
// through the normal REST API, so all business rules stay in one place.
const jwt = require('jsonwebtoken');
const db = require('../db');

let io = null;

function attach(server) {
  const { Server } = require('socket.io');
  io = new Server(server, {
    cors: process.env.CORS_ORIGIN ? { origin: process.env.CORS_ORIGIN.split(',').map(s => s.trim()) } : undefined
  });

  // Every socket must present a valid JWT; the user is loaded from the database.
  io.use((socket, next) => {
    try {
      const payload = jwt.verify(String(socket.handshake.auth.token || ''), process.env.JWT_SECRET);
      const user = db.prepare('SELECT id, role, blocked FROM users WHERE id = ?').get(payload.sub);
      if (!user || user.blocked) return next(new Error('unauthorized'));
      socket.user = user;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', socket => {
    const { id, role } = socket.user;
    socket.join(`user:${id}`);
    if (role === 'helper') socket.join('helpers');
    if (role === 'admin') socket.join('admins');
  });
}

/**
 * Tell clients that something changed.
 * @param {object} to  { users: [ids], helpers: true, admins: true }
 * @param {string} reason  short machine-readable reason, e.g. "task:new"
 */
function emit(to = {}, reason = 'update') {
  if (!io) return;
  const rooms = [...new Set((to.users || []).filter(Boolean).map(id => `user:${id}`))];
  if (to.helpers) rooms.push('helpers');
  if (to.admins !== false) rooms.push('admins');          // admins see everything by default
  if (rooms.length) io.to(rooms).emit('refresh', { reason, at: Date.now() });
}

module.exports = { attach, emit };

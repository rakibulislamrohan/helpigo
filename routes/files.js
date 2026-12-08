// Uploads are NOT public. They are served only to people who are allowed to see them.
const express = require('express');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');
const { UPLOAD_DIR } = require('../lib/upload');
const { toId } = require('../lib/validate');

const router = express.Router();
router.use(requireAuth);

const send = (res, name) =>
  name ? res.sendFile(name, { root: UPLOAD_DIR, headers: { 'Cache-Control': 'private, max-age=300' } })
       : res.status(404).json({ error: 'File not found' });

/* receipt: the customer or helper of that task (or admin) */
router.get('/receipt/:taskId', (req, res) => {
  const id = toId(req.params.taskId);
  const t = id && db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!t) return res.status(404).json({ error: 'File not found' });
  const ok = req.user.role === 'admin' || t.customer_id === req.user.id || t.helper_id === req.user.id;
  if (!ok) return res.status(403).json({ error: 'Not allowed' });
  send(res, t.receipt);
});

/* helper photo: any logged-in user. NID images: the helper and admin only */
router.get('/helper/:userId/:field', (req, res) => {
  const id = toId(req.params.userId);
  const field = req.params.field;
  if (!id || !['photo', 'nid_front', 'nid_back'].includes(field)) return res.status(404).json({ error: 'File not found' });

  if (field !== 'photo' && req.user.role !== 'admin' && req.user.id !== id) {
    return res.status(403).json({ error: 'Not allowed' });
  }
  const p = db.prepare('SELECT * FROM helper_profiles WHERE user_id = ?').get(id);
  send(res, p && p[field]);
});

module.exports = router;

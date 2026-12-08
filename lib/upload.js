const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads'));
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + EXT[file.mimetype])
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 3 },        // 5 MB, same as the frontend
  fileFilter: (req, file, cb) => {
    if (EXT[file.mimetype]) return cb(null, true);
    const err = new Error('Only JPG, PNG or WebP images are allowed');
    err.status = 400;
    cb(err);
  }
});

function removeFiles(files) {
  [].concat(files || []).forEach(f => {
    const name = typeof f === 'string' ? f : f.filename;
    if (name) fs.unlink(path.join(UPLOAD_DIR, name), () => {});
  });
}

module.exports = { upload, removeFiles, UPLOAD_DIR };

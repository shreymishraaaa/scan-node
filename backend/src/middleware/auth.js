const jwt = require('jsonwebtoken');
const db = require('../config/db');

// The database lookup is deliberate: a disabled account loses access even if its JWT is valid.
async function auth(req, res, next) {
  try {
    const authorization = req.get('authorization');
    const token = req.cookies?.token ||
      (authorization?.startsWith('Bearer ') ? authorization.slice(7) : null);

    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const payload = jwt.verify(token, process.env.JWT_SECRET, { issuer: 'scannode' });
    if (!payload?.sub) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    const { rows } = await db.query(
      `SELECT id, name, email, role, is_active, created_by, created_at
       FROM users
       WHERE id = $1`,
      [payload.sub]
    );
    const user = rows[0];

    if (!user || !user.is_active) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    req.user = user;
    return next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
    return next(error);
  }
}

module.exports = auth;

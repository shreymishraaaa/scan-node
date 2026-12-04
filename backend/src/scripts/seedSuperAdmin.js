require('dotenv').config();

const bcrypt = require('bcryptjs');
const db = require('../config/db');

async function seedSuperAdmin() {
  const name = process.env.SEED_SUPER_ADMIN_NAME?.trim();
  const email = process.env.SEED_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_SUPER_ADMIN_PASSWORD;

  if (!name || !email || !password || password.length < 12) {
    throw new Error(
      'Set SEED_SUPER_ADMIN_NAME, SEED_SUPER_ADMIN_EMAIL, and a 12+ character SEED_SUPER_ADMIN_PASSWORD.'
    );
  }

  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query(
      'SELECT id, role FROM users WHERE email = $1 FOR UPDATE',
      [email]
    );

    if (existing.rowCount) {
      const user = existing.rows[0];
      if (user.role !== 'super_admin') {
        throw new Error('The seed email belongs to a non-super-admin user; refusing to change its role.');
      }
      await client.query('COMMIT');
      console.log(`Super admin already exists (${user.id}); no changes made.`);
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const result = await client.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, 'super_admin')
       RETURNING id, email`,
      [name, email, passwordHash]
    );
    await client.query('COMMIT');
    console.log(`Created super admin ${result.rows[0].email} (${result.rows[0].id}).`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

seedSuperAdmin()
  .catch((error) => {
    console.error(`Could not seed super admin: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => db.end());

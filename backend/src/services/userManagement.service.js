const bcrypt = require('bcryptjs');
const db = require('../config/db');
const AppError = require('../utils/AppError');

function publicManagedUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.is_active,
    createdBy: user.created_by,
    createdAt: user.created_at,
  };
}

async function createStaffUser({ name, email, password, role, createdBy }) {
  const passwordHash = await bcrypt.hash(password, 12);
  try {
    const { rows } = await db.query(
      `INSERT INTO users (name, email, password_hash, role, created_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, email, role, is_active, created_by, created_at`,
      [name, email, passwordHash, role, createdBy]
    );
    return publicManagedUser(rows[0]);
  } catch (error) {
    if (error.code === '23505') throw new AppError(409, 'A user with this email already exists');
    throw error;
  }
}

async function createPublicVolunteer(input) {
  return createStaffUser({ ...input, role: 'volunteer', createdBy: null });
}

async function listUsers(role, requester) {
  const parameters = [role];
  let ownershipClause = '';
  if (requester.role !== 'super_admin') {
    parameters.push(requester.id);
    ownershipClause = 'AND created_by = $2';
  }
  const { rows } = await db.query(
    `SELECT id, name, email, role, is_active, created_by, created_at
     FROM users
     WHERE role = $1 ${ownershipClause}
     ORDER BY is_active DESC, created_at DESC`,
    parameters
  );
  return rows.map(publicManagedUser);
}

async function findManageableUser({ userId, expectedRole, requester }) {
  const parameters = [userId, expectedRole];
  let ownershipClause = '';
  if (requester.role !== 'super_admin') {
    parameters.push(requester.id);
    ownershipClause = 'AND created_by = $3';
  }
  const { rows } = await db.query(
    `SELECT id, name, email, role, is_active, created_by, created_at
     FROM users
     WHERE id = $1 AND role = $2 ${ownershipClause}`,
    parameters
  );
  if (!rows[0]) throw new AppError(404, `${expectedRole === 'admin' ? 'Admin' : 'Volunteer'} not found`);
  return rows[0];
}

async function deactivateStaffUser({ userId, expectedRole, requester }) {
  if (userId === requester.id) throw new AppError(400, 'You cannot deactivate your own account');
  await findManageableUser({ userId, expectedRole, requester });
  const { rows } = await db.query(
    `UPDATE users
     SET is_active = FALSE
     WHERE id = $1
     RETURNING id, name, email, role, is_active, created_by, created_at`,
    [userId]
  );
  return publicManagedUser(rows[0]);
}

module.exports = {
  createStaffUser,
  createPublicVolunteer,
  listUsers,
  findManageableUser,
  deactivateStaffUser,
};

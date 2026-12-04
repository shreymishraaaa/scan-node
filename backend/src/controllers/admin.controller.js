const asyncHandler = require('../utils/asyncHandler');
const { createStaffUser, listUsers, deactivateStaffUser } = require('../services/userManagement.service');

const createAdmin = asyncHandler(async (req, res) => {
  const admin = await createStaffUser({ ...req.body, role: 'admin', createdBy: req.user.id });
  res.status(201).json({ admin });
});

const listAdmins = asyncHandler(async (req, res) => {
  const admins = await listUsers('admin', req.user);
  res.json({ admins });
});

const deactivateAdmin = asyncHandler(async (req, res) => {
  const admin = await deactivateStaffUser({
    userId: req.params.adminId,
    expectedRole: 'admin',
    requester: req.user,
  });
  res.json({ admin });
});

module.exports = { createAdmin, listAdmins, deactivateAdmin };

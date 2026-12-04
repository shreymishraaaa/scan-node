const asyncHandler = require('../utils/asyncHandler');
const { createStaffUser, listUsers, deactivateStaffUser } = require('../services/userManagement.service');

const createVolunteer = asyncHandler(async (req, res) => {
  const volunteer = await createStaffUser({ ...req.body, role: 'volunteer', createdBy: req.user.id });
  res.status(201).json({ volunteer });
});

const listVolunteers = asyncHandler(async (req, res) => {
  const volunteers = await listUsers('volunteer', req.user);
  res.json({ volunteers });
});

const deactivateVolunteer = asyncHandler(async (req, res) => {
  const volunteer = await deactivateStaffUser({
    userId: req.params.volunteerId,
    expectedRole: 'volunteer',
    requester: req.user,
  });
  res.json({ volunteer });
});

module.exports = { createVolunteer, listVolunteers, deactivateVolunteer };

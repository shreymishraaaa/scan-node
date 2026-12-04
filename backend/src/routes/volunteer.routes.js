const express = require('express');
const { z } = require('zod');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const { createVolunteer, listVolunteers, deactivateVolunteer } = require('../controllers/volunteer.controller');

const router = express.Router();
const staffSchema = z.object({
  name: z.string().trim().min(1).max(150),
  email: z.string().trim().toLowerCase().email().max(255),
  password: z.string().min(12).max(200),
}).strict();
const volunteerIdSchema = z.object({ volunteerId: z.string().uuid() });

router.use(auth, requireRole('super_admin', 'admin'));
router.get('/', listVolunteers);
router.post('/', validate.body(staffSchema), createVolunteer);
router.delete('/:volunteerId', validate.params(volunteerIdSchema), deactivateVolunteer);

module.exports = router;

const express = require('express');
const { z } = require('zod');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const {
  createAdmin,
  listAdmins,
  deactivateAdmin,
} = require('../controllers/admin.controller');

const router = express.Router();
const staffSchema = z.object({
  name: z.string().trim().min(1).max(150),
  email: z.string().trim().toLowerCase().email().max(255),
  password: z.string().min(12).max(200),
}).strict();
const adminIdSchema = z.object({ adminId: z.string().uuid() });

router.use(auth, requireRole('super_admin'));
router.get('/', listAdmins);
router.post('/', validate.body(staffSchema), createAdmin);
router.delete('/:adminId', validate.params(adminIdSchema), deactivateAdmin);

module.exports = router;

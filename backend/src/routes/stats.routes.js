const express = require('express');
const { z } = require('zod');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const { summary } = require('../controllers/stats.controller');

const router = express.Router();
const querySchema = z.object({
  eventId: z.string().uuid().optional(),
  interval: z.enum(['hour', 'day']).default('hour'),
}).strict();

router.get('/', auth, requireRole('super_admin', 'admin'), validate.query(querySchema), summary);

module.exports = router;

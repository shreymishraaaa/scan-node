const express = require('express');
const { z } = require('zod');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const controller = require('../controllers/scan.controller');

const router = express.Router();
const scanSchema = z.object({
  qrToken: z.string().regex(/^[A-Za-z0-9_-]{32}$/, 'Invalid QR token'),
  eventId: z.string().uuid(),
}).strict();
const logQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
}).strict();

router.use(auth, requireRole('volunteer'));
router.get('/assigned-events', controller.assignedEvents);
router.post('/', validate.body(scanSchema), controller.scan);
router.get('/my-logs', validate.query(logQuerySchema), controller.myLogs);

module.exports = router;

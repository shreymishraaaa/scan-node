const express = require('express');
const multer = require('multer');
const { z } = require('zod');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const controller = require('../controllers/event.controller');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 5 },
});

const isoDateTime = z.string().datetime({ offset: true });
const eventSchema = z.object({
  name: z.string().trim().min(1).max(255),
  venue: z.string().trim().min(1).max(255),
  startsAt: isoDateTime,
  endsAt: isoDateTime,
}).strict().refine((event) => new Date(event.endsAt) > new Date(event.startsAt), {
  message: 'endsAt must be after startsAt',
  path: ['endsAt'],
});
const eventUpdateSchema = z.object({
  name: z.string().trim().min(1).max(255).optional(),
  venue: z.string().trim().min(1).max(255).optional(),
  startsAt: isoDateTime.optional(),
  endsAt: isoDateTime.optional(),
}).strict().refine((event) => Object.keys(event).length > 0, {
  message: 'At least one event field is required',
}).refine((event) => !event.startsAt || !event.endsAt || new Date(event.endsAt) > new Date(event.startsAt), {
  message: 'endsAt must be after startsAt',
  path: ['endsAt'],
});
const eventIdSchema = z.object({ eventId: z.string().uuid() });
const volunteerIdSchema = z.object({ eventId: z.string().uuid(), volunteerId: z.string().uuid() });
const assignmentSchema = z.object({ volunteerId: z.string().uuid() }).strict();
const guestQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().min(1).max(150).optional(),
}).strict();
const linkSheetSchema = z.object({
  sheetUrlOrId: z.string().trim().min(10).max(500),
  importTab: z.string().trim().max(128).optional(),
  syncTab: z.string().trim().max(128).optional(),
}).strict();
const sheetActionSchema = z.object({
  sheetUrlOrId: z.string().trim().min(10).max(500).optional(),
  tabName: z.string().trim().max(128).optional(),
}).strict();

router.use(auth, requireRole('super_admin', 'admin'));
router.get('/google-sheets/status', controller.googleSheetsStatus);
router.post('/google-sheets/check', validate.body(z.object({ sheetUrlOrId: z.string().trim().min(10).max(500) }).strict()), controller.checkSheet);
router.get('/', controller.list);
router.post('/', validate.body(eventSchema), controller.create);
router.get('/:eventId', validate.params(eventIdSchema), controller.detail);
router.patch('/:eventId', validate.params(eventIdSchema), validate.body(eventUpdateSchema), controller.update);
router.get('/:eventId/guests', validate.params(eventIdSchema), validate.query(guestQuerySchema), controller.guests);
router.get('/:eventId/guests/export.csv', validate.params(eventIdSchema), controller.exportGuestsCsv);
router.post('/:eventId/guests/import', validate.params(eventIdSchema), upload.single('file'), controller.importGuestCsv);
router.put('/:eventId/google-sheet', validate.params(eventIdSchema), validate.body(linkSheetSchema), controller.linkSheet);
router.get('/:eventId/google-sheet/data', validate.params(eventIdSchema), validate.query(z.object({ tab: z.string().trim().min(1).max(128).optional() }).strict()), controller.sheetData);
router.delete('/:eventId/google-sheet', validate.params(eventIdSchema), controller.unlinkSheet);
router.post('/:eventId/google-sheet/import', validate.params(eventIdSchema), validate.body(sheetActionSchema), controller.importSheet);
router.post('/:eventId/google-sheet/sync', validate.params(eventIdSchema), validate.body(sheetActionSchema), controller.syncSheet);
router.get('/:eventId/volunteers', validate.params(eventIdSchema), controller.volunteers);
router.post('/:eventId/volunteers', validate.params(eventIdSchema), validate.body(assignmentSchema), controller.assign);
router.delete('/:eventId/volunteers/:volunteerId', validate.params(volunteerIdSchema), controller.unassign);

module.exports = router;

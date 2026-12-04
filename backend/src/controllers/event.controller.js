const asyncHandler = require('../utils/asyncHandler');
const { findManageableUser } = require('../services/userManagement.service');
const {
  createEvent,
  listEvents,
  getEventDetail,
  updateEvent,
  listGuests,
  listGuestsForExport,
  listAssignedVolunteers,
  assignVolunteer,
  unassignVolunteer,
} = require('../services/event.service');
const { importGuests } = require('../services/guestImport.service');
const {
  getSheetsIntegrationStatus,
  linkGoogleSheet,
  unlinkGoogleSheet,
  importFromGoogleSheet,
  checkSheetAccess,
  getEventSheetData,
  syncToGoogleSheet,
} = require('../services/googleSheets.service');

const create = asyncHandler(async (req, res) => {
  const event = await createEvent(req.body, req.user);
  res.status(201).json({ event });
});

const list = asyncHandler(async (req, res) => {
  const events = await listEvents(req.user);
  res.json({ events });
});

const detail = asyncHandler(async (req, res) => {
  const event = await getEventDetail(req.params.eventId, req.user);
  res.json({ event });
});

const update = asyncHandler(async (req, res) => {
  const event = await updateEvent(req.params.eventId, req.body, req.user);
  res.json({ event });
});

const guests = asyncHandler(async (req, res) => {
  const result = await listGuests(req.params.eventId, req.user, req.validatedQuery);
  res.json(result);
});

function csvCell(value) {
  let text = value == null ? '' : value instanceof Date ? value.toISOString() : String(value);
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

const exportGuestsCsv = asyncHandler(async (req, res) => {
  const { eventName, guests } = await listGuestsForExport(req.params.eventId, req.user);
  const headers = [
    'Name',
    'Email',
    'Virtual ID',
    'Checked In',
    'Checked In At',
    'Checked In By',
    'Scan Time',
  ];
  const lines = [
    headers,
    ...guests.map((guest) => [
      guest.name,
      guest.email,
      guest.virtual_id,
      guest.checked_in ? 'Yes' : 'No',
      guest.checked_in_at,
      guest.volunteer_name,
      guest.scanned_at,
    ]),
  ].map((row) => row.map(csvCell).join(','));
  const filenameBase = eventName
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'event';

  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.attachment(`${filenameBase}-attendees.csv`);
  res.send(`\uFEFF${lines.join('\r\n')}\r\n`);
});

const importGuestCsv = asyncHandler(async (req, res) => {
  const result = await importGuests({
    eventId: req.params.eventId,
    requester: req.user,
    file: req.file,
  });
  res.status(200).json(result);
});

const volunteers = asyncHandler(async (req, res) => {
  const volunteersForEvent = await listAssignedVolunteers(req.params.eventId, req.user);
  res.json({ volunteers: volunteersForEvent });
});

const assign = asyncHandler(async (req, res) => {
  const volunteer = await findManageableUser({
    userId: req.body.volunteerId,
    expectedRole: 'volunteer',
    requester: req.user,
  });
  const result = await assignVolunteer(req.params.eventId, volunteer, req.user);
  res.status(result.assigned ? 201 : 200).json(result);
});

const unassign = asyncHandler(async (req, res) => {
  await findManageableUser({
    userId: req.params.volunteerId,
    expectedRole: 'volunteer',
    requester: req.user,
  });
  await unassignVolunteer(req.params.eventId, req.params.volunteerId, req.user);
  res.status(204).send();
});

const googleSheetsStatus = asyncHandler(async (req, res) => {
  res.json(getSheetsIntegrationStatus());
});

const checkSheet = asyncHandler(async (req, res) => {
  res.json(await checkSheetAccess(req.body.sheetUrlOrId));
});

const sheetData = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await getEventSheetData({ eventId: req.params.eventId, requester: req.user, tab: req.validatedQuery?.tab }));
});

const linkSheet = asyncHandler(async (req, res) => {
  const event = await linkGoogleSheet({
    eventId: req.params.eventId,
    requester: req.user,
    sheetUrlOrId: req.body.sheetUrlOrId,
    importTab: req.body.importTab,
    syncTab: req.body.syncTab,
  });
  res.json({ event });
});

const unlinkSheet = asyncHandler(async (req, res) => {
  const event = await unlinkGoogleSheet({
    eventId: req.params.eventId,
    requester: req.user,
  });
  res.json({ event });
});

const importSheet = asyncHandler(async (req, res) => {
  const result = await importFromGoogleSheet({
    eventId: req.params.eventId,
    requester: req.user,
    sheetUrlOrId: req.body.sheetUrlOrId,
    tabName: req.body.tabName,
  });
  res.json(result);
});

const syncSheet = asyncHandler(async (req, res) => {
  const result = await syncToGoogleSheet({
    eventId: req.params.eventId,
    requester: req.user,
    sheetUrlOrId: req.body.sheetUrlOrId,
    tabName: req.body.tabName,
  });
  res.json(result);
});

module.exports = {
  sheetData,
  checkSheet,
  create,
  list,
  detail,
  update,
  guests,
  exportGuestsCsv,
  importGuestCsv,
  volunteers,
  assign,
  unassign,
  googleSheetsStatus,
  linkSheet,
  unlinkSheet,
  importSheet,
  syncSheet,
};

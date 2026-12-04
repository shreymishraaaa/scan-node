const asyncHandler = require('../utils/asyncHandler');
const { scanPass, getMyLogs, getAssignedEvents } = require('../services/scan.service');
const { appendScanToGoogleSheet } = require('../services/googleSheets.service');

const scan = asyncHandler(async (req, res) => {
  const response = await scanPass({ ...req.body, volunteerId: req.user.id });
  if (!response.authorized) return res.status(403).json({ error: 'You are not assigned to this event' });
  const { scanLogId } = response;
  delete response.scanLogId;
  try {
    response.sheetSync = await appendScanToGoogleSheet(scanLogId);
  } catch (error) {
    console.error('Google Sheets scan-log append failed:', {
      scanLogId,
      eventId: req.body.eventId,
      message: error.message,
    });
    response.sheetSync = {
      status: 'failed',
      message: 'Check-in was recorded, but the Google Sheets scan log could not be updated. Notify an admin.',
    };
  }
  return res.status(200).json(response);
});

const myLogs = asyncHandler(async (req, res) => {
  const result = await getMyLogs(req.user.id, req.validatedQuery);
  res.status(200).json(result);
});

const assignedEvents = asyncHandler(async (req, res) => {
  const events = await getAssignedEvents(req.user.id);
  res.status(200).json({ events });
});

module.exports = { scan, myLogs, assignedEvents };

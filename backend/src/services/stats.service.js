const db = require('../config/db');
const { getManagedEvent, listEvents } = require('./event.service');

async function accessibleEventIds(requester, eventId) {
  if (eventId) {
    const event = await getManagedEvent(eventId, requester);
    return [event.id];
  }
  const events = await listEvents(requester);
  return events.map((event) => event.id);
}

async function getStats(requester, { eventId, interval }) {
  const eventIds = await accessibleEventIds(requester, eventId);
  if (!eventIds.length) {
    return emptyStats(interval);
  }

  const [summaryResult, volunteerResult, timelineResult, failureResult] = await Promise.all([
    db.query(
      `SELECT COUNT(*)::int AS total_guests,
              COUNT(*) FILTER (WHERE checked_in = TRUE)::int AS checked_in
       FROM attendees
       WHERE event_id = ANY($1::uuid[])`,
      [eventIds]
    ),
    db.query(
      `SELECT u.id, u.name, u.email,
              COUNT(sl.id)::int AS scans,
              COUNT(sl.id) FILTER (WHERE sl.result = 'valid')::int AS valid_scans
       FROM scan_logs sl
       JOIN users u ON u.id = sl.volunteer_id
       WHERE sl.event_id = ANY($1::uuid[])
       GROUP BY u.id, u.name, u.email
       ORDER BY scans DESC, u.name ASC`,
      [eventIds]
    ),
    db.query(
      `SELECT date_trunc($2, checked_in_at) AS interval_start, COUNT(*)::int AS check_ins
       FROM attendees
       WHERE event_id = ANY($1::uuid[]) AND checked_in_at IS NOT NULL
       GROUP BY interval_start
       ORDER BY interval_start ASC`,
      [eventIds, interval]
    ),
    db.query(
      `SELECT COUNT(*) FILTER (WHERE result = 'duplicate')::int AS duplicate_scans,
              COUNT(*) FILTER (WHERE result = 'invalid')::int AS invalid_scans,
              COUNT(*) FILTER (WHERE result = 'wrong_event')::int AS wrong_event_scans
       FROM scan_logs
       WHERE event_id = ANY($1::uuid[])`,
      [eventIds]
    ),
  ]);

  const summary = summaryResult.rows[0];
  const totalGuests = summary.total_guests;
  const checkedIn = summary.checked_in;
  return {
    eventIds,
    totalGuests,
    checkedIn,
    checkInRate: totalGuests ? Number(((checkedIn / totalGuests) * 100).toFixed(1)) : 0,
    scansPerVolunteer: volunteerResult.rows.map((row) => ({
      volunteer: { id: row.id, name: row.name, email: row.email },
      scans: row.scans,
      validScans: row.valid_scans,
    })),
    checkInsByInterval: timelineResult.rows.map((row) => ({
      intervalStart: row.interval_start,
      checkIns: row.check_ins,
    })),
    duplicateScans: failureResult.rows[0].duplicate_scans,
    invalidScans: failureResult.rows[0].invalid_scans,
    wrongEventScans: failureResult.rows[0].wrong_event_scans,
  };
}

function emptyStats(interval) {
  return {
    eventIds: [],
    totalGuests: 0,
    checkedIn: 0,
    checkInRate: 0,
    scansPerVolunteer: [],
    checkInsByInterval: [],
    duplicateScans: 0,
    invalidScans: 0,
    wrongEventScans: 0,
    interval,
  };
}

module.exports = { getStats };

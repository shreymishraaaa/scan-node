const db = require('../config/db');
const AppError = require('../utils/AppError');

async function writeLog(client, { eventId, attendeeId = null, volunteerId, result }) {
  const { rows } = await client.query(
    `INSERT INTO scan_logs (event_id, attendee_id, volunteer_id, result)
     VALUES ($1, $2, $3, $4)
     RETURNING id, scanned_at`,
    [eventId, attendeeId, volunteerId, result]
  );
  return rows[0];
}

async function scanPass({ qrToken, eventId, volunteerId }) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const eventResult = await client.query('SELECT id FROM events WHERE id = $1', [eventId]);
    if (!eventResult.rows[0]) throw new AppError(404, 'Event not found');

    const assignment = await client.query(
      'SELECT 1 FROM event_volunteers WHERE event_id = $1 AND user_id = $2',
      [eventId, volunteerId]
    );
    if (!assignment.rows[0]) {
      await writeLog(client, { eventId, volunteerId, result: 'invalid' });
      await client.query('COMMIT');
      return { authorized: false };
    }

    const checkInResult = await client.query(
      `UPDATE attendees
       SET checked_in = TRUE, checked_in_at = now()
       WHERE qr_token = $1 AND event_id = $2 AND checked_in = FALSE
       RETURNING id, name, checked_in_at`,
      [qrToken, eventId]
    );
    const checkedIn = checkInResult.rows[0];
    if (checkedIn) {
      const log = await writeLog(client, {
        eventId,
        attendeeId: checkedIn.id,
        volunteerId,
        result: 'valid',
      });
      await client.query('COMMIT');
      return {
        authorized: true,
        result: 'valid',
        scanLogId: log.id,
        attendee: { id: checkedIn.id, name: checkedIn.name },
        checkedInAt: checkedIn.checked_in_at,
        scannedAt: log.scanned_at,
      };
    }

    const attendeeResult = await client.query(
      `SELECT id, name, event_id, checked_in
       FROM attendees
       WHERE qr_token = $1`,
      [qrToken]
    );
    const attendee = attendeeResult.rows[0];
    let result = 'invalid';
    if (attendee && attendee.event_id !== eventId) result = 'wrong_event';
    else if (attendee?.checked_in) result = 'duplicate';

    const log = await writeLog(client, {
      eventId,
      attendeeId: attendee?.id || null,
      volunteerId,
      result,
    });
    const sameEventAttendee = attendee?.event_id === eventId ? attendee : null;
    await client.query('COMMIT');
    return {
      authorized: true,
      result,
      scanLogId: log.id,
      attendee: sameEventAttendee ? { id: sameEventAttendee.id, name: sameEventAttendee.name } : null,
      scannedAt: log.scanned_at,
    };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function getMyLogs(volunteerId, { page, pageSize }) {
  const offset = (page - 1) * pageSize;
  const [countResult, logsResult] = await Promise.all([
    db.query('SELECT COUNT(*)::int AS total FROM scan_logs WHERE volunteer_id = $1', [volunteerId]),
    db.query(
      `SELECT sl.id, sl.event_id, e.name AS event_name, sl.result, sl.scanned_at,
              a.id AS attendee_id, a.name AS attendee_name, a.virtual_id
       FROM scan_logs sl
       JOIN events e ON e.id = sl.event_id
       LEFT JOIN attendees a ON a.id = sl.attendee_id AND a.event_id = sl.event_id
       WHERE sl.volunteer_id = $1
       ORDER BY sl.scanned_at DESC, sl.id DESC
       LIMIT $2 OFFSET $3`,
      [volunteerId, pageSize, offset]
    ),
  ]);
  return {
    logs: logsResult.rows.map((log) => ({
      id: log.id,
      result: log.result,
      scannedAt: log.scanned_at,
      event: { id: log.event_id, name: log.event_name },
      attendee: log.attendee_id ? {
        id: log.attendee_id,
        name: log.attendee_name,
        virtualId: log.virtual_id,
      } : null,
    })),
    page,
    pageSize,
    total: countResult.rows[0].total,
  };
}

async function getAssignedEvents(volunteerId) {
  const { rows } = await db.query(
    `SELECT e.id, e.name, e.venue, e.starts_at, e.ends_at
     FROM event_volunteers ev
     JOIN events e ON e.id = ev.event_id
     WHERE ev.user_id = $1
     ORDER BY e.starts_at DESC`,
    [volunteerId]
  );
  return rows.map((event) => ({
    id: event.id,
    name: event.name,
    venue: event.venue,
    startsAt: event.starts_at,
    endsAt: event.ends_at,
  }));
}

module.exports = { scanPass, getMyLogs, getAssignedEvents };

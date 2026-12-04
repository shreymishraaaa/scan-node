const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const db = require('../config/db');
const AppError = require('../utils/AppError');
const { issueToken, publicUser } = require('./auth.service');

const OTP_EXPIRY_MINUTES = 10;
const MAX_OTP_ATTEMPTS = 5;
const DUMMY_OTP_HASH = '$2b$12$eYuV8vmQ1T3XxnMTGJZjOuAS02giPNei1Y3A0sOsNnU.vs0M4JDVe';
const GENERIC_OTP_MESSAGE = 'If this email has a pass, a verification code has been sent.';

function makeOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

async function requestOtp(email) {
  const { rows } = await db.query(
    'SELECT EXISTS (SELECT 1 FROM attendees WHERE email = $1) AS has_pass',
    [email]
  );
  const hasPass = rows[0].has_pass;
  const developmentCode = makeOtp();
  if (hasPass) {
    const code = developmentCode;
    const codeHash = await bcrypt.hash(code, 12);
    await db.query(
      `INSERT INTO otp_codes (email, code_hash, expires_at, attempts, used)
       VALUES ($1, $2, now() + ($3 * interval '1 minute'), 0, FALSE)
       ON CONFLICT (email) DO UPDATE SET
         code_hash = EXCLUDED.code_hash,
         expires_at = EXCLUDED.expires_at,
         attempts = 0,
         used = FALSE`,
      [email, codeHash, OTP_EXPIRY_MINUTES]
    );

    // A mail/SMS provider belongs here in production. Never expose this code there.
    if (process.env.NODE_ENV !== 'production') {
      console.info(`Development OTP for ${email}: ${code}`);
    }
  }

  return {
    message: GENERIC_OTP_MESSAGE,
    // The response shape is identical for a known and unknown email. This is local-only:
    // production must deliver the code through a configured email or SMS provider.
    developmentCode: hasPass && process.env.NODE_ENV !== 'production'
      ? developmentCode
      : undefined,
  };
}

async function requestSignupOtp({ name, email, password }) {
  const code = makeOtp();
  const [codeHash, passwordHash] = await Promise.all([
    bcrypt.hash(code, 12),
    bcrypt.hash(password, 12),
  ]);
  await db.query(
    `INSERT INTO attendee_signup_codes (email, name, password_hash, code_hash, expires_at, attempts)
     VALUES ($1, $2, $3, $4, now() + ($5 * interval '1 minute'), 0)
     ON CONFLICT (email) DO UPDATE SET
       name = EXCLUDED.name,
       password_hash = EXCLUDED.password_hash,
       code_hash = EXCLUDED.code_hash,
       expires_at = EXCLUDED.expires_at,
       attempts = 0,
       created_at = now()`,
    [email, name, passwordHash, codeHash, OTP_EXPIRY_MINUTES]
  );

  if (process.env.NODE_ENV !== 'production') {
    console.info(`Development attendee signup OTP for ${email}: ${code}`);
  }
  return {
    message: 'If this email can be registered, a verification code has been sent.',
    developmentCode: process.env.NODE_ENV !== 'production'
      ? code
      : undefined,
  };
}

async function verifySignupOtp(email, code) {
  const client = await db.connect();
  let committed = false;
  try {
    await client.query('BEGIN');
    const signupResult = await client.query(
      `SELECT name, password_hash, code_hash, expires_at, attempts
       FROM attendee_signup_codes
       WHERE email = $1
       FOR UPDATE`,
      [email]
    );
    const signup = signupResult.rows[0];
    const codeMatches = await bcrypt.compare(code, signup?.code_hash || DUMMY_OTP_HASH);
    const unusable = !signup || signup.attempts >= MAX_OTP_ATTEMPTS ||
      new Date(signup.expires_at) <= new Date();

    if (unusable || !codeMatches) {
      if (signup && signup.attempts < MAX_OTP_ATTEMPTS) {
        await client.query(
          'UPDATE attendee_signup_codes SET attempts = attempts + 1 WHERE email = $1',
          [email]
        );
      }
      await client.query('COMMIT');
      committed = true;
      throw new AppError(401, 'Invalid or expired verification code');
    }

    const existingResult = await client.query(
      `SELECT id, name, email, password_hash, role, is_active, created_by, created_at
       FROM users
       WHERE email = $1
       FOR UPDATE`,
      [email]
    );
    const existingUser = existingResult.rows[0];
    if (existingUser && (
      existingUser.role !== 'attendee' ||
      !existingUser.is_active ||
      existingUser.password_hash
    )) {
      await client.query('DELETE FROM attendee_signup_codes WHERE email = $1', [email]);
      await client.query('COMMIT');
      committed = true;
      throw new AppError(409, 'An account with this email already exists. Sign in instead.');
    }

    let user;
    if (existingUser) {
      const { rows } = await client.query(
        `UPDATE users
         SET password_hash = $2
         WHERE id = $1
         RETURNING id, name, email, role, is_active, created_by, created_at`,
        [existingUser.id, signup.password_hash]
      );
      user = rows[0];
    } else {
      const { rows } = await client.query(
        `INSERT INTO users (name, email, password_hash, role)
         VALUES ($1, $2, $3, 'attendee')
         RETURNING id, name, email, role, is_active, created_by, created_at`,
        [signup.name, email, signup.password_hash]
      );
      user = rows[0];
    }

    await client.query(
      'UPDATE attendees SET user_id = $1 WHERE email = $2 AND user_id IS NULL',
      [user.id, email]
    );
    await client.query('DELETE FROM attendee_signup_codes WHERE email = $1', [email]);
    await client.query('COMMIT');
    committed = true;
    return { user: publicUser(user), token: issueToken(user) };
  } catch (error) {
    if (!committed) await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function verifyOtp(email, code) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const otpResult = await client.query(
      `SELECT email, code_hash, expires_at, attempts, used
       FROM otp_codes
       WHERE email = $1
       FOR UPDATE`,
      [email]
    );
    const otp = otpResult.rows[0];
    const codeMatches = await bcrypt.compare(code, otp?.code_hash || DUMMY_OTP_HASH);
    const unusable = !otp || otp.used || otp.attempts >= MAX_OTP_ATTEMPTS ||
      new Date(otp?.expires_at || 0) <= new Date();

    if (unusable || !codeMatches) {
      if (otp && !otp.used && otp.attempts < MAX_OTP_ATTEMPTS) {
        await client.query('UPDATE otp_codes SET attempts = attempts + 1 WHERE email = $1', [email]);
      }
      await client.query('COMMIT');
      throw new AppError(401, 'Invalid or expired verification code');
    }

    const attendeeResult = await client.query(
      `SELECT id, name
       FROM attendees
       WHERE email = $1
       ORDER BY id
       LIMIT 1`,
      [email]
    );
    const attendee = attendeeResult.rows[0];
    if (!attendee) {
      await client.query('COMMIT');
      throw new AppError(401, 'Invalid or expired verification code');
    }

    const existingUserResult = await client.query(
      `SELECT id, name, email, role, is_active, created_by, created_at
       FROM users
       WHERE email = $1
       FOR UPDATE`,
      [email]
    );
    let user = existingUserResult.rows[0];
    if (user && (user.role !== 'attendee' || !user.is_active)) {
      await client.query('COMMIT');
      throw new AppError(401, 'Invalid or expired verification code');
    }

    if (!user) {
      const newUserResult = await client.query(
        `INSERT INTO users (name, email, role)
         VALUES ($1, $2, 'attendee')
         RETURNING id, name, email, role, is_active, created_by, created_at`,
        [attendee.name, email]
      );
      user = newUserResult.rows[0];
    }

    await client.query('UPDATE attendees SET user_id = $1 WHERE email = $2 AND user_id IS NULL', [user.id, email]);
    await client.query('UPDATE otp_codes SET used = TRUE WHERE email = $1', [email]);
    await client.query('COMMIT');
    return { user: publicUser(user), token: issueToken(user) };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function getMyPasses(userId) {
  const { rows } = await db.query(
    `SELECT a.id, a.name, a.email, a.virtual_id, a.qr_token, a.checked_in, a.checked_in_at,
            e.id AS event_id, e.name AS event_name, e.venue, e.starts_at, e.ends_at
     FROM attendees a
     JOIN events e ON e.id = a.event_id
     WHERE a.user_id = $1
     ORDER BY e.starts_at ASC`,
    [userId]
  );
  return rows.map((pass) => ({
    id: pass.id,
    name: pass.name,
    email: pass.email,
    virtualId: pass.virtual_id,
    qrToken: pass.qr_token,
    checkedIn: pass.checked_in,
    checkedInAt: pass.checked_in_at,
    event: {
      id: pass.event_id,
      name: pass.event_name,
      venue: pass.venue,
      startsAt: pass.starts_at,
      endsAt: pass.ends_at,
    },
  }));
}

module.exports = {
  requestOtp,
  requestSignupOtp,
  verifySignupOtp,
  verifyOtp,
  getMyPasses,
  GENERIC_OTP_MESSAGE,
};

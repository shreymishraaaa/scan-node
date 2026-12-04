const express = require('express');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const validate = require('../middleware/validate');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const controller = require('../controllers/attendeeAuth.controller');

const router = express.Router();
const requestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.OTP_RATE_LIMIT_MAX || 5),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many code requests. Please try again later.' },
});
const emailSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
}).strict();
const verifySchema = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
  code: z.string().regex(/^\d{6}$/, 'Code must contain 6 digits'),
}).strict();
const attendeeSignupSchema = z.object({
  name: z.string().trim().min(1).max(150),
  email: z.string().trim().toLowerCase().email().max(255),
  password: z.string().min(12).max(200),
}).strict();
const attendeeLoginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
  password: z.string().min(1).max(200),
}).strict();
const signupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many signup attempts. Please try again later.' },
});
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.LOGIN_RATE_LIMIT_MAX || 10),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please try again later.' },
});

router.post('/request-otp', requestLimiter, validate.body(emailSchema), controller.request);
router.post('/verify-otp', validate.body(verifySchema), controller.verify);
router.post('/signup', signupLimiter, validate.body(attendeeSignupSchema), controller.signupRequest);
router.post('/signup/verify', validate.body(verifySchema), controller.signupVerify);
router.post('/login', loginLimiter, validate.body(attendeeLoginSchema), controller.passwordLogin);
router.get('/me/pass', auth, requireRole('attendee'), controller.myPass);

module.exports = router;

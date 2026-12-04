const express = require('express');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const { login, signup, logout, me } = require('../controllers/auth.controller');

const router = express.Router();
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.LOGIN_RATE_LIMIT_MAX || 10),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please try again later.' },
});
const signupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many signup attempts. Please try again later.' },
});

const staffLoginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
  password: z.string().min(1).max(200),
  role: z.enum(['super_admin', 'admin', 'volunteer']).optional(),
}).strict();
const staffSignupSchema = z.object({
  name: z.string().trim().min(1).max(150),
  email: z.string().trim().toLowerCase().email().max(255),
  password: z.string().min(12).max(200),
  role: z.literal('volunteer'),
}).strict();

router.post('/login', loginLimiter, validate.body(staffLoginSchema), login);
router.post('/signup', signupLimiter, validate.body(staffSignupSchema), signup);
router.post('/logout', logout);
router.get('/me', auth, me);

module.exports = router;

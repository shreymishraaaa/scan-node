const { verifyStaffCredentials, issueToken, publicUser } = require('../services/auth.service');
const { createPublicVolunteer } = require('../services/userManagement.service');
const asyncHandler = require('../utils/asyncHandler');
const { cookieOptions, tokenCookieOptions } = require('../utils/cookies');

const signup = asyncHandler(async (req, res) => {
  const user = await createPublicVolunteer(req.body);
  const token = issueToken(user);
  res.cookie('token', token, tokenCookieOptions());
  return res.status(201).json({
    user: publicUser({ ...user, created_at: user.createdAt }),
  });
});

const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await verifyStaffCredentials(email, password, req.body.role);

  // Deliberately identical for unknown emails, inactive accounts, and bad passwords.
  if (!user) return res.status(401).json({ error: 'Invalid email or password' });

  const token = issueToken(user);
  res.cookie('token', token, tokenCookieOptions());
  return res.status(200).json({ user: publicUser(user) });
});

function logout(req, res) {
  res.clearCookie('token', cookieOptions());
  return res.status(204).send();
}

function me(req, res) {
  return res.status(200).json({ user: publicUser(req.user) });
}

module.exports = { signup, login, logout, me };

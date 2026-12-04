const asyncHandler = require('../utils/asyncHandler');
const { tokenCookieOptions } = require('../utils/cookies');
const {
  verifyAttendeeCredentials,
  issueToken,
  publicUser,
} = require('../services/auth.service');
const {
  requestOtp,
  requestSignupOtp,
  verifySignupOtp,
  verifyOtp,
  getMyPasses,
} = require('../services/attendeeAuth.service');

const signupRequest = asyncHandler(async (req, res) => {
  const result = await requestSignupOtp(req.body);
  const response = { message: result.message };
  if (result.developmentCode) response.developmentCode = result.developmentCode;
  res.status(200).json(response);
});

const signupVerify = asyncHandler(async (req, res) => {
  const result = await verifySignupOtp(req.body.email, req.body.code);
  res.cookie('token', result.token, tokenCookieOptions());
  res.status(201).json({ user: result.user });
});

const passwordLogin = asyncHandler(async (req, res) => {
  const user = await verifyAttendeeCredentials(req.body.email, req.body.password);
  if (!user) return res.status(401).json({ error: 'Invalid email or password' });
  res.cookie('token', issueToken(user), tokenCookieOptions());
  return res.status(200).json({ user: publicUser(user) });
});

const request = asyncHandler(async (req, res) => {
  const result = await requestOtp(req.body.email);
  const response = { message: result.message };
  if (result.developmentCode) response.developmentCode = result.developmentCode;
  res.status(200).json(response);
});

const verify = asyncHandler(async (req, res) => {
  const result = await verifyOtp(req.body.email, req.body.code);
  res.cookie('token', result.token, tokenCookieOptions());
  res.status(200).json({ user: result.user });
});

const myPass = asyncHandler(async (req, res) => {
  const passes = await getMyPasses(req.user.id);
  res.status(200).json({ passes });
});

module.exports = { request, verify, signupRequest, signupVerify, passwordLogin, myPass };

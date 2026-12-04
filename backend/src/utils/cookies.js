function cookieOptions() {
  const sameSite = process.env.COOKIE_SAME_SITE || 'lax';
  const secure = process.env.NODE_ENV === 'production' ||
    process.env.COOKIE_SECURE === 'true' || sameSite === 'none';

  return {
    httpOnly: true,
    secure,
    sameSite,
    path: '/',
  };
}

function tokenCookieOptions() {
  return {
    ...cookieOptions(),
    maxAge: Number(process.env.JWT_COOKIE_MAX_AGE_MS || 28800000),
  };
}

module.exports = { cookieOptions, tokenCookieOptions };

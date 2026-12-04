const asyncHandler = require('../utils/asyncHandler');
const { getStats } = require('../services/stats.service');

const summary = asyncHandler(async (req, res) => {
  const stats = await getStats(req.user, req.validatedQuery);
  res.status(200).json({ stats });
});

module.exports = { summary };

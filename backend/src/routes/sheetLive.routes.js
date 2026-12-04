const express = require('express');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const asyncHandler = require('../utils/asyncHandler');
const { fetchLiveSheetRows } = require('../services/n8nSheet.service');

const router = express.Router();

// Live Google Sheet rows proxied from the n8n workflow (super admin only).
router.get('/', auth, requireRole('super_admin'), asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.status(200).json(await fetchLiveSheetRows());
}));

module.exports = router;

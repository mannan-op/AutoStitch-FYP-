const Store = require('../models/Store');
const { DEFAULT_STORES } = require('../data/defaultStores');

// @desc    Get all active stores (auto-seeds defaults on first run if empty)
// @route   GET /api/stores
// @access  Public
const getStores = async (req, res) => {
  try {
    let stores = await Store.find({ isActive: true }).lean();
    
    if (stores.length === 0) {
      await Store.insertMany(DEFAULT_STORES);
      stores = await Store.find({ isActive: true }).lean();
    }

    res.json({ success: true, count: stores.length, stores });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

module.exports = { getStores };

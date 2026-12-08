const express = require('express');
const router = express.Router();
const { getChatbotResponse, getChatSession } = require('../controllers/chatbotController');
const { chatbotLimiter } = require('../middleware/rateLimiter');
const { optionalAuth } = require('../middleware/authMiddleware');

router.get('/session/:sessionId', optionalAuth, getChatSession);
router.post('/', optionalAuth, chatbotLimiter, getChatbotResponse);

module.exports = router;

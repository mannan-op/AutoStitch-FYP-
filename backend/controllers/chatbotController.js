const { handleChat, readSessionForClient } = require('../rag/chat');

// @desc    Get chatbot response grounded in retrieved Auto Stitch knowledge
// @route   POST /api/chatbot
// @access  Public
const getChatbotResponse = async (req, res) => {
  try {
    const result = await handleChat({
      message: req.body?.message,
      sessionId: req.body?.sessionId,
      userId: req.user?._id || null,
    });
    return res.status(result.status).json(result.body);
  } catch (error) {
    console.error('Chatbot Controller Error:', error);
    return res.status(500).json({
      success: false,
      message: 'I am temporarily unable to stitch together an answer. Please try again shortly.',
    });
  }
};

// @desc    Restore the last chatbot turns for a session
// @route   GET /api/chatbot/session/:sessionId
// @access  Public
const getChatSession = async (req, res) => {
  try {
    const result = await readSessionForClient({
      sessionId: req.params.sessionId,
      userId: req.user?._id || null,
    });
    return res.status(result.status).json(result.body);
  } catch (error) {
    console.error('Chatbot session error:', error);
    return res.status(500).json({ success: false, message: 'Could not load this chat.' });
  }
};

module.exports = { getChatbotResponse, getChatSession };

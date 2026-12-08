/**
 * Rate Limiting Middleware
 * Protects against brute-force and DDoS attacks
 */

// Simple in-memory rate limiter (no extra dependencies needed)
const rateLimit = (windowMs, maxRequests, message, keyFn = (req) => req.ip || 'unknown') => {
  const hits = new Map();

  // Cleanup stale entries every minute
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, data] of hits) {
      if (now - data.startTime > windowMs) {
        hits.delete(key);
      }
    }
  }, 60 * 1000);
  if (timer.unref) timer.unref();

  return (req, res, next) => {
    const key = keyFn(req) || 'unknown';
    const now = Date.now();
    const record = hits.get(key);

    if (!record || now - record.startTime > windowMs) {
      hits.set(key, { count: 1, startTime: now });
      return next();
    }

    record.count++;

    if (record.count > maxRequests) {
      return res.status(429).json({
        success: false,
        message: message || 'Too many requests, please try again later.',
      });
    }

    next();
  };
};

// Global limiter: 2000 requests per 15 minutes per IP (Increased for development)
const globalLimiter = rateLimit(15 * 60 * 1000, 2000, 'Too many requests from this IP, please try again after 15 minutes.');

// Auth limiter: 100 requests per 15 minutes per IP (Increased for development)
const authLimiter = rateLimit(15 * 60 * 1000, 100, 'Too many authentication attempts, please try again after 15 minutes.');

// Chatbot limiter: 30 questions per hour, per signed-in user when a JWT is present, otherwise per IP.
const chatbotLimiter = rateLimit(
  60 * 60 * 1000,
  30,
  'Too many chatbot requests. You can ask up to 30 questions per hour.',
  (req) => (req.user && req.user._id ? `user:${req.user._id}` : `ip:${req.ip || 'unknown'}`)
);

// Track order limiter: 5 requests per 15 minutes
const trackOrderLimiter = rateLimit(15 * 60 * 1000, 5, 'Too many order tracking attempts, please try again after 15 minutes.');

// VTO limiter: 30 requests per 15 minutes
const vtoLimiter = rateLimit(15 * 60 * 1000, 30, 'Too many Virtual Try-On requests, please try again after 15 minutes.');

// OTP & Password reset limiter: 15 requests per 15 minutes per IP
const otpLimiter = rateLimit(15 * 60 * 1000, 15, 'Too many password reset requests from this IP, please try again after 15 minutes.');

module.exports = {
  createRateLimit: rateLimit,
  globalLimiter,
  authLimiter,
  chatbotLimiter,
  trackOrderLimiter,
  vtoLimiter,
  otpLimiter,
};


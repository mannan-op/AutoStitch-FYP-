const express = require('express');
const dotenv = require('dotenv');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const connectDB = require('./config/db');
const { globalLimiter, authLimiter } = require('./middleware/rateLimiter');
const { scheduleAutoIngest } = require('./rag/ingest');

const path = require('path');
dotenv.config();
connectDB();

const app = express();

// Security Middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));
// Dynamic CORS configuration (Supports Localhost, Vercel Production & Previews)
const allowedOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'https://autostitch-eight.vercel.app',
  process.env.CLIENT_URL,
].filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin) || origin.endsWith('.vercel.app') || origin.includes('onrender.com') || origin.includes('localhost') || origin.includes('127.0.0.1')) {
      callback(null, true);
    } else if (process.env.NODE_ENV !== 'production') {
      callback(null, true);
    } else {
      callback(new Error('Blocked by CORS policy: Origin not allowed'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-vto-session', 'X-Requested-With', 'Accept'],
}));

// Static Folders
app.use('/uploads', express.static(path.join(__dirname, '/uploads')));
app.use('/Photos', express.static(path.join(__dirname, '../frontend/public/Photos')));

// Rate Limiting
app.use(globalLimiter);
app.use('/api/auth', authLimiter);

// Body Parsing
app.use(express.json({
  limit: '10mb',
  verify: (req, res, buf) => {
    req.rawBody = buf;
  }
}));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());

// Logging
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

// Health check
app.get('/api/health', (req, res) => {
  res.json({ success: true, message: '🧵 Auto Stitch API is running', timestamp: new Date().toISOString() });
});

// NOTE: Admin setup removed — use `node create_admin.js` CLI script instead

// Routes
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/products', require('./routes/productRoutes'));
app.use('/api/boutiques', require('./routes/boutiqueRoutes'));
app.use('/api/bids', require('./routes/bidRoutes'));
app.use('/api/dashboard', require('./routes/dashboardRoutes'));
app.use('/api/orders', require('./routes/orderRoutes'));
app.use('/api/admin', require('./routes/adminRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/upload', require('./routes/uploadRoutes'));
app.use('/api/messages', require('./routes/messageRoutes'));
app.use('/api/chatbot', require('./routes/chatbotRoutes'));
app.use('/api/support', require('./routes/supportRoutes'));
app.use('/api/stores', require('./routes/storeRoutes'));
app.use('/api', require('./routes/subscriptionRoutes'));
app.use('/api/try-on', require('./routes/tryOnRoutes'));
app.use('/api/vto', require('./routes/tryOnRoutes'));
app.use('/api/virtual-try-on', require('./routes/tryOnRoutes'));
app.use('/api/recommendations', require('./routes/recommendationRoutes'));
app.use('/api/coupons', require('./routes/couponRoutes'));



// 404 handler
app.use((req, res) => {
  res.status(404).json({ success: false, message: `Route ${req.originalUrl} not found` });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error(err.stack || err);
  const status = err.status || 500;
  const isDev = process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test';
  res.status(status).json({
    success: false,
    message: isDev ? (err.message || 'Internal Server Error') : (status === 500 ? 'Internal Server Error' : err.message),
    ...(isDev && { stack: err.stack }),
  });
});

const http = require('http');
const { initSocket } = require('./socket');

const PORT = process.env.PORT || 5000;
const server = http.createServer(app);

const { initInstallmentScheduler } = require('./utils/installmentCron');
const { initTryOnCleanupScheduler } = require('./utils/tryOnCleanupCron');

// Initialize Socket.io
initSocket(server);

scheduleAutoIngest();

// Initialize Background Schedulers
if (process.env.NODE_ENV !== 'test') {
  initInstallmentScheduler();
  initTryOnCleanupScheduler();
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Auto Stitch Server running on http://0.0.0.0:${PORT}`);
    console.log(`🌐 Environment: ${process.env.NODE_ENV}`);
  });
}

module.exports = { app, server };


require('dotenv').config();
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const connectDB = require('./config/database');
const { connectRedis } = require('./config/redis');
const tracker = require('./middleware/tracker');
const prefetchTrigger = require('./middleware/prefetchTrigger');
const dataRoutes = require('./routes/data');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(morgan('dev'));

// Initialize connections
const initializeApp = async () => {
  try {
    await connectDB();
    await connectRedis();
    console.log('✅ All connections established');
  } catch (error) {
    console.error('❌ Failed to initialize app:', error);
    process.exit(1);
  }
};

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

// Apply tracking and prefetch middleware to API routes
app.use('/api/materials', tracker, prefetchTrigger, dataRoutes);

// Stats endpoint
app.get('/api/stats', async (req, res) => {
  const AccessLog = require('./models/AccessLog');
  
  try {
    const totalRequests = await AccessLog.countDocuments();
    const cacheHits = await AccessLog.countDocuments({ cacheHit: true });
    const cacheMisses = totalRequests - cacheHits;
    const hitRate = totalRequests > 0 ? (cacheHits / totalRequests * 100).toFixed(2) : 0;

    const avgResponseTime = await AccessLog.aggregate([
      {
        $group: {
          _id: null,
          avgTime: { $avg: '$responseTime' },
        },
      },
    ]);

    res.json({
      success: true,
      stats: {
        totalRequests,
        cacheHits,
        cacheMisses,
        hitRate: `${hitRate}%`,
        avgResponseTime: avgResponseTime.length > 0 
          ? `${avgResponseTime[0].avgTime.toFixed(2)}ms` 
          : 'N/A',
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({
    success: false,
    error: 'Something went wrong!',
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: 'Route not found',
  });
});

// Start server when executed directly
if (require.main === module) {
  initializeApp().then(() => {
    app.listen(PORT, () => {
      console.log(`🚀 Opti-Cache API running on port ${PORT}`);
      console.log(`📊 Stats available at http://localhost:${PORT}/api/stats`);
    });
  });
}

module.exports = app;

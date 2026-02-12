const AccessLog = require('../models/AccessLog');

/**
 * Middleware to track user access patterns
 * Logs every request with timestamp, user, endpoint, and resource accessed
 */
const tracker = async (req, res, next) => {
  const startTime = Date.now();

  // Extract user and session info from headers or session
  const userId = req.headers['x-user-id'] || 'anonymous';
  const sessionId = req.headers['x-session-id'] || req.sessionID || 'default-session';

  // Store original send function
  const originalSend = res.send;

  // Override send to capture response
  res.send = function (data) {
    const responseTime = Date.now() - startTime;

    // Log the access asynchronously (don't block response)
    setImmediate(async () => {
      try {
        const logEntry = {
          userId,
          sessionId,
          endpointId: `${req.method}:${req.path}`,
          resourceId: req.params.id || 'collection',
          resourceType: req.baseUrl.split('/').pop() || 'unknown',
          timestamp: new Date(),
          cacheHit: req.cacheHit || false,
          responseTime,
        };

        await AccessLog.create(logEntry);
      } catch (error) {
        console.error('Error logging access:', error);
      }
    });

    // Call original send
    originalSend.call(this, data);
  };

  next();
};

module.exports = tracker;

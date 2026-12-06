const AccessLog = require('../models/AccessLog');

/**
 * Extract resource identifier cleanly from Express route params or path
 */
function extractResourceId(req) {
  if (req.params && req.params.id) {
    return req.params.id;
  }
  const segments = (req.path || '').split('/').filter(Boolean);
  if (segments.length === 0) return 'collection';
  if (segments[0] === 'category') {
    return `category:${segments[1] || 'all'}`;
  }
  return segments[0];
}

/**
 * Middleware to track user access patterns
 * Logs every request with timestamp, user, endpoint, and resource accessed
 */
const tracker = async (req, res, next) => {
  const startTime = Date.now();

  const userId = req.headers['x-user-id'] || 'anonymous';
  const sessionId = req.headers['x-session-id'] || req.sessionID || 'default-session';

  const originalSend = res.send;

  res.send = function (data) {
    const responseTime = Date.now() - startTime;
    const resourceId = extractResourceId(req);

    // Log access asynchronously without blocking the HTTP response
    setImmediate(async () => {
      try {
        await AccessLog.create({
          userId,
          sessionId,
          endpointId: `${req.method}:${req.path}`,
          resourceId,
          resourceType: req.baseUrl.split('/').pop() || 'unknown',
          timestamp: new Date(),
          cacheHit: req.cacheHit || false,
          responseTime,
        });
      } catch (error) {
        console.error('Error logging access:', error.message);
      }
    });

    originalSend.call(this, data);
  };

  next();
};

module.exports = tracker;

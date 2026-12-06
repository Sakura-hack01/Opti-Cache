const axios = require('axios');
const mongoose = require('mongoose');
const { getRedisClient } = require('../config/redis');
const Material = require('../models/Material');

/**
 * Extract single material ID from request params or path when inspecting GET /api/materials/:id
 */
function extractTargetMaterialId(req) {
  if (req.params && req.params.id) return req.params.id;
  const segments = (req.path || '').split('/').filter(Boolean);
  if (segments.length === 1 && segments[0] !== 'category') {
    return segments[0];
  }
  return undefined;
}

/**
 * Middleware to trigger predictive prefetching
 * Calls the ML engine asynchronously and warms Redis above confidence threshold
 */
const prefetchTrigger = async (req, res, next) => {
  if (req.method !== 'GET') {
    return next();
  }

  const userId = req.headers['x-user-id'] || 'anonymous';
  const sessionId = req.headers['x-session-id'] || 'default-session';
  const currentResource = extractTargetMaterialId(req);
  const resourceType = req.baseUrl.split('/').pop() || 'materials';

  // Don't block the request - prefetch asynchronously
  setImmediate(async () => {
    try {
      const mlEngineUrl = process.env.ML_ENGINE_URL || 'http://localhost:8000';
      const minProb = parseFloat(process.env.PREFETCH_THRESHOLD || '0.6');
      const cacheTtl = parseInt(process.env.CACHE_TTL || '3600', 10);

      const response = await axios.post(
        `${mlEngineUrl}/predict`,
        {
          user_id: userId,
          session_id: sessionId,
          current_resource: currentResource,
          resource_type: resourceType,
        },
        { timeout: 2000 }
      );

      const predictions = response.data.predictions || [];
      if (predictions.length === 0) return;

      const redisClient = getRedisClient();

      for (const prediction of predictions) {
        if (typeof prediction.probability === 'number' && prediction.probability < minProb) {
          continue;
        }
        if (!mongoose.Types.ObjectId.isValid(prediction.resource_id)) {
          continue;
        }

        const cacheKey = `material:${prediction.resource_id}`;
        const cached = await redisClient.get(cacheKey);

        if (!cached) {
          const material = await Material.findById(prediction.resource_id).lean();
          if (material) {
            await redisClient.setEx(cacheKey, cacheTtl, JSON.stringify(material));
            console.log(`🔮 Prefetched: ${cacheKey} (probability: ${prediction.probability.toFixed(2)})`);
          }
        }
      }
    } catch (error) {
      if (error.code !== 'ECONNREFUSED') {
        console.error('Prefetch error:', error.message);
      }
    }
  });

  next();
};

module.exports = prefetchTrigger;

const axios = require('axios');
const { getRedisClient } = require('../config/redis');
const Material = require('../models/Material');

/**
 * Middleware to trigger predictive prefetching
 * Calls the ML engine to get predictions and warms the cache
 */
const prefetchTrigger = async (req, res, next) => {
  const userId = req.headers['x-user-id'] || 'anonymous';
  const sessionId = req.headers['x-session-id'] || 'default-session';

  // Don't block the request - prefetch asynchronously
  setImmediate(async () => {
    try {
      const mlEngineUrl = process.env.ML_ENGINE_URL;
      
      // Call ML engine for predictions
      const response = await axios.post(
        `${mlEngineUrl}/predict`,
        {
          user_id: userId,
          session_id: sessionId,
          current_resource: req.params.id,
          resource_type: req.baseUrl.split('/').pop() || 'materials',
        },
        {
          timeout: 2000, // 2 second timeout to avoid blocking
        }
      );

      const predictions = response.data.predictions || [];

      // Prefetch predicted resources into Redis
      if (predictions.length > 0) {
        const redisClient = getRedisClient();
        
        for (const prediction of predictions) {
          const cacheKey = `material:${prediction.resource_id}`;
          
          // Check if already in cache
          const cached = await redisClient.get(cacheKey);
          
          if (!cached) {
            // Fetch from database and cache
            const material = await Material.findById(prediction.resource_id).lean();
            
            if (material) {
              await redisClient.setEx(
                cacheKey,
                parseInt(process.env.CACHE_TTL) || 3600,
                JSON.stringify(material)
              );
              console.log(`🔮 Prefetched: ${cacheKey} (probability: ${prediction.probability.toFixed(2)})`);
            }
          }
        }
      }
    } catch (error) {
      // Don't log every error - ML engine might not be ready yet
      if (error.code !== 'ECONNREFUSED') {
        console.error('Prefetch error:', error.message);
      }
    }
  });

  next();
};

module.exports = prefetchTrigger;

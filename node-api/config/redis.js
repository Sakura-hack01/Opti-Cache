const redis = require('redis');

let redisClient;

const connectRedis = async () => {
  const host = process.env.REDIS_HOST || 'localhost';
  const port = parseInt(process.env.REDIS_PORT || '6379', 10);

  try {
    redisClient = redis.createClient({
      socket: {
        host,
        port,
      },
    });

    redisClient.on('error', (err) => console.error('❌ Redis Client Error:', err));
    redisClient.on('connect', () => console.log(`✅ Redis Connected (${host}:${port})`));

    await redisClient.connect();
    return redisClient;
  } catch (error) {
    console.error(`❌ Redis Connection Error: ${error.message}`);
    process.exit(1);
  }
};

const getRedisClient = () => {
  if (!redisClient) {
    throw new Error('Redis client not initialized. Call connectRedis() first.');
  }
  return redisClient;
};

module.exports = { connectRedis, getRedisClient };

const express = require('express');
const router = express.Router();
const Material = require('../models/Material');
const { getRedisClient } = require('../config/redis');

/**
 * GET /api/materials
 * Get all materials with caching
 */
router.get('/', async (req, res) => {
  try {
    const cacheKey = 'materials:all';
    const redisClient = getRedisClient();

    // Try cache first
    const cached = await redisClient.get(cacheKey);

    if (cached) {
      req.cacheHit = true;
      return res.json({
        success: true,
        source: 'cache',
        data: JSON.parse(cached),
      });
    }

    // Cache miss - fetch from database
    const materials = await Material.find().lean();

    // Store in cache
    await redisClient.setEx(
      cacheKey,
      parseInt(process.env.CACHE_TTL) || 3600,
      JSON.stringify(materials)
    );

    req.cacheHit = false;
    res.json({
      success: true,
      source: 'database',
      data: materials,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * GET /api/materials/:id
 * Get single material by ID with intelligent caching
 */
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const cacheKey = `material:${id}`;
    const redisClient = getRedisClient();

    // Try cache first
    const cached = await redisClient.get(cacheKey);

    if (cached) {
      req.cacheHit = true;
      return res.json({
        success: true,
        source: 'cache',
        data: JSON.parse(cached),
      });
    }

    // Cache miss - fetch from database
    const material = await Material.findById(id).lean();

    if (!material) {
      return res.status(404).json({
        success: false,
        error: 'Material not found',
      });
    }

    // Store in cache
    await redisClient.setEx(
      cacheKey,
      parseInt(process.env.CACHE_TTL) || 3600,
      JSON.stringify(material)
    );

    req.cacheHit = false;
    res.json({
      success: true,
      source: 'database',
      data: material,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * POST /api/materials
 * Create new material
 */
router.post('/', async (req, res) => {
  try {
    const material = await Material.create(req.body);

    // Invalidate the "all materials" cache
    const redisClient = getRedisClient();
    await redisClient.del('materials:all');

    res.status(201).json({
      success: true,
      data: material,
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error.message,
    });
  }
});

/**
 * GET /api/materials/category/:category
 * Get materials by category
 */
router.get('/category/:category', async (req, res) => {
  try {
    const { category } = req.params;
    const cacheKey = `materials:category:${category}`;
    const redisClient = getRedisClient();

    // Try cache first
    const cached = await redisClient.get(cacheKey);

    if (cached) {
      req.cacheHit = true;
      return res.json({
        success: true,
        source: 'cache',
        data: JSON.parse(cached),
      });
    }

    // Cache miss - fetch from database
    const materials = await Material.find({ category }).lean();

    // Store in cache
    await redisClient.setEx(
      cacheKey,
      parseInt(process.env.CACHE_TTL) || 3600,
      JSON.stringify(materials)
    );

    req.cacheHit = false;
    res.json({
      success: true,
      source: 'database',
      data: materials,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

module.exports = router;

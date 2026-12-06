const express = require('express');
const mongoose = require('mongoose');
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
    const cacheTtl = parseInt(process.env.CACHE_TTL || '3600', 10);

    const cached = await redisClient.get(cacheKey);
    if (cached) {
      req.cacheHit = true;
      return res.json({
        success: true,
        source: 'cache',
        data: JSON.parse(cached),
      });
    }

    const materials = await Material.find().lean();
    await redisClient.setEx(cacheKey, cacheTtl, JSON.stringify(materials));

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
 * GET /api/materials/category/:category
 * Get materials by category
 */
router.get('/category/:category', async (req, res) => {
  try {
    const { category } = req.params;
    const cacheKey = `materials:category:${category}`;
    const redisClient = getRedisClient();
    const cacheTtl = parseInt(process.env.CACHE_TTL || '3600', 10);

    const cached = await redisClient.get(cacheKey);
    if (cached) {
      req.cacheHit = true;
      return res.json({
        success: true,
        source: 'cache',
        data: JSON.parse(cached),
      });
    }

    const materials = await Material.find({ category }).lean();
    await redisClient.setEx(cacheKey, cacheTtl, JSON.stringify(materials));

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
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid material ID format',
      });
    }

    const cacheKey = `material:${id}`;
    const redisClient = getRedisClient();
    const cacheTtl = parseInt(process.env.CACHE_TTL || '3600', 10);

    const cached = await redisClient.get(cacheKey);
    if (cached) {
      req.cacheHit = true;
      return res.json({
        success: true,
        source: 'cache',
        data: JSON.parse(cached),
      });
    }

    const material = await Material.findById(id).lean();
    if (!material) {
      return res.status(404).json({
        success: false,
        error: 'Material not found',
      });
    }

    await redisClient.setEx(cacheKey, cacheTtl, JSON.stringify(material));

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
 * Create new material and invalidate list/category caches
 */
router.post('/', async (req, res) => {
  try {
    const material = await Material.create(req.body);

    const redisClient = getRedisClient();
    await redisClient.del('materials:all');
    if (material.category) {
      await redisClient.del(`materials:category:${material.category}`);
    }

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

module.exports = router;

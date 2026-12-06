const mongoose = require('mongoose');

const accessLogSchema = new mongoose.Schema({
  userId: {
    type: String,
    required: true,
    index: true,
  },
  sessionId: {
    type: String,
    required: true,
    index: true,
  },
  endpointId: {
    type: String,
    required: true,
  },
  resourceId: {
    type: String,
    required: true,
  },
  resourceType: {
    type: String,
    required: true,
  },
  timestamp: {
    type: Date,
    default: Date.now,
    index: true,
  },
  cacheHit: {
    type: Boolean,
    default: false,
  },
  responseTime: {
    type: Number, // in milliseconds
  },
});

// Compound index for efficient queries
accessLogSchema.index({ userId: 1, timestamp: -1 });
accessLogSchema.index({ sessionId: 1, timestamp: -1 });

module.exports = mongoose.model('AccessLog', accessLogSchema);

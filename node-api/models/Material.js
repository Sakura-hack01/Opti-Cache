const mongoose = require('mongoose');

const materialSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
  },
  category: {
    type: String,
    required: true,
  },
  description: {
    type: String,
  },
  price: {
    type: Number,
    required: true,
  },
  stockLevel: {
    type: Number,
    default: 0,
  },
  metadata: {
    type: Map,
    of: String,
  },
}, {
  timestamps: true,
});

// Index for faster queries
materialSchema.index({ category: 1, name: 1 });

module.exports = mongoose.model('Material', materialSchema);

# Opti-Cache: Intelligent Predictive Caching

An intelligent middleware that predicts which database records a user will need next based on their session behavior and "pre-warms" the Redis cache using **Bayesian Optimization** to minimize cache misses.

## 🎯 Project Overview

Opti-Cache combines machine learning with traditional caching to create a predictive caching system that learns from user behavior patterns and proactively loads data before it's requested.

### Key Features

- **Bayesian Optimization**: Uses BoTorch & GPyTorch to build a Gaussian Process surrogate model
- **Predictive Prefetching**: Automatically loads the top 3 predicted resources before users request them
- **Real-time Learning**: Continuously adapts to changing user behavior patterns
- **Multi-service Architecture**: Node.js API + Python ML Engine + MongoDB + Redis

## 🏗️ Architecture

```
┌─────────────┐      ┌──────────────┐      ┌─────────────┐
│   Client    │─────▶│  Node.js API │─────▶│   MongoDB   │
└─────────────┘      └──────────────┘      └─────────────┘
                            │                      ▲
                            │                      │
                            ▼                      │
                     ┌──────────────┐              │
                     │    Redis     │              │
                     │    Cache     │              │
                     └──────────────┘              │
                            ▲                      │
                            │                      │
                            │                      │
                     ┌──────────────┐              │
                     │  ML Engine   │──────────────┘
                     │  (Python)    │
                     └──────────────┘
```

## 📚 Tech Stack

- **Backend API**: Node.js (Express) - High-concurrency request handling
- **ML Engine**: Python (FastAPI) - Bayesian optimization and predictions
- **Database**: MongoDB - Primary data storage
- **Cache**: Redis - Fast in-memory caching
- **ML Framework**: BoTorch & GPyTorch - Gaussian Process modeling
- **Containerization**: Docker & Docker Compose

## 🚀 Getting Started

### Prerequisites

- Docker & Docker Compose
- Node.js 20+ (for local development)
- Python 3.11+ (for local development)

### Quick Start with Docker

1. **Clone and navigate to the project**:
   ```bash
   cd opti-cache
   ```

2. **Start all services**:
   ```bash
   docker-compose up -d
   ```

3. **Check service status**:
   ```bash
   docker-compose ps
   ```

4. **View logs**:
   ```bash
   docker-compose logs -f
   ```

5. **Run the latency test**:
   ```bash
   python3 tests/latency_test.py
   ```

### Local Development Setup

#### Node.js API

```bash
cd node-api
npm install
cp .env.example .env
npm run dev
```

#### Python ML Engine

```bash
cd ml-engine
pip install -r requirements.txt
uvicorn app:app --reload
```

## 📊 API Endpoints

### Node.js API (Port 3000)

- `GET /health` - Health check
- `GET /api/materials` - Get all materials
- `GET /api/materials/:id` - Get material by ID
- `POST /api/materials` - Create new material
- `GET /api/materials/category/:category` - Get materials by category
- `GET /api/stats` - Get cache statistics

### ML Engine (Port 8000)

- `GET /health` - Health check with model status
- `POST /predict` - Get predictions for next access
- `POST /train/{user_id}` - Manually trigger model training
- `GET /stats/{user_id}` - Get user access statistics

## 🧪 Testing

The project includes a comprehensive latency test that compares:
1. **Cold Cache Performance**: Initial requests without predictions
2. **Opti-Cache Performance**: Requests with ML-powered prefetching

Run the test:
```bash
python3 tests/latency_test.py
```

Expected improvements:
- ✅ 20-40% increase in cache hit rate
- ✅ 15-30% reduction in average latency
- ✅ Significant reduction in cache misses

## 🎓 How It Works

### Phase 1: Data Collection
Every API request is logged with:
- User ID & Session ID
- Timestamp
- Resource accessed
- Cache hit/miss status
- Response time

### Phase 2: Feature Extraction
The ML engine extracts features:
1. **Time since last access** - How long since this resource was last used
2. **Access frequency** - How often this resource is accessed
3. **Time of day** - Current hour (normalized 0-1)
4. **Sequence position** - Recency in access pattern

### Phase 3: Bayesian Optimization
- Builds a **Gaussian Process** model using BoTorch
- Treats cache access as a probabilistic prediction problem
- Uses **Upper Confidence Bound** acquisition function
- Continuously retrains every 5 minutes

### Phase 4: Predictive Prefetching
- After each request, asynchronously calls ML engine
- Gets top 3 most likely next resources
- Pre-loads them into Redis cache
- User's next request hits cache instead of database

## 📁 Project Structure

```
opti-cache/
├── docker-compose.yml          # Service orchestration
├── node-api/                   # Node.js Backend
│   ├── server.js              # Main entry point
│   ├── config/
│   │   ├── database.js        # MongoDB connection
│   │   └── redis.js           # Redis connection
│   ├── middleware/
│   │   ├── tracker.js         # Access logging
│   │   └── prefetchTrigger.js # ML prediction trigger
│   ├── models/
│   │   ├── Material.js        # Material schema
│   │   └── AccessLog.js       # Access log schema
│   └── routes/
│       └── data.js            # API routes
├── ml-engine/                  # Python ML Service
│   ├── app.py                 # FastAPI application
│   └── engine/
│       ├── bayesian_optimizer.py  # BoTorch implementation
│       └── predictor.py           # Prediction logic
└── tests/
    └── latency_test.py        # Performance testing
```

## 🔧 Configuration

### Environment Variables

**Node.js API** (`.env`):
```env
NODE_ENV=development
PORT=3000
MONGODB_URI=mongodb://localhost:27017/opticache
REDIS_HOST=localhost
REDIS_PORT=6379
ML_ENGINE_URL=http://localhost:8000
CACHE_TTL=3600
```

**ML Engine**:
```env
MONGODB_URI=mongodb://localhost:27017/opticache
```

## 📈 Monitoring

### View Cache Statistics
```bash
curl http://localhost:3000/api/stats
```

### View ML Engine Status
```bash
curl http://localhost:8000/health
```

### View User Statistics
```bash
curl http://localhost:8000/stats/user_123
```

## 🐛 Troubleshooting

### Services won't start
```bash
docker-compose down
docker-compose up --build
```

### ML engine not predicting
- Check that enough access logs exist (minimum 10)
- Verify MongoDB connection
- Check logs: `docker-compose logs ml-engine`

### Cache not warming
- Ensure Redis is running
- Check ML_ENGINE_URL in Node.js environment
- Verify network connectivity between services

## 🎯 Performance Tuning

### Adjust Prefetch Threshold
In `prefetchTrigger.js`, modify the probability threshold:
```javascript
if (prediction.probability > 0.6) {  // Adjust this value
    // Prefetch
}
```

### Change Retrain Interval
In `predictor.py`:
```python
self.train_interval = timedelta(minutes=5)  # Adjust frequency
```

### Modify Cache TTL
In `.env`:
```env
CACHE_TTL=3600  # Cache lifetime in seconds
```

## 📝 License

MIT License - feel free to use this project for learning and development.

## 🤝 Contributing

Contributions are welcome! Please feel free to submit issues and pull requests.

## 🙏 Acknowledgments

- Built with BoTorch and GPyTorch for Bayesian optimization
- Inspired by modern caching strategies and predictive systems

## 🌐 Interactive Observatory (GitHub Pages)

The [`docs/`](docs/) directory contains a static, browser-native **OptiCache Observatory** & live Gaussian Process cache simulator ready for GitHub Pages (configured via [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml)).

To publish on GitHub Pages:
1. Push your changes to the `main` branch.
2. In your GitHub repository go to **Settings → Pages**.
3. Under **Build and deployment → Source**, choose **GitHub Actions** (or **Deploy from a branch** → `main` / `/docs`).
4. Preview locally anytime by serving `docs/` (for example: `python -m http.server 8080 -d docs`).


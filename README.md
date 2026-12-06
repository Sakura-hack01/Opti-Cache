# Opti-Cache: Anticipatory & Carbon-Aware Predictive Caching

An open systems project and live research observatory that shifts caching from **reactive eviction** to **anticipatory Bayesian foresight**—predicting which database records a session will request next with Gaussian Processes (`BoTorch` & `GPyTorch`) and pre-warming Redis asynchronously to compress latency and eliminate wasted compute.

- **Repository:** [github.com/Sakura-hack01/Opti-Cache](https://github.com/Sakura-hack01/Opti-Cache)
- **Live Interactive Observatory (GitHub Pages):** [sakura-hack01.github.io/Opti-Cache](https://sakura-hack01.github.io/Opti-Cache/)

---

## 🌐 Interactive Observatory (`docs/`)

The [`docs/`](docs/) directory ships a zero-build static web observatory and browser-native Gaussian Process simulator styled after the **HEC Paris (`hec.edu`)** institutional design language:

- **Live Cholesky Gaussian Process Simulator (`docs/simulator.js`)**: Implements the same 4D behavioral feature tensor (`time_since_last`, `frequency`, `time_of_day`, `sequence_position`), RBF-kernel posterior, and Upper Confidence Bound (UCB) acquisition against an **equal 8-slot LRU cache budget**.
- **Interactive Controls**: Tune exploration parameter $\beta$, confidence threshold $\tau$, and `top_k` prefetch budget across focused, cyclic (LRU-thrashing), burst, and uniform-noise workloads—observing directly when confidence gating blocks wasteful speculative traffic.
- **Verified Codebase & Monograph Explorer**: Maps pipeline boundaries directly to `tracker.js`, `data.js`, `prefetchTrigger.js`, `app.py`, `predictor.py`, `bayesian_optimizer.py`, and `AccessLog.js`.

Preview locally anytime:
```bash
python -m http.server 8080 -d docs
```

---

## 🎯 Project Overview & Groundbreaking Objective

Traditional caches (LRU/LFU) are reactive: they only populate an item after a user suffers a synchronous database miss, and they thrash whenever active working sets exceed cache capacity. Opti-Cache combines **non-blocking request telemetry** with **continuous Gaussian Process modeling** to anticipate demand before the request arrives while gating speculative prefetches against noise.

### Key Capabilities

- **Bayesian Surrogate & UCB Acquisition (`bayesian_optimizer.py`)**: Fits `SingleTaskGP` with `ExactMarginalLogLikelihood` over standardized 4D features, mapping posterior mean via `sigmoid` and balancing exploitation vs. exploration via `UpperConfidenceBound`.
- **Zero-Blocking Serving Path (`tracker.js`, `prefetchTrigger.js`)**: Express resolves look-aside reads directly from Redis and dispatches MongoDB logging and FastAPI `/predict` calls inside `setImmediate()` with a 2,000 ms timeout and graceful fallback.
- **Online Pattern Adaptation (`predictor.py`)**: Automatically retrains per user every 5 minutes once at least 10 access logs exist across a 72-hour lookback window.
- **Equal-Budget Verification (`latency_test.py`, `docs/simulator.js`)**: Measures cache hit-rate uplift, latency reduction, and prevented misses comparing reactive cold/LRU baselines against anticipatory warming.

---

## 🏗️ Architecture

```
┌─────────────┐      ┌──────────────────────────────────┐      ┌─────────────┐
│   Client    │─────▶│  Node.js Express API (server.js) │─────▶│   MongoDB   │
└─────────────┘      │  • tracker.js (setImmediate log) │      │ (AccessLog, │
                     │  • data.js (look-aside reads)    │      │  Material)  │
                     │  • prefetchTrigger.js (async)    │      └─────────────┘
                     └───────────────┬──────────────────┘             ▲
                                     │                                │
                                     ▼                                │
                              ┌─────────────┐                         │
                              │ Redis Cache │                         │
                              │ (allkeys-   │                         │
                              │  lru / TTL) │                         │
                              └─────────────┘                         │
                                     ▲                                │
                                     │                                │
                     ┌───────────────┴──────────────────┐             │
                     │ Python FastAPI ML Engine (app.py)│─────────────┘
                     │ • predictor.py (4D features)     │
                     │ • bayesian_optimizer.py (BoTorch)│
                     └──────────────────────────────────┘
```

## 📚 Tech Stack

- **Backend API**: Node.js (Express) — look-aside Redis serving and asynchronous hooks
- **ML Engine**: Python (FastAPI, BoTorch, GPyTorch, PyTorch) — Gaussian Process inference
- **Primary Store**: MongoDB — indexed `Material` catalog and `AccessLog` history
- **In-Memory Cache**: Redis — configurable TTL and `allkeys-lru` eviction
- **Static Observatory**: Vanilla HTML5 Canvas, CSS, and ES6 (`docs/`) deployed via GitHub Pages

---

## 🚀 Getting Started

### Prerequisites

- Node.js 20+ and Python 3.11+ (for local execution)
- Running MongoDB and Redis instances (or Docker & Docker Compose)

### Quick Start with Docker

1. **Clone the repository**:
   ```bash
   git clone https://github.com/Sakura-hack01/Opti-Cache.git
   cd Opti-Cache
   ```

2. **Start all services**:
   ```bash
   docker compose up -d --build
   ```

3. **Run the benchmark suite**:
   ```bash
   python tests/latency_test.py
   ```

### Local Development Setup

1. **Install and start the Node.js API**:
   ```bash
   cd node-api
   npm install
   cp .env.example .env
   npm run dev
   ```

2. **Install and start the Python ML Engine** in a second terminal:
   ```bash
   cd ml-engine
   pip install -r requirements.txt
   cp .env.example .env
   uvicorn app:app --host 0.0.0.0 --port 8000 --reload
   ```

3. **Run the benchmark test script** from the repository root:
   ```bash
   python tests/latency_test.py
   ```

---

## 📊 API Endpoints

### Node.js API (`server.js`, Port `3000`)

- `GET /health` — API health and uptime check
- `GET /api/materials` — List all materials (cached under `materials:all`)
- `GET /api/materials/:id` — Fetch single material with Redis look-aside + async prefetch
- `POST /api/materials` — Create material and invalidate `materials:all`
- `GET /api/materials/category/:category` — Fetch materials by category
- `GET /api/stats` — Total requests, cache hits/misses, hit rate, and mean response time

### Python ML Engine (`app.py`, Port `8000`)

- `GET /health` — MongoDB connection and `SingleTaskGP` training readiness status
- `POST /predict` — Predict top-`top_k` candidate resources with posterior probabilities and 4D features
- `POST /train/{user_id}` — Trigger manual GP model training for a user (requires >= 10 logs)
- `GET /stats/{user_id}` — Retrieve user request count, unique resources, and hit rate

---

## 🧪 Benchmarking & Expected Behavior

`latency_test.py` seeds 20 test materials (`Electronics`, `Construction`, `Office`, `Industrial`) and compares an initial cold-cache pass against a subsequent warm run. Target repository objectives documented for structured user sessions:

- **20–40%** cache hit-rate increase over un-warmed baselines
- **15–30%** average response-latency reduction
- **50%+** reduction in redundant database misses

Under pure uniform randomness where no temporal pattern exists, predictive pre-warming cannot guess future queries—which is why the browser simulator in `docs/` enforces an adjustable probability threshold $\tau$ (`0.60` default) to curb wasteful prefetching.

---

## 📁 Repository Layout

```text
Opti-Cache/
├── .github/workflows/
│   └── deploy-pages.yml          # GitHub Pages auto-deployment workflow
├── docs/                         # GitHub Pages static Observatory
│   ├── .nojekyll
│   ├── index.html                # HEC Paris-inspired institutional UI
│   ├── styles.css                # HEC palette (#003a70, #296297, #05aabb, #f2f9fe)
│   ├── simulator.js              # Client-side Cholesky GP & LRU simulator
│   └── app.js                    # HiDPI Canvas charts & source inspector
├── node-api/                     # Express Backend API
│   ├── Dockerfile
│   ├── package.json
│   ├── .env.example
│   ├── server.js                 # Main Express server & /api/stats endpoint
│   ├── config/
│   │   ├── database.js           # Mongoose connection helper
│   │   └── redis.js              # Redis client initialization
│   ├── middleware/
│   │   ├── tracker.js            # Non-blocking AccessLog middleware
│   │   └── prefetchTrigger.js    # Asynchronous threshold-gated cache warmer
│   ├── models/
│   │   ├── Material.js           # Material Mongoose schema
│   │   └── AccessLog.js          # Compound-indexed AccessLog schema
│   └── routes/
│       └── data.js               # Material routes & Redis look-aside handlers
├── ml-engine/                    # Python FastAPI ML Service
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── .env.example
│   ├── app.py                    # FastAPI ML service entry point
│   └── engine/
│       ├── __init__.py
│       ├── bayesian_optimizer.py # BoTorch SingleTaskGP & UpperConfidenceBound
│       └── predictor.py          # 4D feature extractor & training loop
├── tests/
│   └── latency_test.py           # Cold vs. Opti-Cache benchmark runner
├── docker-compose.yml            # Multi-service orchestration manifest
├── start.sh                      # Startup & health check helper
├── QUICK_REFERENCE.md            # Operator command summary
├── SETUP_GUIDE.md                # Detailed setup instructions
└── TERMINAL_GUIDE.md             # CLI workflow reference
```

---

## 🔧 Configuration & Tuning

### Environment Variables

**Node.js API (`node-api/.env`):**
```env
NODE_ENV=development
PORT=3000
MONGODB_URI=mongodb://localhost:27017/opticache
REDIS_HOST=localhost
REDIS_PORT=6379
ML_ENGINE_URL=http://localhost:8000
CACHE_TTL=3600
PREFETCH_THRESHOLD=0.6
```

**Python ML Engine (`ml-engine/.env`):**
```env
MONGODB_URI=mongodb://localhost:27017/opticache
```

### Key Tuning Points

- **Retrain interval (`ml-engine/engine/predictor.py`)**: Adjust `self.train_interval = timedelta(minutes=5)`.
- **Prediction count (`ml-engine/app.py`)**: Set `top_k` in `/predict` payload (defaults to `3`).
- **Confidence gating (`node-api/middleware/prefetchTrigger.js`)**: Set `PREFETCH_THRESHOLD` (defaults to `0.6`) to drop low-confidence speculative warming before writing to Redis, matching the live threshold $\tau$ explored in `docs/simulator.js`.

---

## 🌍 Publishing on GitHub Pages

1. Push your updates to the `main` branch.
2. Open **Settings → Pages** in `Sakura-hack01/Opti-Cache`.
3. Under **Build and deployment → Source**, choose **GitHub Actions** (configured in [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml)) or **Deploy from a branch** (`main` / `/docs`).

---

## 📝 License & Acknowledgments

Released under the [MIT License](LICENSE). Built with **BoTorch**, **GPyTorch**, **FastAPI**, **Express**, **Redis**, and **MongoDB**.

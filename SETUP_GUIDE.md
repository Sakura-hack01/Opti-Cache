# Opti-Cache Setup Guide

## Complete Step-by-Step Setup in VSCode Terminal

Follow these instructions to get Opti-Cache running on your machine.

---

## Prerequisites Check

Before starting, ensure you have:
- ✅ Docker Desktop installed and running
- ✅ Node.js 20+ installed
- ✅ Python 3.11+ installed
- ✅ VSCode with integrated terminal

---

## Step 1: Navigate to Project Directory

Open VSCode terminal (`` Ctrl+` `` or `` Cmd+` ``) and run:

```bash
cd path/to/opti-cache
```

---

## Step 2: Start Docker Services

### Start all services in detached mode:
```bash
docker-compose up -d
```

You should see:
```
Creating network "opti-cache_opti-cache-network" ... done
Creating opti-cache-mongodb ... done
Creating opti-cache-redis ... done
Creating opti-cache-ml-engine ... done
Creating opti-cache-web-api ... done
```

### Check service status:
```bash
docker-compose ps
```

Expected output:
```
NAME                      STATUS              PORTS
opti-cache-mongodb        Up                  0.0.0.0:27017->27017/tcp
opti-cache-redis          Up                  0.0.0.0:6379->6379/tcp
opti-cache-ml-engine      Up                  0.0.0.0:8000->8000/tcp
opti-cache-web-api        Up                  0.0.0.0:3000->3000/tcp
```

### View real-time logs:
```bash
docker-compose logs -f
```

Press `Ctrl+C` to stop viewing logs.

---

## Step 3: Verify Services Are Running

### Test Node.js API:
```bash
curl http://localhost:3000/health
```

Expected response:
```json
{
  "status": "healthy",
  "timestamp": "2026-02-09T...",
  "uptime": 5.123
}
```

### Test ML Engine:
```bash
curl http://localhost:8000/health
```

Expected response:
```json
{
  "status": "healthy",
  "database": "connected",
  "model_status": "untrained",
  "timestamp": "2026-02-09T..."
}
```

---

## Step 4: Install Test Dependencies

The test script requires Python's `requests` library:

```bash
pip install requests
```

Or if you prefer using pip3:
```bash
pip3 install requests
```

---

## Step 5: Run the Latency Test

This test will:
1. Seed the database with test materials
2. Simulate user access patterns
3. Compare cache performance with/without predictions

```bash
python3 tests/latency_test.py
```

### What to expect:

```
🚀 Opti-Cache Latency Test
============================================================
🌱 Seeding database with test materials...
✅ Created 20 test materials

📊 Test 1: Cold Cache Performance
------------------------------------------------------------
  Progress: 10/30 requests completed
  Progress: 20/30 requests completed
  Progress: 30/30 requests completed

============================================================
  Cold Cache Results
============================================================
  Total Requests:     30
  Cache Hits:         8
  Cache Misses:       22
  Hit Rate:           26.67%
  Avg Latency:        45.23ms
  ...

📊 Test 2: Warm Cache with Opti-Cache Predictions
------------------------------------------------------------
  Progress: 10/50 requests completed
  ...

============================================================
  Opti-Cache Results
============================================================
  Total Requests:     50
  Cache Hits:         35
  Cache Misses:       15
  Hit Rate:           70.00%
  Avg Latency:        28.15ms
  ...

📈 Performance Improvement
============================================================
  Hit Rate Improvement:    +43.33%
  Latency Improvement:     +37.76%
  Miss Reduction:          7 fewer misses
============================================================

✅ Test completed successfully!
```

---

## Step 6: Explore the API

### Create a material:
```bash
curl -X POST http://localhost:3000/api/materials \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Steel Beam",
    "category": "Construction",
    "description": "Heavy-duty steel beam",
    "price": 299.99,
    "stockLevel": 50
  }'
```

### Get all materials:
```bash
curl http://localhost:3000/api/materials
```

### Get material by ID:
```bash
curl http://localhost:3000/api/materials/<MATERIAL_ID>
```

### Get cache statistics:
```bash
curl http://localhost:3000/api/stats
```

---

## Step 7: Interact with ML Engine

### Get predictions for a user:
```bash
curl -X POST http://localhost:8000/predict \
  -H "Content-Type: application/json" \
  -d '{
    "user_id": "user_123",
    "session_id": "session_456",
    "top_k": 3
  }'
```

### Manually train model for a user:
```bash
curl -X POST http://localhost:8000/train/user_123
```

### Get user statistics:
```bash
curl http://localhost:8000/stats/user_123
```

---

## Step 8: Monitor in Real-Time

### Watch API logs:
```bash
docker-compose logs -f web-api
```

### Watch ML Engine logs:
```bash
docker-compose logs -f ml-engine
```

### Watch all services:
```bash
docker-compose logs -f
```

---

## Step 9: Accessing Services

- **Node.js API**: http://localhost:3000
- **ML Engine**: http://localhost:8000
- **MongoDB**: localhost:27017
- **Redis**: localhost:6379

### Access MongoDB (optional):
```bash
docker exec -it opti-cache-mongodb mongosh opticache
```

### Access Redis (optional):
```bash
docker exec -it opti-cache-redis redis-cli
```

---

## Step 10: Stopping Services

### Stop all services:
```bash
docker-compose stop
```

### Stop and remove containers:
```bash
docker-compose down
```

### Stop and remove containers + volumes (deletes all data):
```bash
docker-compose down -v
```

---

## Troubleshooting

### If services fail to start:

1. **Check Docker is running**:
   ```bash
   docker --version
   docker-compose --version
   ```

2. **Check port conflicts**:
   ```bash
   # On macOS/Linux:
   lsof -i :3000
   lsof -i :8000
   lsof -i :27017
   lsof -i :6379
   
   # On Windows (PowerShell):
   netstat -ano | findstr :3000
   ```

3. **Rebuild containers**:
   ```bash
   docker-compose down
   docker-compose build --no-cache
   docker-compose up -d
   ```

4. **View container logs**:
   ```bash
   docker-compose logs web-api
   docker-compose logs ml-engine
   ```

### If ML predictions aren't working:

1. **Wait for data**: The ML engine needs at least 10 access logs to train
2. **Check connectivity**: Ensure ML engine can reach MongoDB
3. **Manual train**: Trigger training manually after generating some traffic

---

## Development Workflow

### Make code changes:

1. **For Node.js API**: Changes auto-reload (nodemon)
2. **For ML Engine**: Changes auto-reload (uvicorn --reload)
3. **For models/core logic**: Restart the specific service:
   ```bash
   docker-compose restart web-api
   docker-compose restart ml-engine
   ```

### View live changes:
```bash
docker-compose logs -f web-api ml-engine
```

---

## Next Steps

1. ✅ Explore the codebase
2. ✅ Modify prediction algorithms in `ml-engine/engine/`
3. ✅ Add new API endpoints in `node-api/routes/`
4. ✅ Customize caching strategies in `middleware/`
5. ✅ Run multiple test scenarios

---

## Quick Reference Commands

```bash
# Start everything
docker-compose up -d

# Check status
docker-compose ps

# View logs
docker-compose logs -f

# Restart a service
docker-compose restart web-api

# Stop everything
docker-compose stop

# Remove everything
docker-compose down

# Run tests
python3 tests/latency_test.py

# Check API
curl http://localhost:3000/health

# Check ML Engine
curl http://localhost:8000/health
```

---

Enjoy building with Opti-Cache! 🚀

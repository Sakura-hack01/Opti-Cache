# VSCode Terminal Commands - Complete Guide

## 📋 Copy-Paste Commands for VSCode Terminal

Follow these commands in order to get Opti-Cache running.

---

## 1️⃣ INITIAL SETUP

### Navigate to project directory
```bash
cd opti-cache
```

### Verify you're in the right place
```bash
ls -la
# You should see: docker-compose.yml, node-api/, ml-engine/, tests/, README.md
```

---

## 2️⃣ DOCKER SETUP

### Start all services (this will take a few minutes first time)
```bash
docker-compose up -d
```

### Check if all services are running
```bash
docker-compose ps
```

**Expected Output:**
```
NAME                      STATUS    PORTS
opti-cache-mongodb        Up        0.0.0.0:27017->27017/tcp
opti-cache-redis          Up        0.0.0.0:6379->6379/tcp
opti-cache-ml-engine      Up        0.0.0.0:8000->8000/tcp
opti-cache-web-api        Up        0.0.0.0:3000->3000/tcp
```

### View logs from all services
```bash
docker-compose logs -f
```
**To exit logs**: Press `Ctrl+C`

### View logs from specific service
```bash
docker-compose logs -f web-api
# OR
docker-compose logs -f ml-engine
```

---

## 3️⃣ VERIFY SERVICES

### Test Node.js API (copy this entire command)
```bash
curl http://localhost:3000/health
```

**Expected Response:**
```json
{
  "status": "healthy",
  "timestamp": "2026-02-09T...",
  "uptime": 5.123
}
```

### Test ML Engine
```bash
curl http://localhost:8000/health
```

**Expected Response:**
```json
{
  "status": "healthy",
  "database": "connected",
  "model_status": "untrained"
}
```

---

## 4️⃣ INSTALL TEST DEPENDENCIES

```bash
pip3 install requests
```

**If you get permission errors, try:**
```bash
pip3 install --user requests
```

---

## 5️⃣ RUN THE LATENCY TEST

```bash
python3 tests/latency_test.py
```

**This will:**
- ✅ Create 20 test materials in MongoDB
- ✅ Simulate 80 user requests
- ✅ Compare cache performance with/without ML predictions
- ✅ Show performance improvements

---

## 6️⃣ INTERACT WITH THE API

### Create a new material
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

### Get all materials
```bash
curl http://localhost:3000/api/materials
```

### Get cache statistics
```bash
curl http://localhost:3000/api/stats
```

### Get materials by category
```bash
curl http://localhost:3000/api/materials/category/Construction
```

---

## 7️⃣ INTERACT WITH ML ENGINE

### Get predictions for a user
```bash
curl -X POST http://localhost:8000/predict \
  -H "Content-Type: application/json" \
  -d '{
    "user_id": "user_123",
    "session_id": "session_456",
    "top_k": 3
  }'
```

### Manually train the model
```bash
curl -X POST http://localhost:8000/train/user_123
```

### Get user statistics
```bash
curl http://localhost:8000/stats/user_123
```

---

## 8️⃣ DEVELOPMENT COMMANDS

### Restart a specific service
```bash
docker-compose restart web-api
# OR
docker-compose restart ml-engine
```

### Rebuild and restart services
```bash
docker-compose down
docker-compose up -d --build
```

### Access MongoDB shell
```bash
docker exec -it opti-cache-mongodb mongosh opticache
```

**Inside MongoDB shell, try:**
```javascript
db.materials.find().pretty()
db.accesslogs.find().limit(5).pretty()
exit
```

### Access Redis CLI
```bash
docker exec -it opti-cache-redis redis-cli
```

**Inside Redis CLI, try:**
```
KEYS *
GET material:*
exit
```

---

## 9️⃣ MONITORING

### Watch real-time logs from all services
```bash
docker-compose logs -f
```

### Watch only API logs
```bash
docker-compose logs -f web-api
```

### Watch only ML Engine logs
```bash
docker-compose logs -f ml-engine
```

### See last 50 lines of logs
```bash
docker-compose logs --tail=50
```

---

## 🔟 STOPPING & CLEANING

### Stop all services (keeps data)
```bash
docker-compose stop
```

### Stop and remove containers (keeps data)
```bash
docker-compose down
```

### Remove everything including data
```bash
docker-compose down -v
```

### Clean up Docker system (use with caution)
```bash
docker system prune -a
```

---

## 🆘 TROUBLESHOOTING COMMANDS

### If services won't start - full reset
```bash
docker-compose down -v
docker-compose build --no-cache
docker-compose up -d
```

### Check which ports are in use (macOS/Linux)
```bash
lsof -i :3000
lsof -i :8000
lsof -i :27017
lsof -i :6379
```

### Check which ports are in use (Windows PowerShell)
```powershell
netstat -ano | findstr :3000
netstat -ano | findstr :8000
```

### View container resource usage
```bash
docker stats
```

### Check Docker version
```bash
docker --version
docker-compose --version
```

### Inspect a specific service
```bash
docker-compose logs ml-engine --tail=100
```

---

## 🎯 QUICK TESTING WORKFLOW

### Full test sequence (copy all at once):
```bash
# 1. Start services
docker-compose up -d && sleep 10

# 2. Check health
curl http://localhost:3000/health
curl http://localhost:8000/health

# 3. Run test
python3 tests/latency_test.py

# 4. View stats
curl http://localhost:3000/api/stats
```

---

## 📊 USEFUL ONE-LINERS

### Quick stats check
```bash
curl -s http://localhost:3000/api/stats | python3 -m json.tool
```

### Count total requests in logs
```bash
docker exec opti-cache-mongodb mongosh opticache --quiet --eval "db.accesslogs.countDocuments()"
```

### See cache hit rate
```bash
curl -s http://localhost:3000/api/stats | grep -o '"hitRate":"[^"]*"'
```

### Restart everything fresh
```bash
docker-compose down -v && docker-compose up -d && sleep 10 && curl http://localhost:3000/health
```

---

## 💡 PRO TIPS

### 1. Open multiple terminal windows in VSCode:
   - Click `+` icon in terminal panel
   - Or use `` Ctrl+Shift+` ``

### 2. Keep one terminal for logs:
   ```bash
   docker-compose logs -f
   ```

### 3. Use another terminal for commands:
   ```bash
   curl http://localhost:3000/api/stats
   ```

### 4. Create an alias for quick stats:
   ```bash
   alias opti-stats='curl -s http://localhost:3000/api/stats | python3 -m json.tool'
   ```

---

## 🎓 LEARNING PROGRESSION

### Day 1: Get it running
```bash
docker-compose up -d
python3 tests/latency_test.py
```

### Day 2: Explore the data
```bash
docker exec -it opti-cache-mongodb mongosh opticache
db.accesslogs.find().pretty()
db.materials.find().pretty()
```

### Day 3: Test predictions
```bash
curl -X POST http://localhost:8000/predict -H "Content-Type: application/json" -d '{"user_id":"test","session_id":"s1","top_k":3}'
```

### Day 4: Modify and experiment
- Edit `ml-engine/engine/bayesian_optimizer.py`
- Change prediction algorithms
- Restart: `docker-compose restart ml-engine`

---

## ✅ SUCCESS CHECKLIST

After running these commands, you should have:

- [ ] All 4 Docker containers running
- [ ] API responding at http://localhost:3000
- [ ] ML Engine responding at http://localhost:8000
- [ ] Test script completing successfully
- [ ] Cache hit rate above 50%
- [ ] Logs showing prefetch activity

---

## 🎉 YOU'RE ALL SET!

The system is now running and learning from user behavior. Watch the logs to see predictions in action:

```bash
docker-compose logs -f web-api | grep "Prefetched"
```

Happy coding! 🚀

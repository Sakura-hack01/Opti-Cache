# Opti-Cache - Quick Reference Card

## 🚀 START HERE

```bash
# 1. Start the system
docker-compose up -d

# 2. Wait 10 seconds for services to initialize
sleep 10

# 3. Run the test
python3 tests/latency_test.py
```

---

## 📍 ENDPOINTS

| Service | URL | Purpose |
|---------|-----|---------|
| API Server | http://localhost:3000 | Main REST API |
| ML Engine | http://localhost:8000 | Predictions |
| Health Check | http://localhost:3000/health | API status |
| Stats | http://localhost:3000/api/stats | Cache metrics |

---

## 🎯 KEY FILES

```
opti-cache/
├── docker-compose.yml          ← Start all services
├── README.md                   ← Project overview
├── SETUP_GUIDE.md             ← Step-by-step setup
├── TERMINAL_GUIDE.md          ← All commands
│
├── node-api/
│   ├── server.js              ← Main API entry
│   ├── middleware/
│   │   ├── tracker.js         ← Logs user behavior
│   │   └── prefetchTrigger.js ← Calls ML predictions
│   └── routes/data.js         ← API endpoints
│
├── ml-engine/
│   ├── app.py                 ← FastAPI server
│   └── engine/
│       ├── bayesian_optimizer.py ← BoTorch magic
│       └── predictor.py       ← Prediction logic
│
└── tests/
    └── latency_test.py        ← Performance test
```

---

## 💻 ESSENTIAL COMMANDS

### Start/Stop
```bash
docker-compose up -d        # Start
docker-compose stop         # Stop
docker-compose down         # Stop + remove
docker-compose down -v      # Stop + remove + delete data
```

### Monitoring
```bash
docker-compose ps           # Check status
docker-compose logs -f      # View all logs
docker-compose logs -f web-api  # View API logs only
```

### Testing
```bash
python3 tests/latency_test.py   # Run performance test
curl http://localhost:3000/health  # Check API
curl http://localhost:3000/api/stats  # View stats
```

### Database Access
```bash
# MongoDB
docker exec -it opti-cache-mongodb mongosh opticache

# Redis
docker exec -it opti-cache-redis redis-cli
```

---

## 📊 HOW IT WORKS

1. **User makes request** → API checks Redis cache
2. **Cache miss** → Fetch from MongoDB, store in Redis
3. **Tracker logs** → Save access pattern to database
4. **Prefetch trigger** → Call ML engine asynchronously
5. **ML predicts** → "User will likely need items X, Y, Z next"
6. **Pre-warm cache** → Load predicted items into Redis
7. **Next request** → Cache hit! ⚡ Much faster!

---

## 🎓 LEARNING PATH

### Week 1: Understand the Flow
- Run the system
- Read logs
- See predictions in action

### Week 2: Explore the Data
- Check MongoDB access logs
- View Redis cache entries
- Analyze patterns

### Week 3: Modify the Algorithm
- Change feature extraction
- Adjust prediction threshold
- Tune Bayesian parameters

### Week 4: Extend Functionality
- Add new endpoints
- Implement new features
- Optimize performance

---

## 🐛 TROUBLESHOOTING

| Problem | Solution |
|---------|----------|
| Services won't start | `docker-compose down && docker-compose up -d --build` |
| Port already in use | Stop other services on ports 3000, 8000, 27017, 6379 |
| ML predictions not working | Need 10+ access logs first; run test script |
| Cache always misses | Check Redis connection; view logs |
| Can't connect to API | Wait 10-15 seconds after start; check `docker-compose ps` |

---

## 📈 EXPECTED PERFORMANCE

After running the test, you should see:

- ✅ **Cache Hit Rate**: 60-80% (vs 20-30% without predictions)
- ✅ **Latency Reduction**: 20-40% faster average response
- ✅ **Miss Reduction**: 50%+ fewer database queries

---

## 🔧 CUSTOMIZATION

### Change cache TTL
Edit `node-api/.env`: `CACHE_TTL=3600` (seconds)

### Adjust predictions count
Edit `prefetchTrigger.js`: Change `top_k` value

### Modify retrain frequency
Edit `ml-engine/engine/predictor.py`: `timedelta(minutes=5)`

### Change prediction threshold
Edit `prefetchTrigger.js`: Modify probability check

---

## 📚 DOCUMENTATION

- **README.md**: Complete project overview
- **SETUP_GUIDE.md**: Detailed setup instructions
- **TERMINAL_GUIDE.md**: All VSCode terminal commands
- **API Docs**: Visit http://localhost:8000/docs (FastAPI auto-docs)

---

## ✨ FEATURES

- [x] Bayesian Optimization for predictions
- [x] Real-time access logging
- [x] Automatic cache warming
- [x] Performance benchmarking
- [x] Multi-container architecture
- [x] Auto-retraining every 5 minutes
- [x] Comprehensive statistics
- [x] REST API with full CRUD

---

## 🎯 NEXT STEPS

1. **Run the system**: Follow "START HERE" section
2. **Read SETUP_GUIDE.md**: Understand each component
3. **Explore the code**: Start with `server.js` and `app.py`
4. **Modify and experiment**: Change parameters, see results
5. **Build something new**: Add features, optimize further

---

## 💡 PRO TIPS

1. Keep logs open in one terminal: `docker-compose logs -f`
2. Use another terminal for commands
3. Watch predictions: `grep "Prefetched" logs`
4. Monitor stats endpoint every few seconds
5. Compare before/after test results

---

## 🤝 SUPPORT

Having issues? Check:
1. Docker is running: `docker --version`
2. All services up: `docker-compose ps`
3. Logs for errors: `docker-compose logs`
4. Ports available: `lsof -i :3000`

---

**Happy Caching! 🚀**

Made with ❤️ using BoTorch, Node.js, Python, MongoDB, and Redis

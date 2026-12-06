/**
 * OptiCache Observatory — Client-Side Gaussian Process & Cache Simulator
 * Faithful browser-native mathematical model of OptiCache's:
 *  - 4D feature extractor (predictor.py)
 *  - RBF-kernel Gaussian Process + Cholesky posterior + UCB acquisition (bayesian_optimizer.py)
 *  - Asynchronous Redis pre-warming with confidence gating (prefetchTrigger.js)
 *  - Cold LRU vs. OptiCache comparative benchmark (latency_test.py)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.OptiCacheSim = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CATALOG = [
    { id: 'mat-01', name: 'GaN Power Inverter', category: 'Electronics', sizeKb: 42 },
    { id: 'mat-02', name: 'Silicon Carbide MOSFET', category: 'Electronics', sizeKb: 38 },
    { id: 'mat-03', name: 'Optical Transceiver 400G', category: 'Electronics', sizeKb: 54 },
    { id: 'mat-04', name: 'Edge Tensor Module', category: 'Electronics', sizeKb: 68 },
    { id: 'mat-05', name: 'Cryo-Rated Busbar', category: 'Electronics', sizeKb: 31 },
    { id: 'mat-06', name: 'Low-Carbon Geopolymer', category: 'Construction', sizeKb: 49 },
    { id: 'mat-07', name: 'Basalt Rebar Composite', category: 'Construction', sizeKb: 44 },
    { id: 'mat-08', name: 'Aerogel Thermal Panel', category: 'Construction', sizeKb: 62 },
    { id: 'mat-09', name: 'Cross-Laminated Timber', category: 'Construction', sizeKb: 51 },
    { id: 'mat-10', name: 'Acoustic Dampening Core', category: 'Construction', sizeKb: 36 },
    { id: 'mat-11', name: 'Ergonomic Acoustic Pod', category: 'Office', sizeKb: 29 },
    { id: 'mat-12', name: 'E-Ink Conference Slate', category: 'Office', sizeKb: 33 },
    { id: 'mat-13', name: 'Daylight Spectrum Array', category: 'Office', sizeKb: 27 },
    { id: 'mat-14', name: 'Modular Dock Controller', category: 'Office', sizeKb: 35 },
    { id: 'mat-15', name: 'Air Quality Telemetry Node', category: 'Office', sizeKb: 24 },
    { id: 'mat-16', name: 'High-Torque Servo Drive', category: 'Industrial', sizeKb: 74 },
    { id: 'mat-17', name: 'Predictive Vibration Sensor', category: 'Industrial', sizeKb: 46 },
    { id: 'mat-18', name: 'Liquid Cooling Manifold', category: 'Industrial', sizeKb: 82 },
    { id: 'mat-19', name: 'Solid-State Relay Bank', category: 'Industrial', sizeKb: 58 },
    { id: 'mat-20', name: 'Precision Flow Regulator', category: 'Industrial', sizeKb: 40 }
  ];

  // Fair equal-memory benchmark parameters & modeled telemetry constants
  const SIM_CONSTANTS = {
    cacheCapacity: 8,          // Equal Redis maxmemory slot budget for both LRU and OptiCache
    ttlTicks: 14,              // Simulated CACHE_TTL expiration window
    minTrainSamples: 10,       // Matches predictor.py len(history) < 10
    retrainIntervalTicks: 4,   // Continuous online GP re-fit cadence
    maxTrainRows: 48,          // Bounded Cholesky window for sub-ms inference
    hitLatencyBaseMs: 3.6,     // Redis in-memory hit latency
    missLatencyBaseMs: 54.0,   // Synchronous MongoDB round-trip + serialization
    hitEnergyMwh: 0.008,       // In-memory Redis lookup cost
    missEnergyMwh: 0.095,      // Synchronous DB query + blocked socket hold cost
    prefetchEnergyMwh: 0.038   // Non-blocking async background warm cost
  };

  function sigmoid(z) {
    if (z > 20) return 1;
    if (z < -20) return 0;
    return 1 / (1 + Math.exp(-z));
  }

  /**
   * Seeded deterministic PRNG (Mulberry32) so benchmarks are reproducible
   */
  function createRng(seed) {
    let a = seed >>> 0;
    return function next() {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Least-Recently-Used Cache with TTL expiration modeling Redis `allkeys-lru`
   */
  class LRUCache {
    constructor(capacity, ttlTicks = SIM_CONSTANTS.ttlTicks) {
      this.capacity = capacity;
      this.ttlTicks = ttlTicks;
      this.entries = new Map(); // id -> { prefetched, usedAfterPrefetch, insertedAt }
      this.wastedPrefetches = 0;
      this.usefulPrefetches = 0;
    }

    purgeExpired(currentTick) {
      for (const [key, meta] of this.entries.entries()) {
        if (currentTick - meta.insertedAt > this.ttlTicks) {
          if (meta.prefetched && !meta.usedAfterPrefetch) {
            this.wastedPrefetches += 1;
          }
          this.entries.delete(key);
        }
      }
    }

    has(id, currentTick) {
      if (!this.entries.has(id)) return false;
      const meta = this.entries.get(id);
      if (currentTick - meta.insertedAt > this.ttlTicks) {
        if (meta.prefetched && !meta.usedAfterPrefetch) {
          this.wastedPrefetches += 1;
        }
        this.entries.delete(id);
        return false;
      }
      return true;
    }

    get(id, currentTick) {
      if (!this.has(id, currentTick)) return false;
      const meta = this.entries.get(id);
      if (meta.prefetched && !meta.usedAfterPrefetch) {
        meta.usedAfterPrefetch = true;
        this.usefulPrefetches += 1;
      }
      meta.insertedAt = currentTick;
      this.entries.delete(id);
      this.entries.set(id, meta);
      return true;
    }

    set(id, currentTick, prefetched = false) {
      this.purgeExpired(currentTick);
      if (this.entries.has(id)) {
        const existing = this.entries.get(id);
        existing.insertedAt = currentTick;
        this.entries.delete(id);
        this.entries.set(id, existing);
        return;
      }
      if (this.entries.size >= this.capacity) {
        const oldestKey = this.entries.keys().next().value;
        const oldestMeta = this.entries.get(oldestKey);
        if (oldestMeta && oldestMeta.prefetched && !oldestMeta.usedAfterPrefetch) {
          this.wastedPrefetches += 1;
        }
        this.entries.delete(oldestKey);
      }
      this.entries.set(id, { prefetched, usedAfterPrefetch: false, insertedAt: currentTick });
    }

    keys(currentTick) {
      this.purgeExpired(currentTick);
      return Array.from(this.entries.keys());
    }
  }

  /**
   * Pure JS Gaussian Process with RBF Kernel & Cholesky Factorization
   * Uses centered latent targets so sigmoid(0) = 0.5 neutral uncertainty prior
   */
  class GaussianProcessSurrogate {
    constructor(lengthScale = 0.75, signalVar = 1.0, noiseVar = 0.08) {
      this.lengthScale = lengthScale;
      this.signalVar = signalVar;
      this.noiseVar = noiseVar;
      this.mean = null;
      this.std = null;
      this.trainX = null;
      this.trainY = null;
      this.L = null;
      this.alpha = null;
    }

    rbfKernel(a, b) {
      let sqDist = 0;
      for (let d = 0; d < a.length; d++) {
        const diff = a[d] - b[d];
        sqDist += diff * diff;
      }
      return this.signalVar * Math.exp(-sqDist / (2 * this.lengthScale * this.lengthScale));
    }

    normalizeMatrix(rows) {
      const n = rows.length;
      const dims = rows[0].length;
      const mean = new Array(dims).fill(0);
      const std = new Array(dims).fill(0);

      for (let i = 0; i < n; i++) {
        for (let d = 0; d < dims; d++) mean[d] += rows[i][d];
      }
      for (let d = 0; d < dims; d++) mean[d] /= n;

      for (let i = 0; i < n; i++) {
        for (let d = 0; d < dims; d++) {
          const diff = rows[i][d] - mean[d];
          std[d] += diff * diff;
        }
      }
      for (let d = 0; d < dims; d++) {
        std[d] = Math.sqrt(std[d] / n) + 1e-8;
      }

      const norm = rows.map((row) =>
        row.map((val, d) => (val - mean[d]) / std[d])
      );
      return { norm, mean, std };
    }

    normalizeVector(vec) {
      return vec.map((val, d) => (val - this.mean[d]) / this.std[d]);
    }

    choleskyDecompose(A) {
      const n = A.length;
      const L = Array.from({ length: n }, () => new Array(n).fill(0));
      for (let i = 0; i < n; i++) {
        for (let j = 0; j <= i; j++) {
          let sum = A[i][j];
          for (let k = 0; k < j; k++) sum -= L[i][k] * L[j][k];
          if (i === j) {
            if (sum <= 1e-10) sum = 1e-10;
            L[i][j] = Math.sqrt(sum);
          } else {
            L[i][j] = sum / L[j][j];
          }
        }
      }
      return L;
    }

    solveLower(L, b) {
      const n = L.length;
      const x = new Array(n).fill(0);
      for (let i = 0; i < n; i++) {
        let sum = b[i];
        for (let k = 0; k < i; k++) sum -= L[i][k] * x[k];
        x[i] = sum / L[i][i];
      }
      return x;
    }

    solveUpperFromLowerTranspose(L, b) {
      const n = L.length;
      const x = new Array(n).fill(0);
      for (let i = n - 1; i >= 0; i--) {
        let sum = b[i];
        for (let k = i + 1; k < n; k++) sum -= L[k][i] * x[k];
        x[i] = sum / L[i][i];
      }
      return x;
    }

    fit(rawX, rawY) {
      if (!rawX || rawX.length < 3) return false;
      const { norm, mean, std } = this.normalizeMatrix(rawX);
      this.mean = mean;
      this.std = std;
      this.trainX = norm;
      this.trainY = rawY.slice();

      const n = norm.length;
      const K = Array.from({ length: n }, () => new Array(n).fill(0));
      for (let i = 0; i < n; i++) {
        for (let j = 0; j <= i; j++) {
          const val = this.rbfKernel(norm[i], norm[j]) + (i === j ? this.noiseVar : 0);
          K[i][j] = val;
          K[j][i] = val;
        }
      }

      this.L = this.choleskyDecompose(K);
      const z = this.solveLower(this.L, this.trainY);
      this.alpha = this.solveUpperFromLowerTranspose(this.L, z);
      return true;
    }

    predict(featureVector, beta = 2.0) {
      if (!this.L || !this.trainX) {
        return { mean: 0, std: 0.72, probability: 0.5, ucb: 0.72 * Math.sqrt(beta) };
      }

      const xStar = this.normalizeVector(featureVector);
      const n = this.trainX.length;
      const kStar = new Array(n);
      let mean = 0;
      for (let i = 0; i < n; i++) {
        const kVal = this.rbfKernel(this.trainX[i], xStar);
        kStar[i] = kVal;
        mean += kVal * this.alpha[i];
      }

      const v = this.solveLower(this.L, kStar);
      let vNormSq = 0;
      for (let i = 0; i < n; i++) vNormSq += v[i] * v[i];
      const variance = Math.max(1e-5, this.signalVar - vNormSq);
      const std = Math.sqrt(variance);
      const probability = sigmoid(mean);
      const ucb = mean + Math.sqrt(beta) * std;

      return { mean, std, probability, ucb };
    }
  }

  /**
   * Full OptiCache Dual-Engine Simulation Session
   */
  class OptiCacheSimulation {
    constructor(options = {}) {
      this.scenario = options.scenario || 'focused';
      this.beta = options.beta ?? 2.0;
      this.threshold = options.threshold ?? 0.60;
      this.topK = options.topK ?? 2;
      this.seed = options.seed ?? 2026;
      this.reset();
    }

    reset() {
      this.rng = createRng(this.seed);
      this.tick = 0;
      this.shiftTick = null;
      this.history = []; // newest first
      this.gp = new GaussianProcessSurrogate();
      this.lastTrainTick = -999;

      // Equal 8-slot cache budget for both engines
      this.baselineCache = new LRUCache(SIM_CONSTANTS.cacheCapacity);
      this.optiCache = new LRUCache(SIM_CONSTANTS.cacheCapacity);

      // 10-resource structured working set (slightly exceeds 8-slot LRU to reveal thrashing)
      this.focusCluster = [
        'mat-01', 'mat-03', 'mat-06', 'mat-08', 'mat-11',
        'mat-13', 'mat-16', 'mat-18', 'mat-02', 'mat-17'
      ];
      this.chainIndex = 0;
      this.lastResource = null;
      this.lastPredictions = [];
      this.lastCandidates = [];
      this.logs = [];

      this.metrics = {
        totalRequests: 0,
        baselineHits: 0,
        baselineMisses: 0,
        baselineLatencyTotal: 0,
        baselineEnergyMwh: 0,
        optiHits: 0,
        optiMisses: 0,
        optiLatencyTotal: 0,
        optiEnergyMwh: 0,
        prefetchCount: 0,
        timeline: []
      };

      this.lastCandidates = CATALOG.map((item) => ({
        resource: item,
        seen: false,
        features: [1.0, 0.0, 14 / 24, 1.0],
        mean: 0,
        std: 0.72,
        probability: 0.5,
        ucb: 0.72 * Math.sqrt(this.beta),
        inOptiCache: false,
        prefetchedNow: false
      }));
    }

    setConfig({ scenario, beta, threshold, topK }) {
      if (scenario && scenario !== this.scenario) {
        this.scenario = scenario;
      }
      if (typeof beta === 'number') this.beta = beta;
      if (typeof threshold === 'number') this.threshold = threshold;
      if (typeof topK === 'number') this.topK = topK;
      this.refreshSurrogateEvaluation();
    }

    triggerPatternDrift() {
      this.shiftTick = this.tick;
      this.focusCluster = [
        'mat-04', 'mat-05', 'mat-09', 'mat-12', 'mat-14',
        'mat-15', 'mat-19', 'mat-20', 'mat-07', 'mat-10'
      ];
      this.logs.unshift({
        tick: this.tick,
        type: 'prefetch',
        message: `⚡ Regime shift injected at t=${this.tick}: active working set migrated to high-index cluster`
      });
      this.trimLogs();
    }

    pickNextResource() {
      const ids = CATALOG.map((c) => c.id);

      if (this.scenario === 'focused') {
        // Structured session across 10 working-set resources (> 8-slot cache)
        if (this.rng() < 0.88) {
          const item = this.focusCluster[this.chainIndex % this.focusCluster.length];
          this.chainIndex += 1;
          return item;
        }
        return ids[Math.floor(this.rng() * ids.length)];
      }

      if (this.scenario === 'cyclical') {
        // 10-item deterministic pipeline loop (> 8-slot LRU -> pure LRU thrashing)
        const loop = this.shiftTick !== null
          ? ['mat-04', 'mat-05', 'mat-09', 'mat-10', 'mat-12', 'mat-14', 'mat-15', 'mat-19', 'mat-20', 'mat-07']
          : ['mat-01', 'mat-03', 'mat-06', 'mat-08', 'mat-11', 'mat-13', 'mat-16', 'mat-18', 'mat-02', 'mat-17'];
        const nextId = loop[this.chainIndex % loop.length];
        this.chainIndex += 1;
        return nextId;
      }

      if (this.scenario === 'burst') {
        // Alternating phase bursts across 2 clusters of 6 resources (12 total > 8-slot LRU)
        const phase = Math.floor(this.tick / 18) % 2;
        const hotSet = this.shiftTick !== null
          ? (phase === 0 ? ['mat-04', 'mat-05', 'mat-12', 'mat-14', 'mat-19', 'mat-20'] : ['mat-07', 'mat-09', 'mat-10', 'mat-15', 'mat-03', 'mat-01'])
          : (phase === 0 ? ['mat-01', 'mat-02', 'mat-03', 'mat-06', 'mat-08', 'mat-10'] : ['mat-11', 'mat-13', 'mat-15', 'mat-16', 'mat-17', 'mat-18']);
        if (this.rng() < 0.90) {
          const id = hotSet[this.chainIndex % hotSet.length];
          this.chainIndex += 1;
          return id;
        }
        return ids[Math.floor(this.rng() * ids.length)];
      }

      // 'random' stress-test: i.i.d. uniform draws across all 20 materials
      return ids[Math.floor(this.rng() * ids.length)];
    }

    /**
     * Exact match to predictor.py `extract_features_for_resource`
     * Features: [time_since_last, frequency_normalized, time_of_day, sequence_position]
     */
    extractFeatures(resourceId, historySubset, currentTick) {
      if (historySubset.length === 0) {
        const hour = (10 + Math.floor(currentTick / 8)) % 24;
        return [1.0, 0.0, hour / 24.0, 1.0];
      }

      const matches = historySubset.filter((log) => log.resourceId === resourceId);
      const hour = (10 + Math.floor(currentTick / 8)) % 24;
      const timeOfDay = hour / 24.0;

      if (matches.length === 0) {
        return [1.0, 0.0, timeOfDay, 1.0];
      }

      // 1. Time since last access normalized to local working-set horizon
      const ticksSince = Math.max(0, currentTick - matches[0].tick);
      const timeSinceLast = Math.min(ticksSince / 16.0, 1.0);

      // 2. Access frequency normalized (capped at 10)
      const frequencyNorm = Math.min(matches.length / 10.0, 1.0);

      // 3. Sequence position (recency rank: 1.0 = most recent, 0.0 = oldest in history)
      const pos = historySubset.findIndex((log) => log.resourceId === resourceId);
      const seqPos = pos >= 0 ? 1.0 - pos / historySubset.length : 0.0;

      return [timeSinceLast, frequencyNorm, timeOfDay, seqPos];
    }

    /**
     * Trains GP surrogate using sliding window over historical access logs
     * Uses centered latent targets (+1.45 positive, -0.95 negative) so sigmoid(0) = 0.50
     */
    trainSurrogate() {
      if (this.history.length < SIM_CONSTANTS.minTrainSamples) {
        return false;
      }

      const X = [];
      const y = [];

      for (let i = 0; i < this.history.length - 1 && X.length < SIM_CONSTANTS.maxTrainRows; i++) {
        const targetLog = this.history[i];
        const prevSlice = this.history.slice(i + 1);
        const uniquePrior = Array.from(new Set(prevSlice.map((l) => l.resourceId)));

        if (!uniquePrior.includes(targetLog.resourceId)) continue;

        const negCandidates = uniquePrior.filter((id) => id !== targetLog.resourceId).slice(0, 3);
        const batchIds = [targetLog.resourceId, ...negCandidates];

        for (const cid of batchIds) {
          const feats = this.extractFeatures(cid, prevSlice, targetLog.tick);
          const label = cid === targetLog.resourceId ? 1.45 : -0.95;
          X.push(feats);
          y.push(label);
        }
      }

      if (X.length < 6) return false;
      const fitted = this.gp.fit(X, y);
      if (fitted) this.lastTrainTick = this.tick;
      return fitted;
    }

    refreshSurrogateEvaluation() {
      const seenSet = new Set(this.history.map((h) => h.resourceId));
      this.lastCandidates = CATALOG.map((item) => {
        const features = this.extractFeatures(item.id, this.history, this.tick);
        const seen = seenSet.has(item.id);
        const pred = seen
          ? this.gp.predict(features, this.beta)
          : { mean: -0.6, std: 0.92, probability: 0.35, ucb: -0.6 + Math.sqrt(this.beta) * 0.92 };

        return {
          resource: item,
          seen,
          features,
          mean: pred.mean,
          std: pred.std,
          probability: pred.probability,
          ucb: pred.ucb,
          inOptiCache: this.optiCache.has(item.id, this.tick),
          prefetchedNow: false
        };
      });
    }

    step() {
      this.tick += 1;
      const resourceId = this.pickNextResource();
      const item = CATALOG.find((c) => c.id === resourceId);
      this.lastResource = resourceId;

      // 1. Evaluate Baseline Reactive LRU
      const baseHit = this.baselineCache.get(resourceId, this.tick);
      const baseLat = baseHit
        ? SIM_CONSTANTS.hitLatencyBaseMs + this.rng() * 2.2
        : SIM_CONSTANTS.missLatencyBaseMs + this.rng() * 16.0;
      const baseEnergy = baseHit ? SIM_CONSTANTS.hitEnergyMwh : SIM_CONSTANTS.missEnergyMwh;
      if (!baseHit) this.baselineCache.set(resourceId, this.tick, false);

      // 2. Evaluate OptiCache Predictive Cache
      const optiHit = this.optiCache.get(resourceId, this.tick);
      const optiLat = optiHit
        ? SIM_CONSTANTS.hitLatencyBaseMs + this.rng() * 2.2
        : SIM_CONSTANTS.missLatencyBaseMs + this.rng() * 16.0;
      let optiEnergy = optiHit ? SIM_CONSTANTS.hitEnergyMwh : SIM_CONSTANTS.missEnergyMwh;
      if (!optiHit) this.optiCache.set(resourceId, this.tick, false);

      // 3. Tracker middleware logs access (newest first)
      this.history.unshift({
        tick: this.tick,
        resourceId,
        category: item.category,
        cacheHit: optiHit,
        responseTime: optiLat
      });
      if (this.history.length > 100) this.history.pop();

      // 4. Periodic GP retraining
      let justTrained = false;
      if (
        this.history.length >= SIM_CONSTANTS.minTrainSamples &&
        (this.gp.L === null || this.tick - this.lastTrainTick >= SIM_CONSTANTS.retrainIntervalTicks)
      ) {
        justTrained = this.trainSurrogate();
      }

      // 5. Evaluate GP posterior & UCB across observed candidates not currently in Redis
      this.refreshSurrogateEvaluation();

      const eligible = this.lastCandidates
        .filter((c) => c.seen && c.resource.id !== resourceId && !c.inOptiCache)
        .slice()
        .sort((a, b) => b.ucb - a.ucb);

      const selected = [];
      if (this.gp.L !== null) {
        for (const cand of eligible) {
          if (selected.length >= this.topK) break;
          if (cand.probability >= this.threshold) {
            selected.push(cand);
          }
        }
      }

      // 6. Asynchronous Redis pre-warming (mirrors prefetchTrigger.js)
      const prefetchedNowIds = [];
      for (const pred of selected) {
        if (!this.optiCache.has(pred.resource.id, this.tick)) {
          this.optiCache.set(pred.resource.id, this.tick, true);
          this.metrics.prefetchCount += 1;
          optiEnergy += SIM_CONSTANTS.prefetchEnergyMwh;
          pred.prefetchedNow = true;
          pred.inOptiCache = true;
          prefetchedNowIds.push(`${pred.resource.id} (p=${pred.probability.toFixed(2)})`);
        }
      }
      this.lastPredictions = selected;

      // 7. Update cumulative telemetry
      const m = this.metrics;
      m.totalRequests += 1;
      if (baseHit) m.baselineHits += 1;
      else m.baselineMisses += 1;
      m.baselineLatencyTotal += baseLat;
      m.baselineEnergyMwh += baseEnergy;

      if (optiHit) m.optiHits += 1;
      else m.optiMisses += 1;
      m.optiLatencyTotal += optiLat;
      m.optiEnergyMwh += optiEnergy;

      m.timeline.push({
        tick: this.tick,
        baseHitRate: (m.baselineHits / m.totalRequests) * 100,
        optiHitRate: (m.optiHits / m.totalRequests) * 100,
        baseAvgLat: m.baselineLatencyTotal / m.totalRequests,
        optiAvgLat: m.optiLatencyTotal / m.totalRequests
      });
      if (m.timeline.length > 80) m.timeline.shift();

      // 8. Event log
      this.logs.unshift({
        tick: this.tick,
        type: optiHit ? 'hit' : 'miss',
        message: `[t=${String(this.tick).padStart(2, '0')}] GET /api/materials/${resourceId} → ${optiHit ? 'REDIS HIT' : 'MONGO MISS'} (${optiLat.toFixed(1)}ms | LRU=${baseHit ? 'HIT' : 'MISS'})`
      });

      if (justTrained) {
        this.logs.unshift({
          tick: this.tick,
          type: 'prefetch',
          message: `🧠 SingleTaskGP refitted on ${Math.min(this.history.length, SIM_CONSTANTS.maxTrainRows)} behavioral samples`
        });
      }

      if (prefetchedNowIds.length > 0) {
        this.logs.unshift({
          tick: this.tick,
          type: 'prefetch',
          message: `🔮 Prefetched: ${prefetchedNowIds.join(', ')}`
        });
      }
      this.trimLogs();

      return this.getSnapshot();
    }

    runBatch(steps = 50) {
      let snap = null;
      for (let i = 0; i < steps; i++) snap = this.step();
      return snap;
    }

    trimLogs() {
      if (this.logs.length > 40) this.logs.length = 40;
    }

    getSnapshot() {
      const m = this.metrics;
      const total = Math.max(1, m.totalRequests);
      const baseHitRate = (m.baselineHits / total) * 100;
      const optiHitRate = (m.optiHits / total) * 100;
      const baseAvgLat = m.baselineLatencyTotal / total;
      const optiAvgLat = m.optiLatencyTotal / total;
      const missesPrevented = Math.max(0, m.baselineMisses - m.optiMisses);
      const energyDeltaPct =
        m.baselineEnergyMwh > 0
          ? ((m.baselineEnergyMwh - m.optiEnergyMwh) / m.baselineEnergyMwh) * 100
          : 0;
      const prefetchPrecision =
        m.prefetchCount > 0
          ? (this.optiCache.usefulPrefetches / m.prefetchCount) * 100
          : 0;

      return {
        tick: this.tick,
        modelTrained: this.gp.L !== null,
        lastResource: this.lastResource,
        baseHitRate,
        optiHitRate,
        hitRateDelta: optiHitRate - baseHitRate,
        baseAvgLat,
        optiAvgLat,
        latencyDeltaPct: baseAvgLat > 0 ? ((baseAvgLat - optiAvgLat) / baseAvgLat) * 100 : 0,
        missesPrevented,
        baselineMisses: m.baselineMisses,
        optiMisses: m.optiMisses,
        baselineEnergyMwh: m.baselineEnergyMwh,
        optiEnergyMwh: m.optiEnergyMwh,
        energySavedMwh: m.baselineEnergyMwh - m.optiEnergyMwh,
        energyDeltaPct,
        prefetchCount: m.prefetchCount,
        usefulPrefetches: this.optiCache.usefulPrefetches,
        wastedPrefetches: this.optiCache.wastedPrefetches,
        prefetchPrecision,
        optiCacheKeys: this.optiCache.keys(this.tick),
        baselineCacheKeys: this.baselineCache.keys(this.tick),
        candidates: this.lastCandidates,
        predictions: this.lastPredictions,
        timeline: m.timeline,
        logs: this.logs
      };
    }
  }

  return {
    CATALOG,
    SIM_CONSTANTS,
    LRUCache,
    GaussianProcessSurrogate,
    OptiCacheSimulation,
    sigmoid
  };
});

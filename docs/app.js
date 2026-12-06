/**
 * OptiCache Observatory — HEC Paris Template Controller & HiDPI Visualizers
 */
(function () {
  'use strict';

  const { OptiCacheSimulation } = window.OptiCacheSim;

  const sim = new OptiCacheSimulation({
    scenario: 'focused',
    beta: 2.0,
    threshold: 0.60,
    topK: 2
  });
  sim.runBatch(35);

  const ARCH_NODES = {
    tracker: {
      file: 'node-api/middleware/tracker.js · node-api/models/AccessLog.js',
      title: 'Non-Blocking Request Telemetry Interceptor',
      summary:
        'Intercepts Express responses on /api/materials by wrapping res.send. Parses the resource ID cleanly from route params or path, measures exact millisecond latency, and persists userId, sessionId, endpointId, resourceId, cacheHit, and responseTime into MongoDB inside setImmediate().',
      endpoints: 'Headers: x-user-id, x-session-id · Schema: AccessLog (indexed on userId + timestamp)',
      code: `// node-api/middleware/tracker.js — asynchronous non-blocking telemetry
res.send = function (data) {
  const responseTime = Date.now() - startTime;
  const resourceId = extractResourceId(req);
  setImmediate(async () => {
    await AccessLog.create({
      userId, sessionId,
      endpointId: \`\${req.method}:\${req.path}\`,
      resourceId,
      cacheHit: req.cacheHit || false,
      responseTime
    });
  });
  originalSend.call(this, data);
};`
    },
    api: {
      file: 'node-api/server.js · node-api/routes/data.js · node-api/config/redis.js',
      title: 'Express API & Redis Look-Aside Cache',
      summary:
        'Serves catalog queries via Redis look-aside caching with configurable CACHE_TTL (default 3600s) and LRU eviction (maxmemory 256mb, allkeys-lru in docker-compose.yml). Validates ObjectIds cleanly and invalidates collection/category caches on POST.',
      endpoints: 'GET /health · GET /api/materials · GET /api/materials/category/:category · GET /api/materials/:id · GET /api/stats',
      code: `// node-api/routes/data.js — Redis look-aside read path
const cached = await redisClient.get(cacheKey);
if (cached) {
  req.cacheHit = true;
  return res.json({ success: true, source: 'cache', data: JSON.parse(cached) });
}
const material = await Material.findById(id).lean();
await redisClient.setEx(cacheKey, cacheTtl, JSON.stringify(material));
req.cacheHit = false;`
    },
    prefetch: {
      file: 'node-api/middleware/prefetchTrigger.js',
      title: 'Asynchronous Confidence-Gated Cache Pre-Warmer',
      summary:
        'Executes in setImmediate() on GET requests with a strict 2000ms axios timeout. Queries POST /predict, filters out predictions below PREFETCH_THRESHOLD (0.6 default), verifies whether each predicted key is absent from Redis, and hydrates missing predictions from MongoDB.',
      endpoints: 'Calls POST ${ML_ENGINE_URL}/predict (timeout: 2000ms) -> redisClient.setEx(material:{id})',
      code: `// node-api/middleware/prefetchTrigger.js — threshold-gated warming
const minProb = parseFloat(process.env.PREFETCH_THRESHOLD || '0.6');
const response = await axios.post(\`\${mlEngineUrl}/predict\`, {
  user_id: userId, session_id: sessionId, current_resource: currentResource
}, { timeout: 2000 });

for (const prediction of (response.data.predictions || [])) {
  if (prediction.probability < minProb) continue;
  const cacheKey = \`material:\${prediction.resource_id}\`;
  if (!(await redisClient.get(cacheKey))) {
    const material = await Material.findById(prediction.resource_id).lean();
    if (material) await redisClient.setEx(cacheKey, cacheTtl, JSON.stringify(material));
  }
}`
    },
    ml: {
      file: 'ml-engine/app.py · ml-engine/engine/predictor.py · ml-engine/engine/bayesian_optimizer.py',
      title: 'FastAPI + BoTorch Gaussian Process Inference Engine',
      summary:
        'Extracts a 4-dimensional behavioral tensor [time_since_last, frequency, time_of_day, sequence_position], persists raw feature normalization stats for inference, fits float64 SingleTaskGP via ExactMarginalLogLikelihood, and ranks candidates via Upper Confidence Bound.',
      endpoints: 'GET /health · POST /predict · POST /train/{user_id} · GET /stats/{user_id}',
      code: `# ml-engine/engine/bayesian_optimizer.py — Gaussian Process & UCB
self.x_mean = raw_x.mean(dim=0)
self.x_std = raw_x.std(dim=0) + 1e-8
self.train_x = (raw_x - self.x_mean) / self.x_std

self.model = SingleTaskGP(self.train_x, self.train_y)
fit_gpytorch_mll(ExactMarginalLogLikelihood(self.model.likelihood, self.model))

posterior = self.model.posterior((x_test - self.x_mean) / self.x_std)
probability = torch.sigmoid(posterior.mean).item()`
    },
    db: {
      file: 'node-api/models/Material.js · node-api/models/AccessLog.js · node-api/config/database.js',
      title: 'MongoDB Persistent Catalog & Behavioral Telemetry Store',
      summary:
        'Stores indexed Material documents (category + name compound index) alongside high-throughput AccessLog records (compound indexes on userId + timestamp and sessionId + timestamp) across a 72-hour training lookback window.',
      endpoints: 'MongoDB 7.0 (port 27017) · Database: opticache · Collections: materials, accesslogs',
      code: `// node-api/models/AccessLog.js — indexed behavioral schema
accessLogSchema.index({ userId: 1, timestamp: -1 });
accessLogSchema.index({ sessionId: 1, timestamp: -1 });

// ml-engine/engine/predictor.py — 72h training window query
history = list(self.access_logs.find({
  'userId': user_id,
  'timestamp': {'$gte': cutoff_time}
}).sort('timestamp', -1).limit(100))`
    }
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function setupHiDPICanvas(canvas) {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(300, Math.round(rect.width));
    const height = Math.max(160, Math.round(rect.height));
    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, width, height };
  }

  // ------------------------------------------------------------------------
  // 1. Hero Atmospheric Horizon Waves (Calm, HEC-inspired open landscape)
  // ------------------------------------------------------------------------
  let heroPhase = 0;
  function renderHeroHorizon() {
    const canvas = $('#hero-horizon-canvas');
    if (!canvas) return;
    const { ctx, width, height } = setupHiDPICanvas(canvas);

    ctx.clearRect(0, 0, width, height);

    const layers = [
      { amp: 24, freq: 4.5, speed: 0.55, yBase: height * 0.62, fill: 'rgba(255, 255, 255, 0.06)' },
      { amp: 18, freq: 6.2, speed: -0.4, yBase: height * 0.72, fill: 'rgba(153, 234, 236, 0.09)' },
      { amp: 14, freq: 8.5, speed: 0.75, yBase: height * 0.82, fill: 'rgba(3, 29, 53, 0.35)' }
    ];

    layers.forEach((layer) => {
      ctx.beginPath();
      for (let i = 0; i <= 64; i++) {
        const t = i / 64;
        const x = t * width;
        const y =
          layer.yBase +
          Math.sin(t * layer.freq + heroPhase * layer.speed) * layer.amp +
          Math.cos(t * layer.freq * 0.6 - heroPhase * 0.3) * (layer.amp * 0.4);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.lineTo(width, height);
      ctx.lineTo(0, height);
      ctx.closePath();
      ctx.fillStyle = layer.fill;
      ctx.fill();
    });

    heroPhase += 0.018;
    requestAnimationFrame(renderHeroHorizon);
  }

  // ------------------------------------------------------------------------
  // 2. Observatory GP Posterior & UCB Canvas
  // ------------------------------------------------------------------------
  let hoveredIdx = -1;

  function renderGPChart(snap) {
    const canvas = $('#gp-canvas');
    if (!canvas) return;
    const { ctx, width, height } = setupHiDPICanvas(canvas);

    const pad = { top: 22, right: 18, bottom: 36, left: 44 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const cands = snap.candidates;
    const n = cands.length;

    ctx.clearRect(0, 0, width, height);

    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const pVal of [0.2, 0.4, 0.6, 0.8, 1.0]) {
      const y = pad.top + (1 - pVal) * plotH;
      ctx.strokeStyle = '#e5eef8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + plotW, y);
      ctx.stroke();
      ctx.fillStyle = '#5a6778';
      ctx.fillText(pVal.toFixed(1), pad.left - 8, y);
    }

    const xFor = (i) => pad.left + (i / Math.max(1, n - 1)) * plotW;
    const yForProb = (p) => pad.top + (1 - Math.max(0, Math.min(1, p))) * plotH;
    const yForUcb = (u) => {
      const norm = Math.max(0.03, Math.min(0.98, (u + 1.0) / 3.6));
      return pad.top + (1 - norm) * plotH;
    };

    // ±2σ confidence band
    ctx.beginPath();
    cands.forEach((c, i) => {
      const upper = Math.min(0.99, c.probability + c.std * 0.18);
      const x = xFor(i);
      const y = yForProb(upper);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    for (let i = n - 1; i >= 0; i--) {
      const c = cands[i];
      const lower = Math.max(0.01, c.probability - c.std * 0.18);
      ctx.lineTo(xFor(i), yForProb(lower));
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(5, 170, 187, 0.18)';
    ctx.fill();

    // Threshold gate line τ
    const threshY = yForProb(sim.threshold);
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = '#c8102e';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(pad.left, threshY);
    ctx.lineTo(pad.left + plotW, threshY);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#c8102e';
    ctx.textAlign = 'left';
    ctx.fillText(`τ=${sim.threshold.toFixed(2)}`, pad.left + 6, threshY - 9);

    // UCB Acquisition Curve
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    cands.forEach((c, i) => {
      const x = xFor(i);
      const y = yForUcb(c.ucb);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#ce9f4e';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();

    // Posterior Probability Curve
    ctx.beginPath();
    cands.forEach((c, i) => {
      const x = xFor(i);
      const y = yForProb(c.probability);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#003a70';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    cands.forEach((c, i) => {
      const x = xFor(i);
      const y = yForProb(c.probability);

      if (i % 2 === 0 || i === hoveredIdx) {
        ctx.fillStyle = i === hoveredIdx ? '#003a70' : '#5a6778';
        ctx.fillText(c.resource.id.replace('mat-', 'M'), x, pad.top + plotH + 10);
      }

      if (c.resource.id === snap.lastResource) {
        ctx.save();
        ctx.strokeStyle = 'rgba(0, 58, 112, 0.22)';
        ctx.beginPath();
        ctx.moveTo(x, pad.top);
        ctx.lineTo(x, pad.top + plotH);
        ctx.stroke();
        ctx.restore();
      }

      ctx.beginPath();
      const radius = c.prefetchedNow ? 6 : (i === hoveredIdx ? 5.5 : 3.5);
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = c.prefetchedNow ? '#c8102e' : (c.inOptiCache ? '#0e7c66' : '#003a70');
      ctx.fill();

      if (c.prefetchedNow || i === hoveredIdx) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#99eaec';
        ctx.stroke();
      }
    });

    if (hoveredIdx >= 0 && hoveredIdx < n) {
      const c = cands[hoveredIdx];
      const text = `${c.resource.id} · ${c.resource.name} | P=${c.probability.toFixed(2)} | σ=${c.std.toFixed(2)} | UCB=${c.ucb.toFixed(2)}`;
      ctx.font = '11px "JetBrains Mono", monospace';
      const tw = ctx.measureText(text).width + 16;
      const bx = Math.min(width - tw - 8, Math.max(pad.left, xFor(hoveredIdx) - tw / 2));
      const by = 4;
      ctx.fillStyle = '#031d35';
      ctx.fillRect(bx, by, tw, 20);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + 8, by + 10);
    }
  }

  // ------------------------------------------------------------------------
  // 3. Hit-Rate Trajectory Chart
  // ------------------------------------------------------------------------
  function renderTrajectoryChart(snap) {
    const canvas = $('#trajectory-canvas');
    if (!canvas) return;
    const { ctx, width, height } = setupHiDPICanvas(canvas);

    const pad = { top: 22, right: 20, bottom: 36, left: 44 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    ctx.clearRect(0, 0, width, height);

    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const pct of [0, 25, 50, 75, 100]) {
      const y = pad.top + (1 - pct / 100) * plotH;
      ctx.strokeStyle = '#e5eef8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + plotW, y);
      ctx.stroke();
      ctx.fillStyle = '#5a6778';
      ctx.fillText(`${pct}%`, pad.left - 8, y);
    }

    const tl = snap.timeline;
    if (tl.length < 2) return;

    const xFor = (idx) => pad.left + (idx / (tl.length - 1)) * plotW;
    const yFor = (val) => pad.top + (1 - Math.max(0, Math.min(100, val)) / 100) * plotH;

    ctx.beginPath();
    tl.forEach((pt, idx) => {
      const x = xFor(idx);
      const y = yFor(pt.optiHitRate);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.lineTo(xFor(tl.length - 1), pad.top + plotH);
    ctx.lineTo(xFor(0), pad.top + plotH);
    ctx.closePath();
    ctx.fillStyle = 'rgba(0, 58, 112, 0.1)';
    ctx.fill();

    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    tl.forEach((pt, idx) => {
      const x = xFor(idx);
      const y = yFor(pt.baseHitRate);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    ctx.beginPath();
    tl.forEach((pt, idx) => {
      const x = xFor(idx);
      const y = yFor(pt.optiHitRate);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#003a70';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    ctx.fillStyle = '#5a6778';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(`t=${tl[0].tick}`, pad.left, pad.top + plotH + 10);
    ctx.fillText(`t=${tl[tl.length - 1].tick}`, pad.left + plotW - 12, pad.top + plotH + 10);
  }

  // ------------------------------------------------------------------------
  // 4. Synchronize Simulator Snapshot -> DOM
  // ------------------------------------------------------------------------
  function updateDashboard(snap) {
    $('#kpi-opti-hit').textContent = `${snap.optiHitRate.toFixed(1)}%`;
    $('#kpi-opti-delta').textContent = `LRU Baseline: ${snap.baseHitRate.toFixed(1)}% (${snap.hitRateDelta >= 0 ? '+' : ''}${snap.hitRateDelta.toFixed(1)} pts)`;

    $('#kpi-latency').textContent = `${snap.optiAvgLat.toFixed(1)} ms`;
    $('#kpi-lat-delta').textContent = `LRU: ${snap.baseAvgLat.toFixed(1)} ms (${snap.latencyDeltaPct >= 0 ? '-' : '+'}${Math.abs(snap.latencyDeltaPct).toFixed(1)}%)`;

    $('#kpi-misses-saved').textContent = `${snap.missesPrevented}`;
    $('#kpi-misses-sub').textContent = `LRU ${snap.baselineMisses} vs Opti ${snap.optiMisses} misses`;

    const energyEl = $('#kpi-energy');
    energyEl.textContent = `${snap.energyDeltaPct >= 0 ? '-' : '+'}${Math.abs(snap.energyDeltaPct).toFixed(1)}%`;
    energyEl.classList.toggle('kpi-cell__value--emerald', snap.energyDeltaPct >= 0);
    energyEl.classList.toggle('kpi-cell__value--crimson', snap.energyDeltaPct < 0);
    $('#kpi-energy-sub').textContent = `${snap.energySavedMwh >= 0 ? 'Saved' : 'Overhead'} ${Math.abs(snap.energySavedMwh).toFixed(2)} mWh`;

    $('#kpi-precision').textContent = snap.prefetchCount > 0 ? `${snap.prefetchPrecision.toFixed(0)}%` : '—';
    $('#kpi-precision-sub').textContent = `${snap.usefulPrefetches} hits / ${snap.prefetchCount} warmed (${snap.wastedPrefetches} evicted)`;

    const statusEl = $('#sim-status-note');
    if (statusEl) {
      statusEl.textContent = `t=${snap.tick} requests · GP ${snap.modelTrained ? 'trained' : 'warming up'} · Equal 8-slot cache`;
    }

    const tealEl = $('#teal-live-stat');
    if (tealEl) {
      tealEl.textContent = `Live Session: ${snap.hitRateDelta >= 0 ? '+' : ''}${snap.hitRateDelta.toFixed(1)} pts hit gain · ${snap.energyDeltaPct >= 0 ? `${snap.energyDeltaPct.toFixed(1)}% energy saved` : `${Math.abs(snap.energyDeltaPct).toFixed(1)}% noise overhead`}`;
    }

    const tbody = $('#feature-tbody');
    if (tbody) {
      const sorted = snap.candidates.slice().sort((a, b) => b.ucb - a.ucb);
      tbody.innerHTML = sorted
        .map((c) => {
          const rowCls = c.prefetchedNow
            ? 'is-prefetched'
            : c.resource.id === snap.lastResource
            ? 'is-last-hit'
            : '';
          let statusTag = '<span class="tag tag--cold">COLD</span>';
          if (c.prefetchedNow) {
            statusTag = '<span class="tag tag--prefetch">PREFETCHED</span>';
          } else if (c.inOptiCache) {
            statusTag = '<span class="tag tag--warm">IN REDIS</span>';
          }
          return `
            <tr class="${rowCls}">
              <td>${c.resource.id}</td>
              <td>${c.resource.name}</td>
              <td>[${c.features.map((v) => v.toFixed(2)).join(', ')}]</td>
              <td>${c.probability.toFixed(3)}</td>
              <td>${c.ucb.toFixed(2)}</td>
              <td>${statusTag}</td>
            </tr>`;
        })
        .join('');
    }

    const logContainer = $('#stream-log');
    if (logContainer) {
      logContainer.innerHTML = snap.logs
        .map((l) => `<div class="log-entry log-entry--${l.type}">${l.message}</div>`)
        .join('');
    }

    renderGPChart(snap);
    renderTrajectoryChart(snap);
  }

  // ------------------------------------------------------------------------
  // 5. Event Bindings
  // ------------------------------------------------------------------------
  function bindObservatoryControls() {
    const scenarioEl = $('#ctrl-scenario');
    const betaEl = $('#ctrl-beta');
    const thresholdEl = $('#ctrl-threshold');
    const topkEl = $('#ctrl-topk');

    scenarioEl.addEventListener('change', () => {
      sim.scenario = scenarioEl.value;
      sim.reset();
      updateDashboard(sim.runBatch(35));
    });

    betaEl.addEventListener('input', () => {
      const val = parseFloat(betaEl.value);
      $('#val-beta').textContent = val.toFixed(1);
      sim.setConfig({ beta: val });
      updateDashboard(sim.getSnapshot());
    });

    thresholdEl.addEventListener('input', () => {
      const val = parseFloat(thresholdEl.value);
      $('#val-threshold').textContent = val.toFixed(2);
      sim.setConfig({ threshold: val });
      updateDashboard(sim.getSnapshot());
    });

    topkEl.addEventListener('change', () => {
      const val = parseInt(topkEl.value, 10);
      $('#val-topk').textContent = String(val);
      sim.setConfig({ topK: val });
      updateDashboard(sim.getSnapshot());
    });

    $('#btn-step').addEventListener('click', () => updateDashboard(sim.step()));
    $('#btn-batch').addEventListener('click', () => updateDashboard(sim.runBatch(50)));
    $('#btn-hero-benchmark').addEventListener('click', () => updateDashboard(sim.runBatch(50)));

    $('#btn-drift').addEventListener('click', () => {
      sim.triggerPatternDrift();
      updateDashboard(sim.runBatch(18));
    });

    $('#btn-reset').addEventListener('click', () => {
      sim.reset();
      updateDashboard(sim.runBatch(12));
    });

    const gpCanvas = $('#gp-canvas');
    gpCanvas.addEventListener('mousemove', (e) => {
      const rect = gpCanvas.getBoundingClientRect();
      const padLeft = 44;
      const padRight = 18;
      const relX = e.clientX - rect.left - padLeft;
      const plotW = rect.width - padLeft - padRight;
      if (relX < 0 || relX > plotW) {
        if (hoveredIdx !== -1) {
          hoveredIdx = -1;
          renderGPChart(sim.getSnapshot());
        }
        return;
      }
      const idx = Math.round((relX / plotW) * (sim.lastCandidates.length - 1));
      if (idx !== hoveredIdx) {
        hoveredIdx = idx;
        renderGPChart(sim.getSnapshot());
      }
    });

    gpCanvas.addEventListener('mouseleave', () => {
      hoveredIdx = -1;
      renderGPChart(sim.getSnapshot());
    });
  }

  function bindMonographTabs() {
    const buttons = $$('.tab-btn');
    const panels = $$('.monograph-panel');

    function activateTab(target) {
      buttons.forEach((b) => {
        const active = b.getAttribute('data-tab') === target;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      panels.forEach((p) => {
        p.classList.toggle('is-active', p.id === `tab-${target}`);
      });
    }

    buttons.forEach((btn) => {
      btn.addEventListener('click', () => activateTab(btn.getAttribute('data-tab')));
    });

    $$('[data-open-tab]').forEach((link) => {
      link.addEventListener('click', () => activateTab(link.getAttribute('data-open-tab')));
    });
  }

  function bindArchitectureInspector() {
    const nodes = $$('.event-item[data-node]');
    const fileEl = $('#insp-file');
    const titleEl = $('#insp-title');
    const summaryEl = $('#insp-summary');
    const endpointsEl = $('#insp-endpoints');
    const codeEl = $('#insp-code');

    function selectNode(key) {
      const data = ARCH_NODES[key];
      if (!data) return;
      nodes.forEach((n) => n.classList.toggle('is-selected', n.dataset.node === key));
      fileEl.textContent = data.file;
      titleEl.textContent = data.title;
      summaryEl.textContent = data.summary;
      endpointsEl.textContent = data.endpoints;
      codeEl.textContent = data.code;
    }

    nodes.forEach((node) => {
      node.addEventListener('click', () => selectNode(node.dataset.node));
    });
    selectNode('ml');
  }

  function bindMegaMenu() {
    const toggle = $('#menu-toggle');
    const drawer = $('#hec-megamenu');
    if (!toggle || !drawer) return;

    toggle.addEventListener('click', () => {
      const open = drawer.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', String(open));
    });

    $$('#hec-megamenu a').forEach((link) => {
      link.addEventListener('click', () => {
        drawer.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && drawer.classList.contains('is-open')) {
        drawer.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindMegaMenu();
    bindObservatoryControls();
    bindMonographTabs();
    bindArchitectureInspector();
    updateDashboard(sim.getSnapshot());
    requestAnimationFrame(renderHeroHorizon);

    window.addEventListener('resize', () => {
      const snap = sim.getSnapshot();
      renderGPChart(snap);
      renderTrajectoryChart(snap);
    });
  });
})();

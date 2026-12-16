/* ==========================================================================
   折页 (FOLD) · 多风格校园漫游引擎 (Multi-Style Campus Roam Mode)
   支持 4 套风格与专属漫游角色 + 氛围粒子 + 风格立牌：
   1. woolfelt · 🦊 小狐狸 + 飘雪 + 暖木立牌
   2. kawaii   · 🐱 小猫咪 + 樱花瓣 + 奶油草莓立牌
   3. anime    · 🎀 看板娘 + 星芒光粒 + 动漫气泡立牌
   4. minimal  · ✈️ 折纸小纸飞机（带飞行虚线轨迹）+ 轻风微粒 + 极简纸本标签
   ========================================================================== */

window.LUGUO_FOX_ROAM = (function () {
  const CAMPUS_MAP = window.LUGUO_CAMPUS_MAP;
  const WORLD_W = CAMPUS_MAP ? CAMPUS_MAP.WORLD_W : 2170;
  const WORLD_H = CAMPUS_MAP ? CAMPUS_MAP.WORLD_H : 1347;
  const TRIGGER_LANDMARK_R = 122;
  const TRIGGER_SPOT_R = 135;
  const MOVE_SPEED = 240;
  const CHAR_H = 88;

  let containerEl = null;
  let stageEl = null;
  let mapCanvas = null;
  let mctx = null;
  let worldEl = null;
  let overlayEl = null;
  let charCanvas = null;
  let fctx = null;
  let hudTitleEl = null;
  let hudProgEl = null;
  let pillsEl = null;
  let styleBarEl = null;
  let fxBtnEl = null;
  let bannerEl = null;

  let mounted = false;
  let running = false;
  let rafId = null;
  let assetsReady = false;
  let fxEnabled = true;
  let currentStyleId = 'woolfelt';
  let styleLoadToken = 0;

  let stageW = 0;
  let stageH = 0;
  let canvasDpr = 1;
  let lastWorldTransform = '';
  let lastMapRenderKey = '';
  let mapDirty = true;

  let zoom = 0.85;
  let userZoomScale = 1.0;
  let baseZoom = 0.85;
  let camX = 0;
  let camY = 0;

  let actor = {
    x: 0.209 * WORLD_W,
    y: 0.455 * WORLD_H + 34,
    moving: false,
    frame: 0,
    ft: 0,
    walkPhase: 0,
    angle: 0,
    faceLeft: false,
    tx: null,
    ty: null,
    w: 96,
    h: CHAR_H,
    trail: []
  };

  let keys = {};
  let visitedLandmarks = new Set();
  let visitedSpots = new Set();
  let landmarkEls = [];
  let spotSignEls = [];
  let spotBlobUrls = [];
  let currentSpots = [];
  let callbacks = { onViewSpotPage: null, onEditSpot: null, onStyleChange: null };
  let lastTime = 0;

  // Ambient particles (reused cleanly across snow / sakura / sparkle / breeze)
  const particles = Array.from({ length: 42 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: 1.0 + Math.random() * 2.4,
    sp: 0.35 + Math.random() * 0.72,
    sw: Math.random() * Math.PI * 2,
    rot: Math.random() * Math.PI * 2,
    rotSp: (Math.random() - 0.5) * 2.2
  }));

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function mount(hostEl, opts = {}) {
    if (!hostEl) return;
    callbacks = {
      onViewSpotPage: opts.onViewSpotPage || null,
      onEditSpot: opts.onEditSpot || null,
      onStyleChange: opts.onStyleChange || null
    };
    if (typeof opts.snowEnabled === 'boolean') {
      fxEnabled = opts.snowEnabled;
    }
    const initStyle = opts.styleId || currentStyleId || 'woolfelt';

    if (mounted && containerEl === hostEl) {
      if (initStyle !== currentStyleId) setStyle(initStyle, false);
      resize();
      return;
    }

    containerEl = hostEl;

    containerEl.innerHTML = `
      <div class="fox-roam-stage" id="foxRoamStage" data-map-style="${escapeHtml(initStyle)}">
        <canvas class="fox-roam-mapcanvas" id="foxRoamMapCanvas"></canvas>
        <div class="fox-roam-world" id="foxRoamWorld">
          <div class="fox-roam-overlay" id="foxRoamOverlay"></div>
        </div>
        <canvas class="fox-roam-canvas" id="foxRoamFoxCanvas"></canvas>

        <div class="fox-roam-hud" id="foxRoamHud">
          <div class="fox-hud-title" id="foxHudTitle">🦊 小狐狸漫游 · 南校区</div>
          <div class="fox-hud-prog" id="foxRoamProg">正在加载校园地图…</div>
        </div>

        <div class="fox-roam-tools">
          <button type="button" class="fox-tool-btn" id="btnFoxZoomIn" title="放大">+</button>
          <button type="button" class="fox-tool-btn" id="btnFoxZoomOut" title="缩小">−</button>
          <button type="button" class="fox-tool-btn ${fxEnabled ? 'active' : ''}" id="btnFoxSnow" title="开关氛围特效">❄</button>
        </div>

        <div class="fox-roam-pills" id="foxRoamPills"></div>

        <div class="fox-roam-tip">
          <span class="tip-desktop">点击地面或用 WASD / 方向键漫游 · 地图风格可在右上角「设置」切换</span>
          <span class="tip-mobile">轻点地面漫游 · 双指缩放 · 右上角「设置」换画风</span>
        </div>

        <div class="fox-grad-banner" id="foxGradBanner">
          <div class="fox-grad-big">🎓 折页里的角落都走遍啦！</div>
          <div class="fox-grad-sub">校园的每一处回忆都留下了你的足迹</div>
        </div>
      </div>
    `;

    stageEl = containerEl.querySelector('#foxRoamStage');
    mapCanvas = containerEl.querySelector('#foxRoamMapCanvas');
    mctx = mapCanvas.getContext('2d', { alpha: false });
    worldEl = containerEl.querySelector('#foxRoamWorld');
    overlayEl = containerEl.querySelector('#foxRoamOverlay');
    charCanvas = containerEl.querySelector('#foxRoamFoxCanvas');
    fctx = charCanvas.getContext('2d');
    hudTitleEl = containerEl.querySelector('#foxHudTitle');
    hudProgEl = containerEl.querySelector('#foxRoamProg');
    pillsEl = containerEl.querySelector('#foxRoamPills');
    styleBarEl = containerEl.querySelector('#roamStyleBar');
    fxBtnEl = containerEl.querySelector('#btnFoxSnow');
    bannerEl = containerEl.querySelector('#foxGradBanner');

    bindStageEvents();
    buildLandmarkNodes();
    mounted = true;

    setStyle(initStyle, false);
  }

  function setStyle(styleId, notifyParent = false) {
    if (!CAMPUS_MAP) return;
    const st = CAMPUS_MAP.getStyle(styleId);
    currentStyleId = st.id;
    actor.trail = [];

    if (stageEl) {
      stageEl.setAttribute('data-map-style', st.id);
      stageEl.style.background = st.bg;
    }
    if (hudTitleEl) {
      hudTitleEl.textContent = `${st.icon} ${st.charName}漫游 · 南校区`;
    }
    if (fxBtnEl) {
      fxBtnEl.textContent = st.particleIcon;
    }
    if (styleBarEl) {
      styleBarEl.querySelectorAll('[data-roam-style]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.roamStyle === st.id);
      });
    }

    const token = ++styleLoadToken;
    if (hudProgEl) hudProgEl.textContent = `正在切换「${st.name}」…`;

    CAMPUS_MAP.loadStyleAssets(st.id)
      .then((assets) => {
        if (token !== styleLoadToken) return;
        if (st.id === 'woolfelt' && assets.walkImgs && assets.walkImgs[0]) {
          actor.h = CHAR_H;
          actor.w = CHAR_H * (assets.walkImgs[0].width / assets.walkImgs[0].height);
        } else if (assets.spriteImg) {
          const h = st.id === 'anime' ? 96 : 84;
          actor.h = h;
          actor.w = h * (assets.spriteImg.width / assets.spriteImg.height);
        } else {
          actor.h = 56;
          actor.w = 56;
        }
        assetsReady = true;
        mapDirty = true;
        lastMapRenderKey = '';
        updateHud();
        resize();
        renderMapCanvas();
      })
      .catch(() => {
        if (token === styleLoadToken && hudProgEl) {
          hudProgEl.textContent = '地图素材加载失败，请刷新重试';
        }
      });

    if (notifyParent && callbacks.onStyleChange) {
      callbacks.onStyleChange(st.id);
    }
  }

  function buildLandmarkNodes() {
    overlayEl.innerHTML = '';
    landmarkEls = [];
    spotSignEls = [];

    const landmarks = CAMPUS_MAP ? CAMPUS_MAP.LANDMARKS : [];
    landmarks.forEach((lm, idx) => {
      const wx = lm.nx * WORLD_W;
      const wy = lm.ny * WORLD_H;

      const dot = document.createElement('div');
      dot.className = 'fox-lm-spot';
      dot.style.left = `${wx}px`;
      dot.style.top = `${wy}px`;
      overlayEl.appendChild(dot);

      const sign = document.createElement('div');
      sign.className = `fox-lm-sign${lm.ny < 0.22 ? ' below' : ''}`;
      sign.style.left = `${wx}px`;
      sign.style.top = `${wy}px`;
      sign.innerHTML = `
        <div class="fox-lm-board">
          <div class="fox-lm-tag">${idx + 1}</div>
          <div class="fox-lm-name">${escapeHtml(lm.name)}</div>
          <div class="fox-lm-desc">${escapeHtml(lm.desc)}</div>
        </div>
      `;
      overlayEl.appendChild(sign);
      landmarkEls.push({ lm, wx, wy, dot, sign });
    });
  }

  function cleanupSpotUrls() {
    spotBlobUrls.forEach((u) => URL.revokeObjectURL(u));
    spotBlobUrls = [];
  }

  function setSpots(spots) {
    currentSpots = Array.isArray(spots) ? spots : [];
    visitedSpots.clear();
    if (bannerEl) bannerEl.classList.remove('show');

    if (!mounted || !overlayEl) return;

    overlayEl.querySelectorAll('.fox-user-pin, .fox-user-sign').forEach((el) => el.remove());
    cleanupSpotUrls();
    spotSignEls = [];

    currentSpots.forEach((spot, idx) => {
      const norm = CAMPUS_MAP.spotToNorm(spot);
      const wx = norm.nx * WORLD_W;
      const wy = norm.ny * WORLD_H;
      const numStr = String(idx + 1).padStart(2, '0');

      const pin = document.createElement('button');
      pin.type = 'button';
      pin.className = 'fox-user-pin';
      pin.style.left = `${wx}px`;
      pin.style.top = `${wy}px`;
      pin.dataset.spotIdx = String(idx);
      pin.title = `前往「${spot.name}」`;
      pin.innerHTML = `<span>${numStr}</span>`;
      overlayEl.appendChild(pin);

      let imgHtml = '';
      if (spot.photoBlob) {
        const url = URL.createObjectURL(spot.photoBlob);
        spotBlobUrls.push(url);
        const fy = typeof spot.focusY === 'number' ? spot.focusY : 50;
        imgHtml = `<div class="fox-card-photo"><img src="${url}" alt="${escapeHtml(spot.name)}" style="object-position:50% ${fy}%"></div>`;
      }

      const metaParts = [spot.landmarkName, spot.momentTag, spot.date].filter(Boolean);
      const signClasses = ['fox-user-sign'];
      if (norm.ny < 0.36) signClasses.push('below');
      if (norm.nx < 0.16) signClasses.push('shift-right');
      else if (norm.nx > 0.84) signClasses.push('shift-left');

      const sign = document.createElement('div');
      sign.className = signClasses.join(' ');
      sign.style.left = `${wx}px`;
      sign.style.top = `${wy}px`;
      sign.innerHTML = `
        <div class="fox-memory-card">
          <div class="fox-card-badge">NO.${numStr}</div>
          ${imgHtml}
          <div class="fox-card-body">
            <div class="fox-card-title">${escapeHtml(spot.name)}</div>
            ${metaParts.length ? `<div class="fox-card-meta">${escapeHtml(metaParts.join(' · '))}</div>` : ''}
            <div class="fox-card-note">“${escapeHtml(spot.note || '在这里留下一段校园足迹。')}”</div>
            <div class="fox-card-actions">
              <button type="button" class="fox-card-btn primary" data-view-page="${idx}">看折页内页</button>
              <button type="button" class="fox-card-btn" data-edit-id="${escapeHtml(spot.id)}">编辑</button>
            </div>
          </div>
        </div>
      `;
      overlayEl.appendChild(sign);
      spotSignEls.push({ spot, idx, wx, wy, pin, sign });
    });

    if (pillsEl) {
      if (currentSpots.length === 0) {
        pillsEl.innerHTML = '<span class="fox-pill-empty">在左侧添加地点后，即可在校园里打卡你的回忆</span>';
      } else {
        pillsEl.innerHTML = currentSpots
          .map((s, idx) => {
            const num = String(idx + 1).padStart(2, '0');
            return `<button type="button" class="fox-jump-pill" data-jump-idx="${idx}"><span>${num}</span>${escapeHtml(s.name)}</button>`;
          })
          .join('');
      }
    }

    if (currentSpots.length > 0 && visitedSpots.size === 0 && visitedLandmarks.size === 0) {
      const n0 = CAMPUS_MAP.spotToNorm(currentSpots[0]);
      actor.x = Math.min(Math.max(n0.nx * WORLD_W, 80), WORLD_W - 80);
      actor.y = Math.min(Math.max(n0.ny * WORLD_H + 54, 80), WORLD_H - 80);
    }

    updateHud();
  }

  function walkFoxToSpot(idx) {
    const entry = spotSignEls[idx];
    if (!entry) return;
    actor.tx = entry.wx;
    actor.ty = Math.min(WORLD_H - 40, entry.wy + 24);
  }

  function updateHud() {
    if (!hudProgEl) return;
    if (!assetsReady) {
      hudProgEl.textContent = '正在加载校园地图…';
      return;
    }
    const totalSpots = currentSpots.length;
    if (totalSpots > 0) {
      hudProgEl.textContent = `收录回忆 ${visitedSpots.size}/${totalSpots} · 校园地标 ${visitedLandmarks.size}/${landmarkEls.length}`;
    } else {
      hudProgEl.textContent = `已点亮 ${visitedLandmarks.size} / ${landmarkEls.length} 处校园地标`;
    }
  }

  function resize() {
    if (!mounted || !stageEl) return;
    const w = stageEl.clientWidth;
    const h = stageEl.clientHeight;
    if (w < 10 || h < 10) return;

    stageW = w;
    stageH = h;
    canvasDpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.round(w * canvasDpr);
    const ch = Math.round(h * canvasDpr);

    const minCoverZoom = Math.max(w / WORLD_W, h / WORLD_H);
    baseZoom = Math.min(Math.max(Math.min(w / 1120, h / 820), minCoverZoom, 0.44), 1.05);
    zoom = Math.min(Math.max(baseZoom * userZoomScale, minCoverZoom), 2.1);

    if (mapCanvas && (mapCanvas.width !== cw || mapCanvas.height !== ch)) {
      mapCanvas.width = cw;
      mapCanvas.height = ch;
      mapDirty = true;
      lastMapRenderKey = '';
    }
    if (charCanvas && (charCanvas.width !== cw || charCanvas.height !== ch)) {
      charCanvas.width = cw;
      charCanvas.height = ch;
    }

    clampCam();
    applyWorldTransform();
    renderMapCanvas();
  }

  function clampCam() {
    if (!stageEl) return;
    const vw = (stageW || stageEl.clientWidth) / zoom;
    const vh = (stageH || stageEl.clientHeight) / zoom;
    if (vw >= WORLD_W) camX = -(vw - WORLD_W) / 2;
    else camX = Math.min(Math.max(camX, 0), WORLD_W - vw);

    if (vh >= WORLD_H) camY = -(vh - WORLD_H) / 2;
    else camY = Math.min(Math.max(camY, 0), WORLD_H - vh);
  }

  function applyWorldTransform() {
    if (!worldEl) return;
    const tx = Math.round(-camX * zoom * 100) / 100;
    const ty = Math.round(-camY * zoom * 100) / 100;
    const z = Math.round(zoom * 10000) / 10000;
    const nextTransform = `translate3d(${tx}px, ${ty}px, 0) scale(${z})`;
    if (nextTransform !== lastWorldTransform) {
      worldEl.style.transform = nextTransform;
      lastWorldTransform = nextTransform;
    }
  }

  function renderMapCanvas() {
    if (!mctx || !mapCanvas || stageW < 10 || stageH < 10) return;
    const assets = CAMPUS_MAP ? CAMPUS_MAP.getAssets(currentStyleId) : null;
    const mapImg = assets && assets.mapImg;
    const st = CAMPUS_MAP ? CAMPUS_MAP.getStyle(currentStyleId) : { bg: '#E8D5B5' };

    const tx = Math.round(-camX * zoom * 100) / 100;
    const ty = Math.round(-camY * zoom * 100) / 100;
    const z = Math.round(zoom * 10000) / 10000;
    const key = `${currentStyleId}|${tx}|${ty}|${z}|${mapCanvas.width}x${mapCanvas.height}|${mapImg ? 1 : 0}`;
    if (!mapDirty && key === lastMapRenderKey) return;
    lastMapRenderKey = key;
    mapDirty = false;

    mctx.setTransform(canvasDpr, 0, 0, canvasDpr, 0, 0);
    mctx.fillStyle = st.bg || '#E8D5B5';
    mctx.fillRect(0, 0, stageW, stageH);

    if (mapImg && mapImg.complete && mapImg.naturalWidth > 0) {
      mctx.imageSmoothingEnabled = true;
      mctx.imageSmoothingQuality = 'high';
      mctx.drawImage(mapImg, tx, ty, WORLD_W * z, WORLD_H * z);
    }
  }

  function bindStageEvents() {
    const activePointers = new Map();
    let pinchStartDist = 0;
    let pinchStartScale = 1;
    let isPinching = false;
    let pinchCooldownUntil = 0;

    function getPinchDist() {
      const pts = Array.from(activePointers.values());
      if (pts.length < 2) return 0;
      return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }

    stageEl.addEventListener('pointerdown', (e) => {
      if (!assetsReady) return;
      if (e.target.closest('.fox-roam-hud, .roam-style-bar, .fox-roam-tools, .fox-roam-pills, .fox-memory-card, .fox-grad-banner')) {
        return;
      }

      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size >= 2) {
        isPinching = true;
        actor.tx = null;
        actor.ty = null;
        pinchStartDist = Math.max(getPinchDist(), 10);
        pinchStartScale = userZoomScale;
        return;
      }

      if (performance.now() < pinchCooldownUntil) return;

      const pin = e.target.closest('.fox-user-pin');
      if (pin) {
        walkFoxToSpot(Number(pin.dataset.spotIdx));
        return;
      }
      const r = stageEl.getBoundingClientRect();
      actor.tx = Math.min(Math.max((e.clientX - r.left) / zoom + camX, 40), WORLD_W - 40);
      actor.ty = Math.min(Math.max((e.clientY - r.top) / zoom + camY, 40), WORLD_H - 40);
    });

    stageEl.addEventListener('pointermove', (e) => {
      if (!activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (isPinching && activePointers.size >= 2 && pinchStartDist > 0) {
        const dist = getPinchDist();
        if (dist > 10) {
          userZoomScale = Math.min(Math.max(pinchStartScale * (dist / pinchStartDist), 0.7), 2.1);
          resize();
        }
      }
    });

    function onPointerEnd(e) {
      activePointers.delete(e.pointerId);
      if (isPinching && activePointers.size < 2) {
        isPinching = false;
        pinchCooldownUntil = performance.now() + 260;
      }
    }
    stageEl.addEventListener('pointerup', onPointerEnd);
    stageEl.addEventListener('pointercancel', onPointerEnd);
    stageEl.addEventListener('pointerleave', onPointerEnd);

    stageEl.addEventListener('wheel', (e) => {
      if (!running) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.9;
      userZoomScale = Math.min(Math.max(userZoomScale * factor, 0.7), 2.1);
      resize();
    }, { passive: false });

    overlayEl.addEventListener('click', (e) => {
      const viewBtn = e.target.closest('[data-view-page]');
      if (viewBtn) {
        e.stopPropagation();
        if (callbacks.onViewSpotPage) callbacks.onViewSpotPage(Number(viewBtn.dataset.viewPage));
        return;
      }
      const editBtn = e.target.closest('[data-edit-id]');
      if (editBtn) {
        e.stopPropagation();
        if (callbacks.onEditSpot) callbacks.onEditSpot(editBtn.dataset.editId);
      }
    });

    pillsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-jump-idx]');
      if (btn) walkFoxToSpot(Number(btn.dataset.jumpIdx));
    });

    if (styleBarEl) {
      styleBarEl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-roam-style]');
        if (!btn) return;
        const id = btn.dataset.roamStyle;
        if (id && id !== currentStyleId) {
          setStyle(id, true);
        }
      });
    }

    const zoomIn = containerEl.querySelector('#btnFoxZoomIn');
    const zoomOut = containerEl.querySelector('#btnFoxZoomOut');
    if (zoomIn) {
      zoomIn.addEventListener('click', () => {
        userZoomScale = Math.min(userZoomScale * 1.2, 2.1);
        resize();
      });
    }
    if (zoomOut) {
      zoomOut.addEventListener('click', () => {
        userZoomScale = Math.max(userZoomScale / 1.2, 0.7);
        resize();
      });
    }
    if (fxBtnEl) {
      fxBtnEl.addEventListener('click', () => {
        fxEnabled = !fxEnabled;
        fxBtnEl.classList.toggle('active', fxEnabled);
      });
    }

    if (bannerEl) {
      bannerEl.addEventListener('click', () => bannerEl.classList.remove('show'));
    }

    window.addEventListener('keydown', (e) => {
      if (!running) return;
      if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(k)) {
        keys[k] = true;
        if (k.startsWith('arrow')) e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => {
      keys[e.key.toLowerCase()] = false;
    });
    window.addEventListener('resize', () => {
      if (running) resize();
    });
  }

  function drawOrigamiPlane(ctx, sx, sy, angle, hoverY, z) {
    // Soft dotted flight trail
    if (actor.trail.length > 2) {
      ctx.save();
      ctx.strokeStyle = 'rgba(44, 44, 44, 0.28)';
      ctx.lineWidth = Math.max(1.5, 2.2 * z);
      ctx.setLineDash([6 * z, 7 * z]);
      ctx.lineCap = 'round';
      ctx.beginPath();
      actor.trail.forEach((pt, idx) => {
        const tx = (pt.x - camX) * z;
        const ty = (pt.y - camY) * z - 24 * z;
        if (idx === 0) ctx.moveTo(tx, ty);
        else ctx.lineTo(tx, ty);
      });
      ctx.stroke();
      ctx.restore();
    }

    // Offset floating ground shadow
    ctx.save();
    ctx.translate(sx + 6 * z, sy + 4 * z);
    ctx.rotate(angle);
    ctx.fillStyle = 'rgba(30, 30, 34, 0.16)';
    ctx.beginPath();
    ctx.moveTo(22 * z, 0);
    ctx.lineTo(-16 * z, -12 * z);
    ctx.lineTo(-10 * z, 0);
    ctx.lineTo(-16 * z, 12 * z);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Crisp Swiss Origami Paper Plane (FOLD signature!)
    const py = sy - 26 * z + hoverY;
    ctx.save();
    ctx.translate(sx, py);
    ctx.rotate(angle);
    const s = 1.12 * z;

    // Upper wing (bright warm paper)
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#242426';
    ctx.lineWidth = Math.max(1.4, 1.8 * z);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(28 * s, 0);
    ctx.lineTo(-20 * s, -16 * s);
    ctx.lineTo(-11 * s, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Lower wing (soft paper fold shade)
    ctx.fillStyle = '#EAE5DC';
    ctx.beginPath();
    ctx.moveTo(28 * s, 0);
    ctx.lineTo(-11 * s, 0);
    ctx.lineTo(-20 * s, 16 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner fold keel
    ctx.fillStyle = '#C9C2B6';
    ctx.beginPath();
    ctx.moveTo(28 * s, 0);
    ctx.lineTo(-11 * s, 0);
    ctx.lineTo(-15 * s, 5.5 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  function drawAmbientParticles(ctx, nowSec) {
    if (!fxEnabled) return;
    const sw = stageW;
    const sh = stageH;
    if (sw < 10 || sh < 10) return;

    const st = CAMPUS_MAP.getStyle(currentStyleId);
    const type = st.particle;

    for (const p of particles) {
      p.y += (p.sp / Math.max(sh, 400)) * (type === 'sparkle' ? 1.8 : 2.8);
      p.x += Math.sin(p.y * 10 + p.sw) * (type === 'sakura' ? 0.0022 : 0.0011);
      p.rot += p.rotSp * 0.025;
      if (p.y > 1.04) { p.y = -0.04; p.x = Math.random(); }
      if (p.x > 1.04) p.x = -0.02;
      if (p.x < -0.04) p.x = 1.02;

      const px = p.x * sw;
      const py = p.y * sh;
      const alpha = 0.45 + 0.45 * Math.sin(nowSec * 2 + p.sw);

      ctx.save();
      ctx.globalAlpha = alpha;
      if (type === 'sakura') {
        // Tumbling pastel cherry blossom petal
        ctx.translate(px, py);
        ctx.rotate(p.rot);
        ctx.fillStyle = '#FFB7C8';
        ctx.beginPath();
        ctx.ellipse(0, 0, p.r * 2.1, p.r * 1.15, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (type === 'sparkle') {
        // Inazuma sakura petals + Electro violet & Primogem gold 4-point starlights
        ctx.translate(px, py);
        if (p.sw < 2.2) {
          ctx.rotate(p.rot);
          ctx.fillStyle = '#FFA3C4';
          ctx.beginPath();
          ctx.ellipse(0, 0, p.r * 2.2, p.r * 1.15, 0, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.rotate(p.rot * 0.5);
          const r = p.r * 2.4;
          ctx.fillStyle = p.sw > 4.2 ? '#FFE58F' : '#C49BFF';
          ctx.beginPath();
          ctx.moveTo(0, -r);
          ctx.quadraticCurveTo(0, 0, r, 0);
          ctx.quadraticCurveTo(0, 0, 0, r);
          ctx.quadraticCurveTo(0, 0, -r, 0);
          ctx.quadraticCurveTo(0, 0, 0, -r);
          ctx.fill();
        }
      } else if (type === 'breeze') {
        // Minimalist calm paper/ink micro-motes
        ctx.globalAlpha = alpha * 0.42;
        ctx.fillStyle = '#4A4A4A';
        ctx.beginPath();
        ctx.arc(px, py, p.r * 0.72, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Classic soft snow
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.beginPath();
        ctx.arc(px, py, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function step(dt, nowMs) {
    let dx = 0;
    let dy = 0;
    if (keys['arrowleft'] || keys['a']) dx -= 1;
    if (keys['arrowright'] || keys['d']) dx += 1;
    if (keys['arrowup'] || keys['w']) dy -= 1;
    if (keys['arrowdown'] || keys['s']) dy += 1;

    if (dx || dy) {
      const n = Math.hypot(dx, dy);
      dx /= n;
      dy /= n;
      actor.tx = null;
      actor.ty = null;
    } else if (actor.tx !== null) {
      const tdx = actor.tx - actor.x;
      const tdy = actor.ty - actor.y;
      const d = Math.hypot(tdx, tdy);
      if (d < 8) {
        actor.tx = null;
        actor.ty = null;
      } else {
        dx = tdx / d;
        dy = tdy / d;
      }
    }

    const assets = CAMPUS_MAP.getAssets(currentStyleId);
    const walkCount = (assets.walkImgs && assets.walkImgs.length) || 1;
    actor.moving = Boolean(dx || dy);
    if (actor.moving) {
      actor.x = Math.min(Math.max(actor.x + dx * MOVE_SPEED * dt, 40), WORLD_W - 40);
      actor.y = Math.min(Math.max(actor.y + dy * MOVE_SPEED * dt, 40), WORLD_H - 40);
      if (dx < -0.05) actor.faceLeft = true;
      if (dx > 0.05) actor.faceLeft = false;

      // Smooth heading angle for minimal origami plane
      const targetAngle = Math.atan2(dy, dx);
      let diff = targetAngle - actor.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      actor.angle += diff * Math.min(1, dt * 11);

      actor.walkPhase += dt * 11;
      actor.ft += dt;
      if (actor.ft > 1 / 9) {
        actor.ft = 0;
        actor.frame = (actor.frame + 1) % walkCount;
      }

      // Record paper plane flight trail
      if (currentStyleId === 'minimal') {
        const lastPt = actor.trail[actor.trail.length - 1];
        if (!lastPt || Math.hypot(actor.x - lastPt.x, actor.y - lastPt.y) > 14) {
          actor.trail.push({ x: actor.x, y: actor.y });
          if (actor.trail.length > 26) actor.trail.shift();
        }
      }
    } else {
      actor.frame = 0;
      actor.walkPhase = 0;
    }

    // Smooth camera follow (with dead-zone snap to prevent sub-pixel jitter)
    const vw = (stageW || stageEl.clientWidth) / zoom;
    const vh = (stageH || stageEl.clientHeight) / zoom;
    const targetCamX = actor.x - vw / 2;
    const targetCamY = actor.y - vh / 2 - 28;
    const dxCam = targetCamX - camX;
    const dyCam = targetCamY - camY;
    camX = Math.abs(dxCam) < 0.15 ? targetCamX : camX + dxCam * Math.min(1, dt * 8);
    camY = Math.abs(dyCam) < 0.15 ? targetCamY : camY + dyCam * Math.min(1, dt * 8);
    clampCam();
    applyWorldTransform();
    renderMapCanvas();

    // Check User Collected Spots (show ONLY the single closest memory card to prevent overlap)
    let hudDirty = false;
    let nearestSpotIdx = -1;
    let nearestSpotDist = TRIGGER_SPOT_R;
    spotSignEls.forEach((entry) => {
      const d = Math.hypot(entry.wx - actor.x, entry.wy - actor.y);
      if (d < TRIGGER_SPOT_R) {
        if (d < nearestSpotDist) {
          nearestSpotDist = d;
          nearestSpotIdx = entry.idx;
        }
        if (!visitedSpots.has(entry.idx)) {
          visitedSpots.add(entry.idx);
          entry.pin.classList.add('done');
          const pill = pillsEl && pillsEl.querySelector(`[data-jump-idx="${entry.idx}"]`);
          if (pill) pill.classList.add('done');
          hudDirty = true;
        }
      }
    });
    const activeSpotFound = nearestSpotIdx !== -1;
    spotSignEls.forEach((entry) => {
      entry.sign.classList.toggle('up', entry.idx === nearestSpotIdx);
    });

    // Check 29 Campus Landmarks (show ONLY the single closest landmark board when no spot card is open)
    let nearestLmIdx = -1;
    let nearestLmDist = TRIGGER_LANDMARK_R;
    landmarkEls.forEach((entry, i) => {
      const d = Math.hypot(entry.wx - actor.x, entry.wy - actor.y);
      if (d < TRIGGER_LANDMARK_R) {
        if (d < nearestLmDist) {
          nearestLmDist = d;
          nearestLmIdx = i;
        }
        if (!visitedLandmarks.has(i)) {
          visitedLandmarks.add(i);
          entry.dot.classList.add('done');
          hudDirty = true;
        }
      }
    });
    landmarkEls.forEach((entry, i) => {
      entry.sign.classList.toggle('up', !activeSpotFound && i === nearestLmIdx);
    });

    if (hudDirty) {
      updateHud();
      if (currentSpots.length > 0 && visitedSpots.size === currentSpots.length && bannerEl) {
        bannerEl.classList.add('show');
        setTimeout(() => bannerEl && bannerEl.classList.remove('show'), 4500);
      }
    }

    // Draw Character + Ambient Particles on single DPR-aware overlay canvas
    fctx.setTransform(canvasDpr, 0, 0, canvasDpr, 0, 0);
    fctx.clearRect(0, 0, stageW, stageH);
    const sx = (actor.x - camX) * zoom;
    const sy = (actor.y - camY) * zoom;

    if (currentStyleId === 'minimal') {
      const hoverY = Math.sin(nowMs * 0.004) * 3.5 * zoom;
      drawOrigamiPlane(fctx, sx, sy, actor.angle, hoverY, zoom);
    } else if (currentStyleId === 'woolfelt') {
      const fh = actor.h * zoom;
      const fw = actor.w * zoom;
      fctx.save();
      fctx.fillStyle = 'rgba(80, 50, 20, 0.28)';
      fctx.beginPath();
      fctx.ellipse(sx, sy - 4 * zoom, fw * 0.34, 7 * zoom, 0, 0, Math.PI * 2);
      fctx.fill();
      fctx.restore();

      const img = actor.moving ? assets.walkImgs[actor.frame] : assets.idleImg;
      if (img) {
        fctx.save();
        if (actor.faceLeft) {
          fctx.translate(sx, 0);
          fctx.scale(-1, 1);
          fctx.translate(-sx, 0);
        }
        const bob = actor.moving ? Math.abs(Math.sin((actor.frame / walkCount) * Math.PI * 2)) * 3 * zoom : 0;
        fctx.drawImage(img, sx - fw / 2, sy - fh - 6 * zoom + bob, fw, fh);
        fctx.restore();
      }
    } else if (assets.spriteImg) {
      // Kawaii Cat & Anime Chibi Girl: lively bouncy walk + cute waddle tilt!
      const fh = actor.h * zoom;
      const fw = actor.w * zoom;
      const hop = actor.moving ? Math.abs(Math.sin(actor.walkPhase)) * 7 * zoom : Math.sin(nowMs * 0.0035) * 1.8 * zoom;
      const tilt = actor.moving ? Math.sin(actor.walkPhase) * 0.085 : 0;
      const shadowScale = 1 - hop / (36 * zoom);

      fctx.save();
      fctx.fillStyle = currentStyleId === 'kawaii' ? 'rgba(180, 100, 120, 0.22)' : 'rgba(30, 50, 80, 0.24)';
      fctx.beginPath();
      fctx.ellipse(sx, sy - 3 * zoom, fw * 0.34 * shadowScale, 6.5 * zoom * shadowScale, 0, 0, Math.PI * 2);
      fctx.fill();
      fctx.restore();

      fctx.save();
      fctx.translate(sx, sy - 5 * zoom - hop);
      if (actor.faceLeft) fctx.scale(-1, 1);
      fctx.rotate(tilt);
      fctx.drawImage(assets.spriteImg, -fw / 2, -fh, fw, fh);
      fctx.restore();
    }

    drawAmbientParticles(fctx, nowMs * 0.001);
  }

  function loop(now) {
    if (!running) return;
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    if (assetsReady) step(dt, now);
    rafId = requestAnimationFrame(loop);
  }

  function start() {
    if (!mounted) return;
    resize();
    if (running) return;
    running = true;
    lastTime = performance.now();
    rafId = requestAnimationFrame(loop);
  }

  function stop() {
    running = false;
    keys = {};
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  return {
    mount,
    setStyle,
    setSpots,
    walkFoxToSpot,
    start,
    stop,
    resize
  };
})();

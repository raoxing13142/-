/* ==========================================================================
   折页 (FOLD) · 主应用控制器（画廊级精览舞台、胶片缩略条、iOS 丝滑切换、双通道导出）
   ========================================================================== */

(function () {
  const DATA = window.LUGUO_DATA;
  const CAMPUS_MAP = window.LUGUO_CAMPUS_MAP;
  const FOX_ROAM = window.LUGUO_FOX_ROAM;
  const EXIF = window.LUGUO_EXIF;
  const STORAGE = window.LUGUO_STORAGE;
  const RENDERER = window.LUGUO_RENDERER;

  let state = {
    shelf: null,
    booklet: null,
    settings: STORAGE.loadSettings(),
    activeTab: 'edit',
    previewMode: 'single', // 'single' | 'grid' | 'roam'
    stageIndex: 0,
    renderedPages: [],
    lightboxIndex: 0,
    editingSpotId: null,
    draftSpot: null,
    lastPromptIdx: -1,
    activeSheet: null
  };

  // Zoom/Pan viewport state for the interactive wool-felt pin picker
  let pinView = { zoom: 1, panX: 0, panY: 0 };

  let saveTimer = null;
  let previewTimer = null;
  let previewRenderToken = 0;
  let toastTimer = null;
  let poiDebounce = null;
  const thumbUrls = new Map();

  const $ = (id) => document.getElementById(id);

  function isDesktopStudio() {
    return window.innerWidth >= 900;
  }

  let pendingDirtyPages = null;

  function schedulePreviewRefresh(dirtyIndices = null) {
    if (!isDesktopStudio() && state.activeTab !== 'preview') return;
    if (dirtyIndices === null) {
      pendingDirtyPages = null; // Full re-render requested
    } else if (pendingDirtyPages !== null || !previewTimer) {
      if (!pendingDirtyPages) pendingDirtyPages = new Set();
      dirtyIndices.forEach((i) => pendingDirtyPages.add(i));
    }
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      const subset = pendingDirtyPages ? Array.from(pendingDirtyPages) : null;
      pendingDirtyPages = null;
      previewTimer = null;
      if (subset && subset.length > 0 && state.renderedPages.length === RENDERER.getExpectedTotalPages(state.booklet)) {
        renderPreviewSubset(subset);
      } else {
        renderPreviewStage();
      }
    }, 220);
  }

  async function renderPreviewSubset(indices) {
    const total = state.renderedPages.length;
    const filmThumbs = $('filmstrip').querySelectorAll('.film-thumb img');
    const gridImgs = $('a5PreviewStream').querySelectorAll('.a5-card-wrap img');

    for (const idx of indices) {
      if (idx < 0 || idx >= total) continue;
      const updated = await RENDERER.renderSinglePageAt(state.booklet, idx);
      if (!updated) continue;
      const old = state.renderedPages[idx];
      if (old && old.dataUrl) URL.revokeObjectURL(old.dataUrl);
      state.renderedPages[idx] = updated;
      if (filmThumbs[idx]) filmThumbs[idx].src = updated.dataUrl;
      if (gridImgs[idx]) gridImgs[idx].src = updated.dataUrl;
    }
    updateStageDisplay(false);
  }

  // =========================================================================
  // Initialization
  // =========================================================================
  async function init() {
    const shelf = await STORAGE.loadShelf();
    if (shelf && Array.isArray(shelf.booklets) && shelf.booklets.length > 0) {
      state.shelf = shelf;
      state.booklet = shelf.booklets.find((b) => b.id === shelf.activeId) || shelf.booklets[0];
      if (state.booklet.isDemo) {
        const freshDemo = await DATA.buildSampleBooklet();
        freshDemo.id = state.booklet.id || `book-${Date.now()}`;
        const idx = state.shelf.booklets.findIndex((b) => b.id === state.booklet.id);
        if (idx >= 0) state.shelf.booklets[idx] = freshDemo;
        state.booklet = freshDemo;
      }
    } else {
      const sample = await DATA.buildSampleBooklet();
      sample.id = `book-${Date.now()}`;
      sample.updatedAt = Date.now();
      state.booklet = sample;
      state.shelf = { activeId: sample.id, booklets: [sample] };
      try {
        await STORAGE.saveShelf(state.shelf);
      } catch (_) {}
    }

    // Preload active campus map style in background
    const initMapStyle = state.booklet.mapStyle || 'woolfelt';
    if (CAMPUS_MAP && CAMPUS_MAP.loadMapImage) {
      CAMPUS_MAP.loadMapImage(initMapStyle).then(() => {
        if (state.activeSheet === 'sheetSpot') drawPinPicker();
      }).catch(() => {});
    }

    applyTheme(state.booklet.theme || 'iceblue', false);
    applyMapStyle(initMapStyle, false);
    buildQuickLocPills();
    bindEvents();
    syncBookletMetaUI();
    renderSpotsList();

    if (isDesktopStudio()) {
      renderPreviewStage();
    }

    // First-visit experience: land directly on interactive Campus Roam so newcomers see the map immediately
    const FIRST_VISIT_KEY = 'fold_visited_v1';
    let hasVisited = false;
    try {
      hasVisited = localStorage.getItem(FIRST_VISIT_KEY) === '1';
      if (!hasVisited) localStorage.setItem(FIRST_VISIT_KEY, '1');
    } catch (_) {}

    if (!hasVisited) {
      if (isDesktopStudio()) {
        setPreviewMode('roam');
      } else {
        switchTab('roam');
      }
      showWelcomeRoamPill();
    }
  }

  function isWeChatOrQQ() {
    const ua = (navigator.userAgent || '').toLowerCase();
    return ua.includes('micromessenger') || ua.includes('qq/') || ua.includes('mqqbrowser');
  }

  function showWelcomeRoamPill() {
    const pill = $('welcomeRoamPill');
    if (!pill) return;
    pill.hidden = false;
    requestAnimationFrame(() => pill.classList.add('visible'));
    clearTimeout(pill._hideTimer);
    pill._hideTimer = setTimeout(dismissWelcomeRoamPill, 8500);
  }

  function dismissWelcomeRoamPill() {
    const pill = $('welcomeRoamPill');
    if (!pill || pill.hidden) return;
    pill.classList.remove('visible');
    clearTimeout(pill._hideTimer);
    setTimeout(() => {
      pill.hidden = true;
    }, 320);
  }

  const THEME_META_COLORS = {
    woolfelt: '#F5ECD9',
    iceblue: '#EEF4FB',
    softlilac: '#F3F0FA',
    bluebell: '#EFF1FB',
    mistgreen: '#EFF7F2'
  };

  function applyMapStyle(styleId, save = true) {
    const valid = CAMPUS_MAP && CAMPUS_MAP.MAP_STYLES && CAMPUS_MAP.MAP_STYLES[styleId] ? styleId : 'woolfelt';
    state.booklet.mapStyle = valid;
    if ($('mapStyleGroup')) {
      $('mapStyleGroup').querySelectorAll('[data-map-style]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.mapStyle === valid);
      });
    }
    if (CAMPUS_MAP && CAMPUS_MAP.loadMapImage) {
      CAMPUS_MAP.loadMapImage(valid).then(() => {
        if (state.activeSheet === 'sheetSpot') drawPinPicker();
      }).catch(() => {});
    }
    if (FOX_ROAM && state.previewMode === 'roam') {
      FOX_ROAM.setStyle(valid, false);
      const st = CAMPUS_MAP ? CAMPUS_MAP.getStyle(valid) : null;
      if (st) {
        if ($('stagePageTag')) $('stagePageTag').textContent = `${st.icon} ROAM`;
        if ($('stagePageName')) $('stagePageName').textContent = `${st.charName}漫游 · 南校区`;
      }
    }
    if (save) {
      scheduleSave();
      const last = RENDERER.getExpectedTotalPages(state.booklet) - 1;
      schedulePreviewRefresh([1, last]);
    }
  }

  function applyTheme(themeId, save = true) {
    const valid = DATA.THEMES[themeId] ? themeId : 'iceblue';
    state.booklet.theme = valid;
    document.body.setAttribute('data-theme', valid);

    const metaTheme = $('metaThemeColor');
    if (metaTheme) metaTheme.setAttribute('content', THEME_META_COLORS[valid] || '#EEF4FB');

    $('themeSwatchGroup').querySelectorAll('[data-theme-id]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.themeId === valid);
    });

    if (save) {
      scheduleSave();
      schedulePreviewRefresh();
    }
  }

  function scheduleSave() {
    $('draftStatusBadge').textContent = '保存中…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      try {
        if (!state.booklet.id) state.booklet.id = `book-${Date.now()}`;
        state.booklet.updatedAt = Date.now();
        if (!state.shelf) {
          state.shelf = { activeId: state.booklet.id, booklets: [state.booklet] };
        } else {
          const idx = state.shelf.booklets.findIndex((b) => b.id === state.booklet.id);
          if (idx >= 0) state.shelf.booklets[idx] = state.booklet;
          else state.shelf.booklets.unshift(state.booklet);
          state.shelf.activeId = state.booklet.id;
        }
        await STORAGE.saveShelf(state.shelf);
        $('draftStatusBadge').textContent = '已保存';
      } catch (_) {
        $('draftStatusBadge').textContent = '存储空间不足';
      }
    }, 300);
  }

  function showToast(msg, undoAction = null) {
    const el = $('iosToast');
    el.innerHTML = '';
    const span = document.createElement('span');
    span.textContent = msg;
    el.appendChild(span);

    if (typeof undoAction === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ios-toast-undo';
      btn.textContent = '撤销';
      btn.onclick = () => {
        clearTimeout(toastTimer);
        el.classList.remove('show', 'has-action');
        undoAction();
      };
      el.appendChild(btn);
      el.classList.add('has-action');
    } else {
      el.classList.remove('has-action');
    }

    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('show', 'has-action');
    }, undoAction ? 3500 : 2300);
  }

  // =========================================================================
  // UI Sync: Meta & Whisper-Quiet Spots List
  // =========================================================================
  function syncBookletMetaUI() {
    const b = state.booklet;
    $('inputBookTitle').value = b.title || '';
    $('inputBookSub').value = b.subtitle || '';
    $('inputBookAuthor').value = b.author || '';
    $('btnClearDemo').hidden = !b.isDemo;

    const extraDir = b.spots.length > 12 ? 1 : 0;
    const total = b.spots.length + 3 + extraDir;
    $('totalPagesBadge').textContent = `${String(total).padStart(2, '0')} PAGES`;
  }

  function getThumbUrl(spot) {
    if (!spot.photoBlob) return '';
    if (thumbUrls.has(spot.id)) {
      const cached = thumbUrls.get(spot.id);
      if (cached.blob === spot.photoBlob) return cached.url;
      URL.revokeObjectURL(cached.url);
    }
    const url = URL.createObjectURL(spot.photoBlob);
    thumbUrls.set(spot.id, { blob: spot.photoBlob, url });
    return url;
  }

  function renderSpotsList() {
    const listEl = $('spotsList');
    const emptyEl = $('emptyState');
    const spots = state.booklet.spots;

    syncBookletMetaUI();
    if (state.previewMode === 'roam' && FOX_ROAM) {
      FOX_ROAM.setSpots(spots);
    }

    if (spots.length === 0) {
      listEl.innerHTML = '';
      emptyEl.hidden = false;
      if ($('spotsListHeader')) $('spotsListHeader').hidden = true;
      return;
    }

    emptyEl.hidden = true;
    if ($('spotsListHeader')) $('spotsListHeader').hidden = false;
    const spotPageOffset = spots.length > 12 ? 4 : 3;
    listEl.innerHTML = spots
      .map((spot, idx) => {
        const pageNum = idx + spotPageOffset;
        const pageIdx = pageNum - 1;
        const isSelected = isDesktopStudio() && state.previewMode !== 'roam' && (state.stageIndex === pageIdx || (getSpreadPair(state.stageIndex).includes(pageIdx)));
        const catLabel = (DATA.CATEGORIES[spot.category] || DATA.CATEGORIES.general).label;
        const tagParts = [spot.landmarkName, spot.momentTag].filter(Boolean);
        const tagText = tagParts.length > 0 ? tagParts.join(' · ') : `${catLabel} · 南校区`;
        const imgSrc = getThumbUrl(spot);
        const firstChar = Array.from(String(spot.name || '折'))[0] || '折';

        return `
          <article class="spot-item ${isSelected ? 'selected' : ''}" draggable="true" data-spot-id="${spot.id}" data-spot-idx="${idx}" data-page-idx="${pageIdx}">
            <div class="spot-thumb-wrap">
              ${imgSrc ? `<img class="spot-thumb" src="${imgSrc}" alt="${escapeHtml(spot.name)}">` : `<div class="spot-thumb-empty">${escapeHtml(firstChar)}</div>`}
            </div>
            <div class="spot-info">
              <div class="spot-top-row">
                <h3 class="spot-name">${escapeHtml(spot.name)}${spot.isCover ? '<span class="spot-cover-badge">封面</span>' : ''}</h3>
                <span class="spot-page-num">${String(pageNum).padStart(2, '0')}</span>
              </div>
              <p class="spot-note-preview">${escapeHtml(spot.note || '点击添加地点短记')}</p>
              <div class="spot-meta-row">
                <span class="spot-walk-tag">${escapeHtml(tagText)}</span>
                <div class="spot-row-actions">
                  <button type="button" class="row-icon-btn" data-edit-spot="${spot.id}" title="编辑">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
                  </button>
                  <button type="button" class="row-icon-btn" data-move="up" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''} title="上移">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="18 15 12 9 6 15"/></svg>
                  </button>
                  <button type="button" class="row-icon-btn" data-move="down" data-idx="${idx}" ${idx === spots.length - 1 ? 'disabled' : ''} title="下移">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>
                  </button>
                </div>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // =========================================================================
  // Gallery Stage & Filmstrip (Museum-Lit A5 Showcase)
  // =========================================================================
  function revokePages(pages) {
    for (const p of pages || []) {
      if (p.dataUrl) URL.revokeObjectURL(p.dataUrl);
    }
  }

  function cleanupRenderedPages() {
    revokePages(state.renderedPages);
    state.renderedPages = [];
  }

  async function renderPreviewStage() {
    const token = ++previewRenderToken;
    const heroImg = $('a5HeroImg');
    const heroSkel = $('a5HeroSkeleton');
    const filmstrip = $('filmstrip');
    const gridEl = $('a5PreviewStream');

    if (state.booklet.spots.length === 0) {
      cleanupRenderedPages();
      heroImg.hidden = true;
      heroSkel.hidden = false;
      heroSkel.textContent = '添加第一个地点后，此处将实时生成 A5 排版预览';
      filmstrip.innerHTML = '';
      gridEl.innerHTML = '';
      $('stagePageTag').textContent = '00 / 00';
      $('stagePageName').textContent = '空白折页';
      return;
    }

    if (!state.renderedPages.length) {
      heroSkel.hidden = false;
      heroSkel.textContent = '正在排印 ISO A5 样张…';
    }

    const pages = await RENDERER.renderAllPages(state.booklet);
    // Cancel stale render if a newer render started while awaiting
    if (token !== previewRenderToken) {
      revokePages(pages);
      return;
    }

    cleanupRenderedPages();
    state.renderedPages = pages;

    if (state.stageIndex >= pages.length) {
      state.stageIndex = pages.length - 1;
    }

    // Populate Filmstrip
    filmstrip.innerHTML = pages
      .map(
        (p, idx) => `
        <button type="button" class="film-thumb ${idx === state.stageIndex ? 'active' : ''}" data-stage-idx="${idx}" title="${escapeHtml(p.label)}">
          <img src="${p.dataUrl}" alt="${escapeHtml(p.label)}">
        </button>
      `
      )
      .join('');

    // Populate Grid Overview
    gridEl.innerHTML = pages
      .map(
        (p, idx) => `
        <div class="a5-card-wrap" data-lightbox-idx="${idx}">
          <img src="${p.dataUrl}" alt="${escapeHtml(p.label)}">
        </div>
      `
      )
      .join('');

    updateStageDisplay(false);
  }

  // Real Book Spread Pagination on Desktop:
  // Cover (0) standalone -> [1, 2], [3, 4], [5, 6]... -> Back Cover (last) standalone if odd index!
  function getSpreadPair(idx) {
    const total = state.renderedPages.length;
    if (!total) return [0];
    if (!isDesktopStudio()) return [idx];
    if (idx <= 0) return [0];
    if (idx === total - 1 && total % 2 === 0) return [total - 1];
    // Interior spreads always start on odd index (1, 3, 5...)
    const left = idx % 2 === 1 ? idx : idx - 1;
    const right = left + 1;
    if (right < total - 1 || (right === total - 1 && total % 2 === 1)) {
      return [left, right];
    }
    return [left];
  }

  function updateStageDisplay(animate = true) {
    const pages = state.renderedPages;
    if (!pages.length) return;

    const pair = getSpreadPair(state.stageIndex);
    state.stageIndex = pair[0];

    const p = pages[pair[0]];
    const heroImg = $('a5HeroImg');
    const heroSkel = $('a5HeroSkeleton');
    const frame = $('a5HeroFrame');
    const secondFrame = $('a5SecondFrame');
    const secondImg = $('a5SecondImg');

    heroImg.src = p.dataUrl;
    heroImg.hidden = false;
    heroSkel.hidden = true;

    const showSpread = pair.length === 2;
    if (showSpread) {
      const p2 = pages[pair[1]];
      secondImg.src = p2.dataUrl;
      secondFrame.hidden = false;
      if (state.previewMode !== 'roam') {
        $('stagePageTag').textContent = `${String(p.pageNum).padStart(2, '0')}–${String(p2.pageNum).padStart(2, '0')} / ${String(pages.length).padStart(2, '0')}`;
        $('stagePageName').textContent = `${p.label} · ${p2.label}`;
      }
    } else {
      secondFrame.hidden = true;
      if (state.previewMode !== 'roam') {
        $('stagePageTag').textContent = `${String(p.pageNum).padStart(2, '0')} / ${String(pages.length).padStart(2, '0')}`;
        $('stagePageName').textContent = p.label;
      }
    }

    if (animate) {
      frame.classList.remove('flipping');
      void frame.offsetWidth;
      frame.classList.add('flipping');
      if (showSpread) {
        secondFrame.classList.remove('flipping');
        void secondFrame.offsetWidth;
        secondFrame.classList.add('flipping');
      }
    }

    $('btnStagePrev').disabled = pair[0] <= 0;
    $('btnStageNext').disabled = pair[pair.length - 1] >= pages.length - 1;

    $('filmstrip').querySelectorAll('.film-thumb').forEach((el) => {
      const i = Number(el.dataset.stageIdx);
      const isMatch = pair.includes(i);
      el.classList.toggle('active', isMatch);
      if (i === pair[0]) el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    });

    if (isDesktopStudio()) {
      $('spotsList').querySelectorAll('.spot-item').forEach((row) => {
        const pi = Number(row.dataset.pageIdx);
        row.classList.toggle('selected', pair.includes(pi));
      });
    }
  }

  function stepStage(delta) {
    const pages = state.renderedPages;
    if (!pages.length) return;
    if (!isDesktopStudio()) {
      setStageIndex(state.stageIndex + delta);
      return;
    }
    const pair = getSpreadPair(state.stageIndex);
    if (delta > 0) {
      const nextTarget = pair[pair.length - 1] + 1;
      if (nextTarget < pages.length) setStageIndex(nextTarget);
    } else {
      const prevTarget = pair[0] - 1;
      if (prevTarget >= 0) setStageIndex(prevTarget);
    }
  }

  function setStageIndex(idx) {
    if (!state.renderedPages.length) return;
    const clamped = Math.max(0, Math.min(idx, state.renderedPages.length - 1));
    const targetLeft = getSpreadPair(clamped)[0];
    if (targetLeft === state.stageIndex) return;
    state.stageIndex = targetLeft;
    updateStageDisplay(true);
  }

  function setPreviewMode(mode) {
    state.previewMode = mode;
    const sw = $('viewModeSwitch');
    if (sw) {
      sw.setAttribute('data-active', mode);
      sw.classList.remove('gliding');
      void sw.offsetWidth;
      sw.classList.add('gliding');
      clearTimeout(sw._glideTimer);
      sw._glideTimer = setTimeout(() => sw.classList.remove('gliding'), 380);
      sw.querySelectorAll('.mode-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.mode === mode);
      });
    }

    const isSingle = mode === 'single';
    const isGrid = mode === 'grid';
    const isRoam = mode === 'roam';

    $('stageSingleWrap').hidden = !isSingle;
    $('filmstripWrap').hidden = !isSingle;
    $('a5PreviewStream').hidden = !isGrid;
    if ($('foxRoamWrap')) $('foxRoamWrap').hidden = !isRoam;
    if ($('viewPreview')) $('viewPreview').classList.toggle('is-roam-mode', isRoam);
    document.body.classList.toggle('mobile-roam-active', isRoam);

    if (isRoam && FOX_ROAM && $('foxRoamWrap')) {
      const ms = CAMPUS_MAP ? CAMPUS_MAP.getStyle(state.booklet.mapStyle || 'woolfelt') : { icon: '🦊', charName: '小狐狸' };
      $('stagePageTag').textContent = `${ms.icon} ROAM`;
      $('stagePageName').textContent = `${ms.charName}漫游 · 南校区`;
      FOX_ROAM.mount($('foxRoamWrap'), {
        styleId: state.booklet.mapStyle || 'woolfelt',
        onStyleChange: (newStyleId) => {
          applyMapStyle(newStyleId, true);
          const nextSt = CAMPUS_MAP.getStyle(newStyleId);
          $('stagePageTag').textContent = `${nextSt.icon} ROAM`;
          $('stagePageName').textContent = `${nextSt.charName}漫游 · 南校区`;
          showToast(`已切换为「${nextSt.icon} ${nextSt.name}」`);
        },
        onViewSpotPage: (spotIdx) => {
          const offset = state.booklet.spots.length > 12 ? 3 : 2;
          setPreviewMode('single');
          if (!isDesktopStudio()) switchTab('preview');
          if (state.renderedPages.length === 0) {
            renderPreviewStage().then(() => setStageIndex(spotIdx + offset));
          } else {
            setStageIndex(spotIdx + offset);
          }
        },
        onEditSpot: (spotId) => openSpotSheet(spotId)
      });
      FOX_ROAM.setSpots(state.booklet.spots);
      requestAnimationFrame(() => FOX_ROAM.start());
    } else {
      if (FOX_ROAM) FOX_ROAM.stop();
      if (state.renderedPages.length > 0) {
        updateStageDisplay(false);
      } else if (state.booklet.spots.length > 0) {
        renderPreviewStage();
      }
    }
  }

  function switchTab(tab) {
    if (state.activeTab === tab) return;
    state.activeTab = tab;

    const seg = $('mainSegmented');
    seg.setAttribute('data-active', tab);
    seg.classList.remove('gliding');
    void seg.offsetWidth;
    seg.classList.add('gliding');
    clearTimeout(seg._glideTimer);
    seg._glideTimer = setTimeout(() => seg.classList.remove('gliding'), 380);
    seg.querySelectorAll('.seg-btn').forEach((btn) => {
      const isMatch = btn.dataset.tab === tab;
      btn.classList.toggle('active', isMatch);
      btn.setAttribute('aria-selected', String(isMatch));
    });

    $('viewEdit').classList.toggle('active', tab === 'edit');
    $('viewPreview').classList.toggle('active', tab === 'preview' || tab === 'roam');

    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (tab === 'roam') {
      setPreviewMode('roam');
    } else if (tab === 'preview') {
      if (state.previewMode === 'roam') setPreviewMode('single');
      else if (FOX_ROAM) FOX_ROAM.stop();
      renderPreviewStage();
    } else {
      document.body.classList.remove('mobile-roam-active');
      if (FOX_ROAM) FOX_ROAM.stop();
    }
  }

  // =========================================================================
  // iOS Bottom Sheets
  // =========================================================================
  function openSheet(sheetId) {
    if (state.activeSheet && state.activeSheet !== sheetId) {
      $(state.activeSheet).classList.remove('open');
    }
    state.activeSheet = sheetId;
    document.body.classList.add('sheet-open');
    $('appShell').inert = true;
    $('sheetBackdrop').classList.add('visible');
    requestAnimationFrame(() => $(sheetId).classList.add('open'));
  }

  function closeAllSheets() {
    if (state.activeSheet) $(state.activeSheet).classList.remove('open');
    state.activeSheet = null;
    $('sheetBackdrop').classList.remove('visible');
    document.body.classList.remove('sheet-open');
    if ($('lightbox').hidden) $('appShell').inert = false;
  }

  // =========================================================================
  // Bookshelf (Multi-Booklet Management)
  // =========================================================================
  function openBookshelfSheet() {
    renderBookshelfList();
    openSheet('sheetBookshelf');
  }

  function renderBookshelfList() {
    const listEl = $('bookshelfList');
    if (!listEl || !state.shelf) return;
    const booklets = state.shelf.booklets || [];
    listEl.innerHTML = booklets
      .map((b) => {
        const isActive = b.id === state.booklet.id;
        const count = (b.spots && b.spots.length) || 0;
        return `
          <div class="shelf-card ${isActive ? 'active' : ''}" data-book-id="${b.id}">
            <div class="shelf-card-info">
              <strong>${escapeHtml(b.title || '未命名折页')}</strong>
              <small>湖南工程学院南校区 · 收录 ${count} 处地点</small>
            </div>
            <div class="shelf-card-actions">
              ${isActive ? '<span class="shelf-active-tag">当前</span>' : ''}
              ${booklets.length > 1 ? `<button type="button" class="shelf-del-btn" data-del-book="${b.id}">删除</button>` : ''}
            </div>
          </div>
        `;
      })
      .join('');
  }

  function switchBooklet(bookId) {
    if (!state.shelf) return;
    const target = state.shelf.booklets.find((b) => b.id === bookId);
    if (!target) return;
    state.booklet = target;
    state.shelf.activeId = target.id;
    state.stageIndex = 0;
    applyTheme(target.theme || 'iceblue', false);
    applyMapStyle(target.mapStyle || 'woolfelt', false);
    renderSpotsList();
    STORAGE.saveShelf(state.shelf).catch(() => {});
    closeAllSheets();
    schedulePreviewRefresh();
    showToast(`已切换至「${target.title || '未命名折页'}」`);
  }

  function createNewBookletOnShelf() {
    const newBook = {
      id: `book-${Date.now()}`,
      updatedAt: Date.now(),
      isDemo: false,
      theme: state.booklet.theme || 'iceblue',
      title: '新校园折页',
      subtitle: '',
      author: state.booklet.author || '',
      spots: []
    };
    state.shelf.booklets.unshift(newBook);
    switchBooklet(newBook.id);
    showToast('已新建空白折页');
  }

  // =========================================================================
  // Spot Add / Edit Sheet + Zoomable Wool-Felt Campus Map Pin Picker
  // =========================================================================
  function buildQuickLocPills() {
    const lmRow = $('landmarkQuickPills');
    if (lmRow && CAMPUS_MAP) {
      const labelHtml = '<span class="scheme-a-label">校内地标</span>';
      const btns = CAMPUS_MAP.LANDMARKS.map(
        (lm) => `<button type="button" class="area-pill" data-landmark-id="${lm.id}">${escapeHtml(lm.name)}</button>`
      ).join('');
      lmRow.innerHTML = labelHtml + btns;
    }
    const momentRow = $('momentQuickPills');
    if (momentRow && CAMPUS_MAP) {
      const labelHtml = '<span class="scheme-a-label">出没标签</span>';
      const btns = CAMPUS_MAP.MOMENT_PRESETS.map(
        (m) => `<button type="button" class="walk-pill" data-moment="${escapeHtml(m)}">${escapeHtml(m)}</button>`
      ).join('');
      momentRow.innerHTML = labelHtml + btns;
    }
  }

  function resetPinView() {
    pinView = { zoom: 1, panX: 0, panY: 0 };
  }

  function clampPinView(cw, ch) {
    const maxPanX = Math.max(0, cw * (pinView.zoom - 1));
    const maxPanY = Math.max(0, ch * (pinView.zoom - 1));
    pinView.panX = Math.max(-maxPanX, Math.min(0, pinView.panX));
    pinView.panY = Math.max(-maxPanY, Math.min(0, pinView.panY));
  }

  function focusPinViewOn(nx, ny, targetZoom = 1.75) {
    const canvas = $('pinPickerCanvas');
    if (!canvas) return;
    const cw = canvas.width;
    const ch = canvas.height;
    pinView.zoom = Math.max(1, Math.min(3.2, targetZoom));
    pinView.panX = cw * 0.5 - nx * cw * pinView.zoom;
    pinView.panY = ch * 0.5 - ny * ch * pinView.zoom;
    clampPinView(cw, ch);
  }

  function openSpotSheet(spotId = null) {
    state.editingSpotId = spotId;

    if (spotId) {
      const existing = state.booklet.spots.find((s) => s.id === spotId);
      if (!existing) return;
      const norm = CAMPUS_MAP.spotToNorm(existing);
      state.draftSpot = {
        ...existing,
        nx: norm.nx,
        ny: norm.ny,
        landmarkId: existing.landmarkId || '',
        landmarkName: existing.landmarkName || '',
        momentTag: existing.momentTag || '',
        focusY: typeof existing.focusY === 'number' ? existing.focusY : 50,
        isLocated: existing.isLocated !== false
      };
      $('sheetSpotTitle').textContent = '编辑地点';
      $('btnDeleteSpot').hidden = false;
      focusPinViewOn(norm.nx, norm.ny, 1.45);
    } else {
      state.draftSpot = {
        id: `spot-${Date.now()}`,
        name: '',
        category: 'food',
        landmarkId: '',
        landmarkName: '',
        momentTag: '',
        note: pickPrompt('food'),
        date: formatToday(),
        nx: 0.39,
        ny: 0.70,
        focusY: 50,
        isLocated: false,
        isCover: false,
        photoBlob: null
      };
      $('sheetSpotTitle').textContent = '记录地点';
      $('btnDeleteSpot').hidden = true;
      resetPinView();
    }

    $('inputPoiSearch').value = state.draftSpot.name;
    $('btnClearPoi').hidden = !state.draftSpot.name;
    $('poiResults').hidden = true;

    setDraftCategory(state.draftSpot.category, false);
    $('inputSpotNote').value = state.draftSpot.note || '';
    if ($('inputSpotDate')) $('inputSpotDate').value = dotDateToIso(state.draftSpot.date || formatToday());
    if ($('inputSpotCover')) $('inputSpotCover').checked = !!state.draftSpot.isCover;
    updateCharCounter();
    updatePhotoPreviewUI();
    updateLocReadout();
    syncQuickLocUI();

    openSheet('sheetSpot');
    if (CAMPUS_MAP && CAMPUS_MAP.loadMapImage) {
      CAMPUS_MAP.loadMapImage(state.booklet.mapStyle || 'woolfelt').then(() => drawPinPicker()).catch(() => {});
    }
    setTimeout(drawPinPicker, 60);
  }

  function formatToday() {
    const d = new Date();
    return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  }

  function dotDateToIso(str) {
    const m = String(str || '').match(/(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})/);
    if (!m) return formatToday().replace(/\./g, '-');
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  }

  function isoToDotDate(str) {
    const m = String(str || '').match(/(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[1]}.${m[2]}.${m[3]}` : formatToday();
  }

  function pickPrompt(category) {
    const pool = DATA.PROMPT_POOLS[category] || DATA.PROMPT_POOLS.general;
    let nextIdx = Math.floor(Math.random() * pool.length);
    if (pool.length > 1 && nextIdx === state.lastPromptIdx) {
      nextIdx = (nextIdx + 1) % pool.length;
    }
    state.lastPromptIdx = nextIdx;
    return pool[nextIdx];
  }

  function isUntouchedPrompt(text) {
    const trimmed = String(text || '').trim();
    if (!trimmed) return true;
    for (const pool of Object.values(DATA.PROMPT_POOLS)) {
      if (pool.includes(trimmed)) return true;
    }
    return false;
  }

  function setDraftCategory(cat, refreshPromptIfEmpty = true) {
    const valid = DATA.CATEGORIES[cat] ? cat : 'general';
    state.draftSpot.category = valid;
    $('spotCategoryBadge').textContent = DATA.CATEGORIES[valid].label;

    $('categoryPills').querySelectorAll('.cat-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.cat === valid);
    });

    if (refreshPromptIfEmpty && isUntouchedPrompt($('inputSpotNote').value)) {
      $('inputSpotNote').value = pickPrompt(valid);
      updateCharCounter();
    }
  }

  function updateCharCounter() {
    const len = Array.from($('inputSpotNote').value).length;
    const el = $('charCounter');
    el.textContent = `${len} / 30`;
    el.classList.toggle('near', len >= 24 && len < 30);
    el.classList.toggle('full', len >= 30);
  }

  function updatePhotoPreviewUI() {
    const blob = state.draftSpot.photoBlob;
    const img = $('spotPhotoPreview');
    const ph = $('photoPlaceholder');
    const dz = $('photoDropzone');
    const actionChips = $('photoActionChips');
    const focusRow = $('photoFocusRow');
    const focusInput = $('inputPhotoFocusY');
    const focusVal = $('photoFocusVal');
    const exifBadge = $('exifBadge');
    const fy = typeof state.draftSpot.focusY === 'number' ? state.draftSpot.focusY : 50;

    if (blob) {
      const url = URL.createObjectURL(blob);
      img.onload = () => URL.revokeObjectURL(url);
      img.src = url;
      img.style.objectPosition = `50% ${fy}%`;
      img.hidden = false;
      ph.hidden = true;
      if (actionChips) actionChips.hidden = false;
      if (focusRow) focusRow.hidden = false;
      if (focusInput) focusInput.value = fy;
      if (focusVal) focusVal.textContent = `${fy}%`;
      dz.classList.add('has-photo');
    } else {
      img.hidden = true;
      img.removeAttribute('src');
      ph.hidden = false;
      if (actionChips) actionChips.hidden = true;
      if (focusRow) focusRow.hidden = true;
      dz.classList.remove('has-photo');
    }

    if (exifBadge) exifBadge.hidden = true;
  }

  function syncQuickLocUI() {
    if (!state.draftSpot) return;
    if ($('landmarkQuickPills')) {
      $('landmarkQuickPills').querySelectorAll('[data-landmark-id]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.landmarkId === state.draftSpot.landmarkId);
      });
    }
    if ($('momentQuickPills')) {
      $('momentQuickPills').querySelectorAll('[data-moment]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.moment === state.draftSpot.momentTag);
      });
    }
  }

  function updateLocReadout() {
    const el = $('spotLocReadout');
    if (!el) return;
    if (state.draftSpot && state.draftSpot.isLocated === false) {
      el.textContent = '未标点 · 点地图或下方建筑';
      return;
    }
    const parts = [state.draftSpot.landmarkName || '南校区自选点', state.draftSpot.momentTag].filter(Boolean);
    el.textContent = parts.join(' · ');
  }

  function drawPinPicker() {
    const canvas = $('pinPickerCanvas');
    if (!canvas || !state.draftSpot || !CAMPUS_MAP) return;
    const ctx = canvas.getContext('2d');
    const cw = canvas.width;
    const ch = canvas.height;
    clampPinView(cw, ch);

    ctx.clearRect(0, 0, cw, ch);
    ctx.save();
    ctx.translate(pinView.panX, pinView.panY);
    ctx.scale(pinView.zoom, pinView.zoom);

    CAMPUS_MAP.drawBaseMap(ctx, 0, 0, cw, ch, { styleId: state.booklet.mapStyle || 'woolfelt', radius: 0 });

    const invZ = 1 / pinView.zoom;

    // 24 Campus Landmarks (subtle felt dots + labels when zoomed in or selected)
    for (const lm of CAMPUS_MAP.LANDMARKS) {
      const lx = lm.nx * cw;
      const ly = lm.ny * ch;
      const isActiveLm = state.draftSpot.landmarkId === lm.id;

      ctx.fillStyle = isActiveLm ? '#C67B3C' : 'rgba(138, 90, 43, 0.52)';
      ctx.beginPath();
      ctx.arc(lx, ly, (isActiveLm ? 7.5 : 4.5) * invZ, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 248, 235, 0.92)';
      ctx.lineWidth = 1.8 * invZ;
      ctx.stroke();

      if (pinView.zoom >= 1.35 || isActiveLm) {
        const fontSize = Math.round(13 * invZ);
        ctx.font = `700 ${fontSize}px -apple-system, "PingFang SC", sans-serif`;
        const tw = ctx.measureText(lm.name).width;
        const padX = 6 * invZ;
        const boxH = 19 * invZ;
        const bx = lx - tw / 2 - padX;
        const by = ly - 26 * invZ;

        ctx.fillStyle = isActiveLm ? 'rgba(198, 123, 60, 0.94)' : 'rgba(255, 248, 235, 0.88)';
        ctx.beginPath();
        ctx.roundRect(bx, by, tw + padX * 2, boxH, 6 * invZ);
        ctx.fill();

        ctx.fillStyle = isActiveLm ? '#FFFFFF' : '#5A3A1A';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(lm.name, lx, by + boxH / 2);
      }
    }

    // Existing booklet spots muted pins
    state.booklet.spots.forEach((s, idx) => {
      if (s.id === state.draftSpot.id) return;
      const n = CAMPUS_MAP.spotToNorm(s);
      const sx = n.nx * cw;
      const sy = n.ny * ch;
      ctx.fillStyle = 'rgba(74, 46, 20, 0.58)';
      ctx.beginPath();
      ctx.arc(sx, sy, 9 * invZ, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFF9EF';
      ctx.lineWidth = 2 * invZ;
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${Math.round(9.5 * invZ)}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(idx + 1).padStart(2, '0'), sx, sy + 0.5 * invZ);
    });

    // Active draft spot glowing pin
    if (state.draftSpot.isLocated !== false) {
      const px = state.draftSpot.nx * cw;
      const py = state.draftSpot.ny * ch;
      const theme = DATA.THEMES[state.booklet.theme] || DATA.THEMES.iceblue;

      ctx.fillStyle = 'rgba(255, 248, 232, 0.55)';
      ctx.beginPath();
      ctx.arc(px, py, 22 * invZ, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = theme.accent;
      ctx.beginPath();
      ctx.arc(px, py, 12.5 * invZ, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3.2 * invZ;
      ctx.stroke();
    }

    ctx.restore();
  }

  function placeDraftPinAtClient(clientX, clientY) {
    if (!CAMPUS_MAP || !state.draftSpot) return;
    const canvas = $('pinPickerCanvas');
    const rect = canvas.getBoundingClientRect();
    const cx = ((clientX - rect.left) / rect.width) * canvas.width;
    const cy = ((clientY - rect.top) / rect.height) * canvas.height;

    const worldX = (cx - pinView.panX) / pinView.zoom;
    const worldY = (cy - pinView.panY) / pinView.zoom;
    const nx = Math.max(0.03, Math.min(0.97, worldX / canvas.width));
    const ny = Math.max(0.03, Math.min(0.97, worldY / canvas.height));

    state.draftSpot.nx = nx;
    state.draftSpot.ny = ny;
    state.draftSpot.isLocated = true;

    const hit = CAMPUS_MAP.findNearestLandmark(nx, ny, 0.048);
    if (hit) {
      state.draftSpot.landmarkId = hit.landmark.id;
      state.draftSpot.landmarkName = hit.landmark.name;
      if (!$('inputPoiSearch').value.trim()) {
        state.draftSpot.name = hit.landmark.name;
        $('inputPoiSearch').value = hit.landmark.name;
        $('btnClearPoi').hidden = false;
        setDraftCategory(hit.landmark.category, true);
      }
    } else {
      state.draftSpot.landmarkId = '';
      state.draftSpot.landmarkName = '';
    }

    updateLocReadout();
    syncQuickLocUI();
    drawPinPicker();
  }

  function runPoiSearch(keyword) {
    const q = keyword.trim();
    const box = $('poiResults');
    if (!q) {
      box.hidden = true;
      return;
    }

    const items = [];
    if (CAMPUS_MAP) {
      for (const lm of CAMPUS_MAP.LANDMARKS) {
        if (lm.name.includes(q) || lm.desc.includes(q) || lm.group.includes(q)) {
          items.push({
            name: lm.name,
            address: lm.desc,
            category: lm.category,
            landmarkId: lm.id,
            landmarkName: lm.name,
            nx: lm.nx,
            ny: lm.ny
          });
        }
      }
    }

    items.push({
      name: q,
      address: '使用此名称并在下方羊毛毡地图上自由标点',
      category: DATA.mapPoiCategory('', '', q),
      isCustom: true
    });

    box.innerHTML = items
      .map((item, idx) => {
        const catLabel = (DATA.CATEGORIES[item.category] || DATA.CATEGORIES.general).label;
        return `
          <button type="button" class="poi-option" data-poi-idx="${idx}">
            <div class="poi-opt-main">
              <strong>${escapeHtml(item.name)}</strong>
              <small>${escapeHtml(item.address)}</small>
            </div>
            <span class="poi-opt-tag">${item.isCustom ? '自由落点' : catLabel}</span>
          </button>
        `;
      })
      .join('');

    box._items = items;
    box.hidden = false;
  }

  // =========================================================================
  // Export Sheet
  // =========================================================================
  async function openExportSheet() {
    if (state.booklet.spots.length === 0) {
      showToast('请先添加至少一处地点');
      return;
    }

    openSheet('sheetExport');
    const progressEl = $('renderProgress');
    const barFill = $('progressBarFill');
    const progressText = $('progressText');
    const gallery = $('exportGallery');

    progressEl.hidden = false;
    gallery.innerHTML = '';
    barFill.style.width = '10%';
    progressText.textContent = '正在排印 A5 折页…';

    cleanupRenderedPages();
    const pages = await RENDERER.renderAllPages(state.booklet, (done, total) => {
      barFill.style.width = `${Math.round((done / total) * 100)}%`;
      progressText.textContent = `已排印 ${done} / ${total} 页…`;
    });

    state.renderedPages = pages;
    progressEl.hidden = true;

    const total = pages.length;
    gallery.innerHTML = pages
      .map(
        (p, idx) => `
        <div class="export-card-item">
          <img src="${p.dataUrl}" alt="${escapeHtml(p.label)}" data-lightbox-idx="${idx}">
          <div class="export-card-caption">
            <span>${escapeHtml(p.label)}</span>
            <span>${String(p.pageNum).padStart(2, '0')} / ${String(total).padStart(2, '0')}</span>
          </div>
        </div>
      `
      )
      .join('');

    const inWeChat = isWeChatOrQQ();
    const testFile = new File([pages[0].blob], 'test.jpg', { type: 'image/jpeg' });
    const canShareFiles = !inWeChat && !!(navigator.canShare && navigator.canShare({ files: [testFile] }));
    $('nativeShareText').textContent = inWeChat
      ? `微信内请长按下方高清图保存`
      : canShareFiles
        ? `分享并保存全部 ${total} 页至相册`
        : `长按下方页面保存，或逐张下载`;

    const envTip = $('exportEnvTip');
    if (envTip && inWeChat) {
      envTip.innerHTML = '微信提示：长按任意高清页即可<strong>直接保存至手机相册</strong>；如需下载 PDF，请点击右上角「在浏览器中打开」。';
    }
  }

  let currentPosterData = null;

  function cleanupPosterData() {
    if (currentPosterData && currentPosterData.dataUrl) {
      try { URL.revokeObjectURL(currentPosterData.dataUrl); } catch (_) {}
    }
    currentPosterData = null;
  }

  async function openPosterSheet() {
    if (state.booklet.spots.length === 0) {
      showToast('请先添加至少一处地点');
      return;
    }
    openSheet('sheetPoster');
    const loadingEl = $('posterLoading');
    const imgEl = $('posterPreviewImg');
    const hintEl = $('posterSaveHint');
    const saveBtn = $('btnSavePoster');
    if (loadingEl) loadingEl.hidden = false;
    if (imgEl) imgEl.hidden = true;

    cleanupPosterData();
    try {
      const poster = await RENDERER.renderFootprintPoster(state.booklet);
      currentPosterData = poster;
      if (imgEl) {
        imgEl.src = poster.dataUrl;
        imgEl.hidden = false;
      }
      if (loadingEl) loadingEl.hidden = true;
      const inWeChat = isWeChatOrQQ();
      if (hintEl) {
        hintEl.textContent = inWeChat
          ? '微信内请直接「长按上方海报」保存到相册或转发朋友圈 / 小红书'
          : '长按上方海报或点击下方按钮即可保存高清 9:16 竖屏海报';
      }
      if (saveBtn) {
        saveBtn.textContent = inWeChat ? '已生成 · 长按上方图片存相册' : '保存 / 分享高清海报';
      }
    } catch (_) {
      if (loadingEl) loadingEl.textContent = '海报生成失败，请重试';
      showToast('海报生成失败，请重试');
    }
  }

  async function handleSavePoster() {
    if (!currentPosterData || !currentPosterData.blob) return;
    if (isWeChatOrQQ()) {
      showToast('请直接长按上方海报图片，选择「保存到手机」或「发送给朋友」');
      return;
    }
    const filename = `${state.booklet.title || '折页'}-校园足迹海报.jpg`;
    const file = new File([currentPosterData.blob], filename, { type: 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ title: `${state.booklet.title || '折页'} · 校园足迹海报`, files: [file] });
        showToast('已拉起系统分享面板');
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    triggerDownload(currentPosterData.blob, filename);
    showToast('9:16 校园足迹海报已开始下载');
  }

  async function handleNativeShare() {
    if (!state.renderedPages.length) return;
    const files = state.renderedPages.map(
      (p) =>
        new File(
          [p.blob],
          `${state.booklet.title || '折页'}-${String(p.pageNum).padStart(2, '0')}.jpg`,
          { type: 'image/jpeg' }
        )
    );
    if (navigator.canShare && navigator.canShare({ files })) {
      try {
        await navigator.share({ title: state.booklet.title || '折页', files });
        showToast('已拉起系统分享面板');
      } catch (err) {
        if (err && err.name !== 'AbortError') showToast('请长按下方高清图保存到相册');
      }
    } else {
      showToast('请长按下方高清图存相册，或点「逐张下载」');
    }
  }

  async function handleExportPdf() {
    if (!state.renderedPages.length) return;
    showToast('正在打包 A5 单页阅读 PDF…');
    try {
      const pdfBlob = await RENDERER.buildA5PdfBlob(state.renderedPages);
      triggerDownload(pdfBlob, `${state.booklet.title || '折页'}-A5阅读版.pdf`);
      showToast('A5 单页阅读 PDF 已开始下载');
    } catch (_) {
      showToast('PDF 打包失败，请重试');
    }
  }

  async function handleExportA4Booklet() {
    if (!state.renderedPages.length) return;
    showToast('正在按骑马钉拼版生成 A4 对折打印版 PDF…');
    try {
      const pdfBlob = await RENDERER.buildA4SaddleStitchPdfBlob(state.renderedPages, state.booklet);
      triggerDownload(pdfBlob, `${state.booklet.title || '折页'}-A4双面对折打印版.pdf`);
      showToast('A4 对折打印版 PDF 已开始下载');
    } catch (_) {
      showToast('对折版 PDF 打包失败，请重试');
    }
  }

  function handleDownloadAllImgs() {
    if (!state.renderedPages.length) return;
    state.renderedPages.forEach((p, idx) => {
      setTimeout(() => {
        triggerDownload(p.blob, `${state.booklet.title || '折页'}-${String(p.pageNum).padStart(2, '0')}.jpg`);
      }, idx * 240);
    });
    showToast(`正在依次下载 ${state.renderedPages.length} 张高清 A5 图`);
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function openLightbox(idx) {
    if (!state.renderedPages.length) return;
    state.lightboxIndex = Math.max(0, Math.min(idx, state.renderedPages.length - 1));
    updateLightboxUI();
    $('lightbox').hidden = false;
    $('appShell').inert = true;
  }

  function closeLightbox() {
    $('lightbox').hidden = true;
    if (!state.activeSheet) $('appShell').inert = false;
  }

  function updateLightboxUI() {
    const p = state.renderedPages[state.lightboxIndex];
    if (!p) return;
    $('lightboxImg').src = p.dataUrl;
    $('lightboxCounter').textContent = `${String(p.pageNum).padStart(2, '0')} / ${String(state.renderedPages.length).padStart(2, '0')}`;
  }

  // =========================================================================
  // Events
  // =========================================================================
  function bindEvents() {
    $('mainSegmented').addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (btn) switchTab(btn.dataset.tab);
    });

    $('themeSwatchGroup').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-theme-id]');
      if (!btn) return;
      const id = btn.dataset.themeId;
      applyTheme(id, true);
      showToast(`已切换为「${DATA.THEMES[id].fullName}」`);
    });

    $('viewModeSwitch').addEventListener('click', (e) => {
      const btn = e.target.closest('.mode-btn');
      if (btn) setPreviewMode(btn.dataset.mode);
    });

    $('btnStagePrev').addEventListener('click', () => stepStage(-1));
    $('btnStageNext').addEventListener('click', () => stepStage(1));

    $('a5HeroFrame').addEventListener('click', () => openLightbox(state.stageIndex));
    $('a5SecondFrame').addEventListener('click', () => {
      const pair = getSpreadPair(state.stageIndex);
      openLightbox(pair.length === 2 ? pair[1] : pair[0]);
    });

    $('filmstrip').addEventListener('click', (e) => {
      const thumb = e.target.closest('[data-stage-idx]');
      if (thumb) setStageIndex(Number(thumb.dataset.stageIdx));
    });

    // Keyboard Navigation & Escape Accessibility (Lightbox + Sheets + Stage)
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!$('lightbox').hidden) {
          closeLightbox();
          return;
        }
        if (state.activeSheet) {
          closeAllSheets();
          return;
        }
      }
      if (!$('lightbox').hidden) {
        if (e.key === 'ArrowLeft' && state.lightboxIndex > 0) {
          state.lightboxIndex--;
          updateLightboxUI();
        } else if (e.key === 'ArrowRight' && state.lightboxIndex < state.renderedPages.length - 1) {
          state.lightboxIndex++;
          updateLightboxUI();
        }
        return;
      }
      if (state.activeSheet) return;
      if (state.previewMode === 'roam') return;
      if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
      if (e.key === 'ArrowLeft') stepStage(-1);
      if (e.key === 'ArrowRight') stepStage(1);
    });

    // Bookshelf Events
    if ($('btnBookshelf')) $('btnBookshelf').addEventListener('click', openBookshelfSheet);
    if ($('btnNewBooklet')) $('btnNewBooklet').addEventListener('click', createNewBookletOnShelf);
    if ($('bookshelfList')) {
      $('bookshelfList').addEventListener('click', (e) => {
        const delBtn = e.target.closest('[data-del-book]');
        if (delBtn) {
          e.stopPropagation();
          const delId = delBtn.dataset.delBook;
          const idx = state.shelf.booklets.findIndex((b) => b.id === delId);
          if (idx < 0 || state.shelf.booklets.length <= 1) return;
          const removed = state.shelf.booklets[idx];
          state.shelf.booklets.splice(idx, 1);
          if (state.booklet.id === delId) {
            state.booklet = state.shelf.booklets[0];
            state.shelf.activeId = state.booklet.id;
            state.stageIndex = 0;
            applyTheme(state.booklet.theme || 'iceblue', false);
            renderSpotsList();
            schedulePreviewRefresh();
          }
          STORAGE.saveShelf(state.shelf).catch(() => {});
          renderBookshelfList();
          showToast(`已删除「${removed.title || '未命名折页'}」`, () => {
            state.shelf.booklets.splice(idx, 0, removed);
            STORAGE.saveShelf(state.shelf).catch(() => {});
            renderBookshelfList();
            showToast('已恢复该折页');
          });
          return;
        }
        const card = e.target.closest('[data-book-id]');
        if (card) switchBooklet(card.dataset.bookId);
      });
    }

    // Drag-and-Drop Reorder on Left Spots List
    let dragFromIdx = null;
    $('spotsList').addEventListener('dragstart', (e) => {
      const row = e.target.closest('.spot-item');
      if (!row) return;
      dragFromIdx = Number(row.dataset.spotIdx);
      row.classList.add('dragging-row');
      e.dataTransfer.effectAllowed = 'move';
    });
    $('spotsList').addEventListener('dragover', (e) => {
      if (dragFromIdx === null) return;
      e.preventDefault();
      const row = e.target.closest('.spot-item');
      $('spotsList').querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
      if (row && Number(row.dataset.spotIdx) !== dragFromIdx) {
        row.classList.add('drag-over');
      }
    });
    $('spotsList').addEventListener('drop', (e) => {
      if (dragFromIdx === null) return;
      e.preventDefault();
      const row = e.target.closest('.spot-item');
      $('spotsList').querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
      if (!row) return;
      const toIdx = Number(row.dataset.spotIdx);
      if (toIdx !== dragFromIdx && toIdx >= 0) {
        const [moved] = state.booklet.spots.splice(dragFromIdx, 1);
        state.booklet.spots.splice(toIdx, 0, moved);
        renderSpotsList();
        scheduleSave();
        schedulePreviewRefresh();
      }
    });
    $('spotsList').addEventListener('dragend', () => {
      dragFromIdx = null;
      $('spotsList').querySelectorAll('.dragging-row, .drag-over').forEach((el) => {
        el.classList.remove('dragging-row', 'drag-over');
      });
    });

    // Cover Meta Inputs (Keep isDemo true until spots are edited/added so user can still one-tap clear demo spots)
    $('inputBookTitle').addEventListener('input', (e) => {
      state.booklet.title = e.target.value;
      scheduleSave();
      schedulePreviewRefresh();
    });
    $('inputBookSub').addEventListener('input', (e) => {
      state.booklet.subtitle = e.target.value;
      scheduleSave();
      const last = RENDERER.getExpectedTotalPages(state.booklet) - 1;
      schedulePreviewRefresh([0, last]);
    });
    $('inputBookAuthor').addEventListener('input', (e) => {
      state.booklet.author = e.target.value;
      scheduleSave();
      const last = RENDERER.getExpectedTotalPages(state.booklet) - 1;
      schedulePreviewRefresh([0, last]);
    });

    $('btnClearDemo').addEventListener('click', () => {
      state.booklet.isDemo = false;
      state.booklet.title = '我的校园折页';
      state.booklet.subtitle = '';
      state.booklet.spots = [];
      state.stageIndex = 0;
      renderSpotsList();
      scheduleSave();
      schedulePreviewRefresh();
      showToast('已新建空白折页');
    });

    $('btnAddSpotTop').addEventListener('click', () => openSpotSheet(null));
    $('btnAddSpotEmpty').addEventListener('click', () => openSpotSheet(null));
    $('btnQuickAdd').addEventListener('click', () => openSpotSheet(null));
    if ($('btnRestoreDemo')) {
      $('btnRestoreDemo').addEventListener('click', async () => {
        state.booklet = await DATA.buildSampleBooklet();
        state.stageIndex = 0;
        applyTheme(state.booklet.theme, false);
        renderSpotsList();
        scheduleSave();
        schedulePreviewRefresh();
        showToast('已载入示例册子');
      });
    }

    $('spotsList').addEventListener('click', (e) => {
      const editBtn = e.target.closest('[data-edit-spot]');
      if (editBtn) {
        e.stopPropagation();
        openSpotSheet(editBtn.dataset.editSpot);
        return;
      }

      const moveBtn = e.target.closest('[data-move]');
      if (moveBtn) {
        e.stopPropagation();
        const idx = Number(moveBtn.dataset.idx);
        const swap = moveBtn.dataset.move === 'up' ? idx - 1 : idx + 1;
        const arr = state.booklet.spots;
        if (swap >= 0 && swap < arr.length) {
          [arr[idx], arr[swap]] = [arr[swap], arr[idx]];
          state.stageIndex = swap + 2;
          renderSpotsList();
          scheduleSave();
          schedulePreviewRefresh();
        }
        return;
      }

      const item = e.target.closest('.spot-item');
      if (!item) return;

      // On Desktop: clicking row walks the fox if in roam mode, otherwise glides the A5 gallery right to that page!
      // On Mobile: clicking row opens edit sheet directly.
      if (isDesktopStudio()) {
        if (state.previewMode === 'roam' && FOX_ROAM) {
          FOX_ROAM.walkFoxToSpot(Number(item.dataset.spotIdx));
        } else {
          if (state.previewMode === 'grid') setPreviewMode('single');
          setStageIndex(Number(item.dataset.pageIdx));
        }
      } else {
        openSpotSheet(item.dataset.spotId);
      }
    });

    $('spotsList').addEventListener('dblclick', (e) => {
      const item = e.target.closest('.spot-item');
      if (item) openSpotSheet(item.dataset.spotId);
    });

    $('sheetBackdrop').addEventListener('click', closeAllSheets);
    document.querySelectorAll('[data-close-sheet]').forEach((btn) => {
      btn.addEventListener('click', closeAllSheets);
    });

    // Photo Import Pipeline (Compress 1800px@0.82 + Read Date)
    $('inputSpotPhoto').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      showToast('正在处理照片…');
      try {
        const { blob, exif } = await EXIF.processImportedPhoto(file);
        state.draftSpot.photoBlob = blob;
        if (exif && exif.date) {
          state.draftSpot.date = exif.date;
          if ($('inputSpotDate')) $('inputSpotDate').value = dotDateToIso(exif.date);
        }
        showToast('照片已添加');
        updatePhotoPreviewUI();
      } catch (err) {
        if (err && err.code === 'HEIC_UNSUPPORTED') {
          showToast(err.message);
        } else {
          showToast('照片处理失败，请换一张图');
        }
      } finally {
        e.target.value = '';
      }
    });

    $('inputPoiSearch').addEventListener('input', (e) => {
      const val = e.target.value;
      state.draftSpot.name = val;
      $('btnClearPoi').hidden = !val;
      clearTimeout(poiDebounce);
      poiDebounce = setTimeout(() => runPoiSearch(val), 180);
    });

    $('btnClearPoi').addEventListener('click', () => {
      $('inputPoiSearch').value = '';
      state.draftSpot.name = '';
      $('btnClearPoi').hidden = true;
      $('poiResults').hidden = true;
      $('inputPoiSearch').focus();
    });

    $('poiResults').addEventListener('click', (e) => {
      const opt = e.target.closest('.poi-option');
      if (!opt) return;
      const item = $('poiResults')._items[Number(opt.dataset.poiIdx)];
      if (!item) return;

      state.draftSpot.name = item.name;
      $('inputPoiSearch').value = item.name;
      $('poiResults').hidden = true;
      setDraftCategory(item.category, true);

      if (!item.isCustom && typeof item.nx === 'number' && typeof item.ny === 'number') {
        state.draftSpot.nx = item.nx;
        state.draftSpot.ny = item.ny;
        state.draftSpot.landmarkId = item.landmarkId || '';
        state.draftSpot.landmarkName = item.landmarkName || item.name;
        state.draftSpot.isLocated = true;
        focusPinViewOn(item.nx, item.ny, 1.85);
        updateLocReadout();
        syncQuickLocUI();
        drawPinPicker();
      }
    });

    $('categoryPills').addEventListener('click', (e) => {
      const pill = e.target.closest('.cat-pill');
      if (pill) setDraftCategory(pill.dataset.cat, true);
    });

    // Zoomable & Pannable Wool-Felt Pin Picker (Tap to Pin, Drag to Pan, Wheel/Pinch to Zoom)
    const picker = $('pinPickerCanvas');
    const activePointers = new Map();
    let panStartX = 0;
    let panStartY = 0;
    let panOriginX = 0;
    let panOriginY = 0;
    let didDrag = false;
    let pinchStartDist = 0;
    let pinchStartZoom = 1;

    function zoomPinPickerBy(factor, clientX = null, clientY = null) {
      const cw = picker.width;
      const ch = picker.height;
      const rect = picker.getBoundingClientRect();
      const cx = clientX !== null ? ((clientX - rect.left) / rect.width) * cw : cw * 0.5;
      const cy = clientY !== null ? ((clientY - rect.top) / rect.height) * ch : ch * 0.5;

      const worldX = (cx - pinView.panX) / pinView.zoom;
      const worldY = (cy - pinView.panY) / pinView.zoom;
      pinView.zoom = Math.max(1, Math.min(3.2, pinView.zoom * factor));
      pinView.panX = cx - worldX * pinView.zoom;
      pinView.panY = cy - worldY * pinView.zoom;
      clampPinView(cw, ch);
      drawPinPicker();
    }

    picker.addEventListener('wheel', (e) => {
      e.preventDefault();
      zoomPinPickerBy(e.deltaY < 0 ? 1.16 : 0.86, e.clientX, e.clientY);
    }, { passive: false });

    picker.addEventListener('pointerdown', (e) => {
      picker.setPointerCapture(e.pointerId);
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 1) {
        panStartX = e.clientX;
        panStartY = e.clientY;
        panOriginX = pinView.panX;
        panOriginY = pinView.panY;
        didDrag = false;
      } else if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        pinchStartZoom = pinView.zoom;
        didDrag = true;
      }
    });

    picker.addEventListener('pointermove', (e) => {
      if (!activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        const targetZoom = Math.max(1, Math.min(3.2, pinchStartZoom * (dist / pinchStartDist)));
        zoomPinPickerBy(targetZoom / pinView.zoom, midX, midY);
        didDrag = true;
        return;
      }

      const dx = e.clientX - panStartX;
      const dy = e.clientY - panStartY;
      if (Math.hypot(dx, dy) > 6) {
        didDrag = true;
        if (pinView.zoom > 1.02) {
          const rect = picker.getBoundingClientRect();
          const scaleX = picker.width / Math.max(rect.width, 1);
          const scaleY = picker.height / Math.max(rect.height, 1);
          pinView.panX = panOriginX + dx * scaleX;
          pinView.panY = panOriginY + dy * scaleY;
          clampPinView(picker.width, picker.height);
          drawPinPicker();
        }
      }
    });

    const onPinPointerEnd = (e) => {
      const wasSingle = activePointers.size === 1;
      activePointers.delete(e.pointerId);
      if (wasSingle && !didDrag) {
        placeDraftPinAtClient(e.clientX, e.clientY);
      }
    };
    picker.addEventListener('pointerup', onPinPointerEnd);
    picker.addEventListener('pointercancel', (e) => activePointers.delete(e.pointerId));

    if ($('btnPinZoomIn')) $('btnPinZoomIn').addEventListener('click', () => zoomPinPickerBy(1.3));
    if ($('btnPinZoomOut')) $('btnPinZoomOut').addEventListener('click', () => zoomPinPickerBy(0.75));
    if ($('btnPinZoomReset')) {
      $('btnPinZoomReset').addEventListener('click', () => {
        resetPinView();
        drawPinPicker();
      });
    }

    // Remove Photo & Adjust Vertical Focus
    if ($('btnRemovePhoto')) {
      $('btnRemovePhoto').addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        state.draftSpot.photoBlob = null;
        state.draftSpot.hasExifGps = false;
        state.draftSpot.focusY = 50;
        updatePhotoPreviewUI();
        showToast('已移除照片');
      });
    }

    if ($('inputPhotoFocusY')) {
      $('inputPhotoFocusY').addEventListener('input', (e) => {
        const val = Number(e.target.value);
        state.draftSpot.focusY = val;
        if ($('photoFocusVal')) $('photoFocusVal').textContent = `${val}%`;
        $('spotPhotoPreview').style.objectPosition = `50% ${val}%`;
      });
    }

    // 4-Style Campus Map Switcher in Settings
    if ($('mapStyleGroup')) {
      $('mapStyleGroup').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-map-style]');
        if (!btn) return;
        const id = btn.dataset.mapStyle;
        applyMapStyle(id, true);
        const st = CAMPUS_MAP ? CAMPUS_MAP.getStyle(id) : { name: id, icon: '🗺️' };
        showToast(`校园地图已切换为「${st.icon} ${st.name}」`);
      });
    }

    // 24 Campus Landmarks Quick Picker & Moment Tag Pills
    if ($('landmarkQuickPills')) {
      $('landmarkQuickPills').addEventListener('click', (e) => {
        const pill = e.target.closest('[data-landmark-id]');
        if (!pill || !state.draftSpot || !CAMPUS_MAP) return;
        const lm = CAMPUS_MAP.getLandmarkById(pill.dataset.landmarkId);
        if (!lm) return;

        const prevLmName = state.draftSpot.landmarkName;
        state.draftSpot.landmarkId = lm.id;
        state.draftSpot.landmarkName = lm.name;
        state.draftSpot.nx = lm.nx;
        state.draftSpot.ny = lm.ny;
        state.draftSpot.isLocated = true;

        const curName = $('inputPoiSearch').value.trim();
        if (!curName || curName === prevLmName) {
          state.draftSpot.name = lm.name;
          $('inputPoiSearch').value = lm.name;
          $('btnClearPoi').hidden = false;
          setDraftCategory(lm.category, true);
        }

        focusPinViewOn(lm.nx, lm.ny, 1.85);
        updateLocReadout();
        syncQuickLocUI();
        drawPinPicker();
      });
    }

    if ($('momentQuickPills')) {
      $('momentQuickPills').addEventListener('click', (e) => {
        const pill = e.target.closest('[data-moment]');
        if (!pill || !state.draftSpot) return;
        const val = pill.dataset.moment;
        state.draftSpot.momentTag = state.draftSpot.momentTag === val ? '' : val;
        updateLocReadout();
        syncQuickLocUI();
      });
    }

    $('btnShufflePrompt').addEventListener('click', () => {
      const btn = $('btnShufflePrompt');
      btn.classList.remove('spinning');
      void btn.offsetWidth;
      btn.classList.add('spinning');

      const next = pickPrompt(state.draftSpot.category);
      const ta = $('inputSpotNote');
      ta.value = next;
      updateCharCounter();
      ta.focus();
      ta.setSelectionRange(next.length, next.length);
    });

    $('inputSpotNote').addEventListener('input', updateCharCounter);

    $('btnSaveSpot').addEventListener('click', () => {
      const name = $('inputPoiSearch').value.trim();
      if (!name) {
        showToast('请先输入或搜索店名');
        $('inputPoiSearch').focus();
        return;
      }

      if (state.draftSpot.isLocated === false) {
        showToast('请先在羊毛毡校园地图上点一下，或点选下方校内建筑');
        $('pinPickerCanvas').scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }

      const rawNote = Array.from($('inputSpotNote').value.trim()).slice(0, 30).join('');
      if (rawNote && isUntouchedPrompt(rawNote)) {
        showToast('这句话还没写完，请补全或清空后再保存');
        const ta = $('inputSpotNote');
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
        return;
      }

      state.draftSpot.name = name;
      state.draftSpot.note = rawNote;
      if ($('inputSpotDate') && $('inputSpotDate').value) {
        state.draftSpot.date = isoToDotDate($('inputSpotDate').value);
      }
      state.draftSpot.isCover = !!($('inputSpotCover') && $('inputSpotCover').checked);
      state.booklet.isDemo = false;

      if (state.draftSpot.isCover) {
        state.booklet.spots.forEach((s) => { s.isCover = false; });
      }

      if (state.editingSpotId) {
        const idx = state.booklet.spots.findIndex((s) => s.id === state.editingSpotId);
        if (idx >= 0) {
          state.booklet.spots[idx] = { ...state.draftSpot };
          state.stageIndex = idx + 2;
        }
      } else {
        state.booklet.spots.push({ ...state.draftSpot });
        state.stageIndex = state.booklet.spots.length + 1;
      }

      renderSpotsList();
      scheduleSave();
      closeAllSheets();
      showToast(state.editingSpotId ? '地点已更新' : '已加入折页');
      schedulePreviewRefresh();
    });

    $('btnDeleteSpot').addEventListener('click', () => {
      const idx = state.booklet.spots.findIndex((s) => s.id === state.editingSpotId);
      if (idx < 0) return;
      const removedSpot = state.booklet.spots[idx];
      const prevStage = state.stageIndex;

      state.booklet.spots.splice(idx, 1);
      state.stageIndex = Math.max(0, Math.min(state.stageIndex, state.booklet.spots.length + 1));
      renderSpotsList();
      scheduleSave();
      closeAllSheets();
      schedulePreviewRefresh();

      showToast(`已移出「${removedSpot.name}」`, () => {
        const insertAt = Math.min(idx, state.booklet.spots.length);
        state.booklet.spots.splice(insertAt, 0, removedSpot);
        state.stageIndex = prevStage;
        renderSpotsList();
        scheduleSave();
        schedulePreviewRefresh();
        showToast('已恢复该地点');
      });
    });

    const openSettings = () => {
      openSheet('sheetSettings');
    };
    $('btnSettings').addEventListener('click', openSettings);
    if ($('btnOpenRoamQuick')) {
      $('btnOpenRoamQuick').addEventListener('click', () => {
        if (isDesktopStudio()) {
          setPreviewMode('roam');
        } else {
          switchTab('roam');
        }
      });
    }

    $('btnSaveSettings').addEventListener('click', () => {
      closeAllSheets();
    });

    if ($('btnResetBookletSettings')) {
      $('btnResetBookletSettings').addEventListener('click', () => {
        const snapshot = {
          ...state.booklet,
          spots: state.booklet.spots.map((s) => ({ ...s }))
        };
        const prevStage = state.stageIndex;

        state.booklet.isDemo = false;
        state.booklet.title = '我的校园折页';
        state.booklet.subtitle = '';
        state.booklet.spots = [];
        state.stageIndex = 0;
        renderSpotsList();
        scheduleSave();
        closeAllSheets();
        schedulePreviewRefresh();

        showToast('已清空并新建空白折页', () => {
          state.booklet = snapshot;
          state.stageIndex = prevStage;
          renderSpotsList();
          scheduleSave();
          schedulePreviewRefresh();
          showToast('已撤销清空');
        });
      });
    }

    $('btnExportBackup').addEventListener('click', async () => {
      showToast('正在生成备份文件…');
      const json = await STORAGE.exportBackupJson(state.booklet);
      triggerDownload(new Blob([json], { type: 'application/json' }), `${state.booklet.title || '折页'}-数据备份.json`);
      showToast('备份文件已导出');
    });

    $('inputImportBackup').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const imported = await STORAGE.importBackupJson(await file.text());
        state.booklet = imported;
        state.stageIndex = 0;
        applyTheme(imported.theme, false);
        renderSpotsList();
        await STORAGE.saveDraft(state.booklet);
        closeAllSheets();
        schedulePreviewRefresh();
        showToast('备份数据已恢复');
      } catch (_) {
        showToast('导入失败，请检查文件格式');
      } finally {
        e.target.value = '';
      }
    });

    $('btnOpenExport').addEventListener('click', openExportSheet);
    if ($('btnDesktopExport')) $('btnDesktopExport').addEventListener('click', openExportSheet);
    if ($('btnGeneratePoster')) $('btnGeneratePoster').addEventListener('click', openPosterSheet);
    if ($('btnSavePoster')) $('btnSavePoster').addEventListener('click', handleSavePoster);
    if ($('btnCloseWelcomePill')) $('btnCloseWelcomePill').addEventListener('click', dismissWelcomeRoamPill);
    $('btnNativeShare').addEventListener('click', handleNativeShare);
    if ($('btnExportA4Booklet')) $('btnExportA4Booklet').addEventListener('click', handleExportA4Booklet);
    $('btnExportPdf').addEventListener('click', handleExportPdf);
    $('btnDownloadAllImgs').addEventListener('click', handleDownloadAllImgs);

    $('a5PreviewStream').addEventListener('click', (e) => {
      const card = e.target.closest('[data-lightbox-idx]');
      if (card) openLightbox(Number(card.dataset.lightboxIdx));
    });
    $('exportGallery').addEventListener('click', (e) => {
      const img = e.target.closest('[data-lightbox-idx]');
      if (img) openLightbox(Number(img.dataset.lightboxIdx));
    });
    $('btnCloseLightbox').addEventListener('click', closeLightbox);
    $('btnLightboxPrev').addEventListener('click', () => {
      if (state.lightboxIndex > 0) {
        state.lightboxIndex--;
        updateLightboxUI();
      }
    });
    $('btnLightboxNext').addEventListener('click', () => {
      if (state.lightboxIndex < state.renderedPages.length - 1) {
        state.lightboxIndex++;
        updateLightboxUI();
      }
    });

    // Touch Swipe Left/Right on A5 Stage & Lightbox
    bindHorizontalSwipe($('a5HeroFrame'), () => setStageIndex(state.stageIndex + 1), () => setStageIndex(state.stageIndex - 1));
    bindHorizontalSwipe($('lightbox'), () => {
      if (state.lightboxIndex < state.renderedPages.length - 1) {
        state.lightboxIndex++;
        updateLightboxUI();
      }
    }, () => {
      if (state.lightboxIndex > 0) {
        state.lightboxIndex--;
        updateLightboxUI();
      }
    });

    // iOS Pull-Down-to-Dismiss on Every Bottom Sheet Grabber / Header
    document.querySelectorAll('.ios-sheet').forEach((sheet) => {
      const handles = [sheet.querySelector('.sheet-grabber'), sheet.querySelector('.sheet-header')].filter(Boolean);
      let startY = 0;
      let currentDy = 0;
      let dragging = false;

      const onDown = (e) => {
        if (e.target.closest('button, input, textarea, label')) return;
        dragging = true;
        startY = e.clientY;
        currentDy = 0;
        sheet.classList.add('dragging');
        if (e.currentTarget.setPointerCapture) {
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
        }
      };

      const onMove = (e) => {
        if (!dragging) return;
        const dy = Math.max(0, e.clientY - startY);
        currentDy = dy;
        sheet.style.transform = `translate(-50%, ${dy}px)`;
      };

      const onUp = () => {
        if (!dragging) return;
        dragging = false;
        sheet.classList.remove('dragging');
        sheet.style.transform = '';
        if (currentDy > 90) {
          closeAllSheets();
        }
      };

      handles.forEach((h) => {
        h.addEventListener('pointerdown', onDown);
        h.addEventListener('pointermove', onMove);
        h.addEventListener('pointerup', onUp);
        h.addEventListener('pointercancel', onUp);
      });
    });
  }

  function bindHorizontalSwipe(el, onSwipeLeft, onSwipeRight) {
    if (!el) return;
    let sx = 0, sy = 0;
    let suppressClickTimer = null;

    const swallowNextClick = (ev) => {
      ev.stopImmediatePropagation();
      ev.preventDefault();
      clearTimeout(suppressClickTimer);
      el.removeEventListener('click', swallowNextClick, true);
    };

    el.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
    }, { passive: true });

    el.addEventListener('touchend', (e) => {
      if (!e.changedTouches.length) return;
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        // Swallow the synthetic click fired right after touchend
        el.removeEventListener('click', swallowNextClick, true);
        el.addEventListener('click', swallowNextClick, { capture: true, once: true });
        clearTimeout(suppressClickTimer);
        suppressClickTimer = setTimeout(() => {
          el.removeEventListener('click', swallowNextClick, true);
        }, 400);

        if (dx < 0) onSwipeLeft();
        else onSwipeRight();
      }
    }, { passive: true });
  }

  // =========================================================================
  // True Apple Liquid Glass Engine (Curved-Bezel Displacement Map + Glint)
  // =========================================================================
  function buildBezelDisplacementMap(size, radiusRatio, bezelRatio) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const half = size / 2;
    const r = radiusRatio * half;
    const bx = half - r;
    const by = half - r;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const px = x + 0.5 - half;
        const py = y + 0.5 - half;
        const qx = Math.abs(px) - bx;
        const qy = Math.abs(py) - by;
        const ox = Math.max(qx, 0);
        const oy = Math.max(qy, 0);
        const outside = Math.hypot(ox, oy);
        const inside = Math.min(Math.max(qx, qy), 0);
        const sdf = outside + inside - r;
        const distFromEdge = Math.max(0, -sdf) / half;

        let dx = 0;
        let dy = 0;
        if (distFromEdge < bezelRatio) {
          const t = 1 - distFromEdge / bezelRatio;
          const strength = t * t * (3 - 2 * t);
          const nx = px === 0 ? 0 : (qx > 0 ? Math.sign(px) * ox : (qx > qy ? Math.sign(px) : 0));
          const ny = py === 0 ? 0 : (qy > 0 ? Math.sign(py) * oy : (qy >= qx ? Math.sign(py) : 0));
          const len = Math.hypot(nx, ny) || 1;
          dx = (nx / len) * strength;
          dy = (ny / len) * strength;
        }

        const idx = (y * size + x) * 4;
        data[idx] = Math.max(0, Math.min(255, Math.round(128 + dx * 127)));
        data[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + dy * 127)));
        data[idx + 2] = 128;
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas.toDataURL('image/png');
  }

  function initLiquidRefraction() {
    try {
      const ua = navigator.userAgent || '';
      const isChromium = /Chrome|Chromium|Edg|OPR/.test(ua) && !/Firefox|FxiOS|CriOS/.test(ua);
      const supportsSvgBackdrop = isChromium && typeof CSS !== 'undefined' && CSS.supports && CSS.supports('backdrop-filter', 'url(#lg-refract) blur(10px)');
      if (!supportsSvgBackdrop) return;

      const cardMap = $('lg-map-card');
      const pillMap = $('lg-map-pill');
      if (cardMap) cardMap.setAttribute('href', buildBezelDisplacementMap(128, 0.28, 0.24));
      if (pillMap) pillMap.setAttribute('href', buildBezelDisplacementMap(128, 0.92, 0.34));
      document.documentElement.classList.add('supports-svg-refract');
    } catch (_) {}
  }

  function initResponsiveViewportSync() {
    let lastDesktop = isDesktopStudio();
    let resizeTimer = null;

    const syncLayout = () => {
      const nowDesktop = isDesktopStudio();
      if (nowDesktop === lastDesktop) return;
      lastDesktop = nowDesktop;

      renderSpotsList();
      if (nowDesktop) {
        if (state.renderedPages.length === 0 && state.booklet && state.booklet.spots.length > 0) {
          renderPreviewStage();
        } else {
          updateStageDisplay(false);
        }
      } else {
        updateStageDisplay(false);
      }
    };

    if (window.matchMedia) {
      const mq = window.matchMedia('(min-width: 900px)');
      if (mq.addEventListener) mq.addEventListener('change', syncLayout);
      else if (mq.addListener) mq.addListener(syncLayout);
    }

    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(syncLayout, 120);
    }, { passive: true });
  }

  function initFontReadyRefresh() {
    if (!document.fonts || !document.fonts.ready) return;
    document.fonts.ready.then(() => {
      if (state.booklet && state.booklet.spots.length > 0 && (isDesktopStudio() || state.activeTab === 'preview')) {
        renderPreviewStage();
      }
    }).catch(() => {});
  }

  function initLiquidGlint() {
    const selector = '.navbar-inner, .editor-pane, .preview-pane, .ios-sheet, .cover-block, .spot-item, .stage-meta, .view-mode-switch, .stage-arrow, .filmstrip, .bottom-dock, .primary-pill-btn, .dock-primary-btn, .dock-secondary-btn, .add-inline-btn, .export-primary-btn, .desktop-export-btn';
    document.addEventListener('pointermove', (e) => {
      const target = e.target.closest && e.target.closest(selector);
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 100;
      const y = ((e.clientY - rect.top) / rect.height) * 100;
      target.style.setProperty('--mx', `${x.toFixed(1)}%`);
      target.style.setProperty('--my', `${y.toFixed(1)}%`);
    }, { passive: true });
  }

  document.addEventListener('DOMContentLoaded', () => {
    initLiquidRefraction();
    initLiquidGlint();
    initResponsiveViewportSync();
    init().then(initFontReadyRefresh);
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
        reg.update().catch(() => {});
      }).catch(() => {});
    }
  });
})();

/* ==========================================================================
   折页 (FOLD) · IndexedDB 多册书架存储 + 向下兼容旧版单草稿迁移 + JSON 备份
   ========================================================================== */

window.LUGUO_STORAGE = (function () {
  const DB_NAME = 'luguo_zine_db_v1';
  const STORE_NAME = 'drafts';
  const LEGACY_DRAFT_KEY = 'current_booklet';
  const SHELF_KEY = 'booklets_shelf_v2';
  const SETTINGS_KEY = 'luguo_user_settings_v1';

  function openDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbGet(key) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbPut(key, val) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(val, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  // Load full shelf: { activeId, booklets: [...] } (auto-migrates legacy single draft)
  async function loadShelf() {
    try {
      const shelf = await idbGet(SHELF_KEY);
      if (shelf && Array.isArray(shelf.booklets) && shelf.booklets.length > 0) {
        return shelf;
      }
      const legacy = await idbGet(LEGACY_DRAFT_KEY);
      if (legacy && Array.isArray(legacy.spots)) {
        const id = legacy.id || `book-${Date.now()}`;
        const migrated = { ...legacy, id, updatedAt: Date.now() };
        const nextShelf = { activeId: id, booklets: [migrated] };
        await idbPut(SHELF_KEY, nextShelf);
        return nextShelf;
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  async function saveShelf(shelf) {
    await idbPut(SHELF_KEY, shelf);
  }

  // Convenience wrappers for single-booklet save
  async function saveDraft(booklet) {
    const shelf = (await loadShelf()) || { activeId: booklet.id, booklets: [] };
    if (!booklet.id) booklet.id = `book-${Date.now()}`;
    booklet.updatedAt = Date.now();
    const idx = shelf.booklets.findIndex((b) => b.id === booklet.id);
    if (idx >= 0) shelf.booklets[idx] = booklet;
    else shelf.booklets.unshift(booklet);
    shelf.activeId = booklet.id;
    await saveShelf(shelf);
    return shelf;
  }

  async function loadDraft() {
    const shelf = await loadShelf();
    if (!shelf) return null;
    return shelf.booklets.find((b) => b.id === shelf.activeId) || shelf.booklets[0] || null;
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      return raw ? JSON.parse(raw) : { snowEnabled: true };
    } catch (_) {
      return { snowEnabled: true };
    }
  }

  function saveSettings(settings) {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (_) {}
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  async function dataUrlToBlob(dataUrl) {
    const res = await fetch(dataUrl);
    return res.blob();
  }

  async function exportBackupJson(booklet) {
    const serializedSpots = [];
    for (const s of booklet.spots) {
      const photoDataUrl = s.photoBlob ? await blobToDataUrl(s.photoBlob) : null;
      serializedSpots.push({
        id: s.id,
        name: s.name,
        category: s.category,
        landmarkId: s.landmarkId || '',
        landmarkName: s.landmarkName || '',
        momentTag: s.momentTag || '',
        note: s.note,
        date: s.date,
        nx: typeof s.nx === 'number' ? s.nx : null,
        ny: typeof s.ny === 'number' ? s.ny : null,
        focusY: typeof s.focusY === 'number' ? s.focusY : 50,
        isLocated: s.isLocated !== false,
        isCover: !!s.isCover,
        photoDataUrl
      });
    }
    return JSON.stringify({
      version: 3,
      exportedAt: new Date().toISOString(),
      theme: booklet.theme,
      mapStyle: booklet.mapStyle || 'woolfelt',
      title: booklet.title,
      subtitle: booklet.subtitle,
      author: booklet.author,
      spots: serializedSpots
    });
  }

  async function importBackupJson(jsonText) {
    const parsed = JSON.parse(jsonText);
    if (!parsed || !Array.isArray(parsed.spots)) {
      throw new Error('备份文件格式不正确');
    }
    const spots = [];
    for (const s of parsed.spots) {
      let photoBlob = null;
      if (s.photoDataUrl) {
        photoBlob = await dataUrlToBlob(s.photoDataUrl);
      }
      const norm = window.LUGUO_CAMPUS_MAP ? window.LUGUO_CAMPUS_MAP.spotToNorm(s) : { nx: 0.5, ny: 0.5 };
      spots.push({
        id: s.id || `spot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: Array.from(String(s.name || '未命名地点')).slice(0, 20).join(''),
        category: s.category || 'general',
        landmarkId: s.landmarkId || '',
        landmarkName: s.landmarkName || s.areaLabel || '',
        momentTag: s.momentTag || s.walkLabel || '',
        note: Array.from(String(s.note || '')).slice(0, 30).join(''),
        date: s.date || '',
        nx: norm.nx,
        ny: norm.ny,
        focusY: typeof s.focusY === 'number' ? s.focusY : 50,
        isLocated: s.isLocated !== false,
        isCover: !!s.isCover,
        photoBlob
      });
    }
    return {
      id: `book-${Date.now()}`,
      updatedAt: Date.now(),
      isDemo: false,
      theme: parsed.theme || 'iceblue',
      mapStyle: parsed.mapStyle || 'woolfelt',
      title: parsed.title || '我的校园折页',
      subtitle: parsed.subtitle || '',
      author: parsed.author || '',
      spots
    };
  }

  return {
    loadShelf,
    saveShelf,
    saveDraft,
    loadDraft,
    loadSettings,
    saveSettings,
    exportBackupJson,
    importBackupJson
  };
})();

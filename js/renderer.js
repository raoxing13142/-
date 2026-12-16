/* ==========================================================================
   折页 (FOLD) · ISO A5 (1480×2093 · 1:1.414) 杂志级排印引擎 + 纯前端 A5 PDF 生成器
   参考 Popeye / d design travel 瑞士网格与纸本留白比例
   ========================================================================== */

window.LUGUO_RENDERER = (function () {
  const W = 1480;
  const H = 2093; // 1480 * 1.414189 = ISO A5
  const PAD = 104;
  const INNER_W = W - PAD * 2;

  const FONT_SANS = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  const FONT_SERIF = '"Noto Serif SC", "Source Han Serif SC", "Songti SC", "STZhongsong", "STSong", Georgia, serif';
  const FONT_MONO = '"SF Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

  let cachedPaperGrain = null;
  const decodedPhotoCache = new WeakMap();

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  async function loadImageFromBlob(blob) {
    if (!blob) return null;
    if (decodedPhotoCache.has(blob)) {
      return decodedPhotoCache.get(blob);
    }

    let decoded = null;
    if (typeof createImageBitmap === 'function') {
      try {
        decoded = await createImageBitmap(blob);
      } catch (_) {
        decoded = null;
      }
    }

    if (!decoded) {
      decoded = await new Promise((resolve, reject) => {
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.onload = () => {
          URL.revokeObjectURL(url);
          resolve(img);
        };
        img.onerror = (e) => {
          URL.revokeObjectURL(url);
          reject(e);
        };
        img.src = url;
      });
    }

    decodedPhotoCache.set(blob, decoded);
    return decoded;
  }

  function getPaperGrainPattern(ctx) {
    if (!cachedPaperGrain) {
      const tile = document.createElement('canvas');
      tile.width = 180;
      tile.height = 180;
      const tctx = tile.getContext('2d');
      const img = tctx.createImageData(180, 180);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.random() > 0.5 ? 210 : 60;
        img.data[i] = v;
        img.data[i + 1] = v - 4;
        img.data[i + 2] = v - 10;
        img.data[i + 3] = 7; // Ultra-subtle cotton paper texture
      }
      tctx.putImageData(img, 0, 0);
      cachedPaperGrain = tile;
    }
    return ctx.createPattern(cachedPaperGrain, 'repeat');
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawImageCover(ctx, img, x, y, w, h, radius, placeholderOpt) {
    ctx.save();
    roundRectPath(ctx, x, y, w, h, radius);
    ctx.clip();

    if (!img) {
      const theme = (placeholderOpt && placeholderOpt.theme) || window.LUGUO_DATA.THEMES.iceblue;
      const cat = (placeholderOpt && placeholderOpt.category) || 'general';
      const label = (placeholderOpt && placeholderOpt.label) || 'FOLD · 留白';

      // Theme-matched soft editorial wash
      const grad = ctx.createLinearGradient(x, y, x + w, y + h);
      grad.addColorStop(0, theme.paper);
      grad.addColorStop(1, theme.accentSoft);
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);

      // Subtle architectural geometric motif by category
      const cx = x + w / 2;
      const cy = y + h / 2 - 20;
      ctx.strokeStyle = theme.ringStroke;
      ctx.lineWidth = 2;
      if (cat === 'food') {
        ctx.beginPath(); ctx.arc(cx, cy, 130, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, 82, 0, Math.PI * 2); ctx.stroke();
      } else if (cat === 'scenery') {
        ctx.beginPath(); ctx.arc(cx, cy + 20, 120, Math.PI, 0); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx - 200, cy + 20); ctx.lineTo(cx + 200, cy + 20); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx - 140, cy + 56); ctx.lineTo(cx + 140, cy + 56); ctx.stroke();
      } else {
        ctx.strokeRect(cx - 120, cy - 90, 240, 180);
        ctx.beginPath(); ctx.moveTo(cx, cy - 90); ctx.lineTo(cx, cy + 90); ctx.stroke();
      }

      ctx.fillStyle = theme.accent;
      ctx.font = `600 22px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, cx, y + h - 88);

      ctx.restore();
      return;
    }

    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const scale = Math.max(w / iw, h / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    const focusY = placeholderOpt && typeof placeholderOpt.focusY === 'number'
      ? Math.max(0, Math.min(100, placeholderOpt.focusY)) / 100
      : 0.5;
    const dx = x + (w - dw) / 2;
    const dy = y + (h - dh) * focusY;
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
  }

  function wrapTextLines(ctx, text, maxWidth, maxLines) {
    const chars = Array.from(String(text || '').trim());
    const lines = [];
    let current = '';
    let truncated = false;

    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      if (ch === '\n') {
        lines.push(current);
        current = '';
        if (maxLines && lines.length >= maxLines) {
          if (i < chars.length - 1) truncated = true;
          break;
        }
        continue;
      }
      const test = current + ch;
      if (ctx.measureText(test).width > maxWidth && current.length > 0) {
        lines.push(current);
        if (maxLines && lines.length >= maxLines) {
          truncated = true;
          current = '';
          break;
        }
        current = ch;
      } else {
        current = test;
      }
    }
    if (current && (!maxLines || lines.length < maxLines)) {
      lines.push(current);
    }
    if (truncated && lines.length > 0) {
      let last = lines[lines.length - 1];
      while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
        last = last.slice(0, -1);
      }
      lines[lines.length - 1] = `${last}…`;
    }
    return lines;
  }

  function drawPaperBackground(ctx, theme) {
    ctx.fillStyle = theme.paper;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = getPaperGrainPattern(ctx);
    ctx.fillRect(0, 0, W, H);
  }

  // Swiss Editorial Running Header with "03 / 07" Page Counter
  function drawRunningHeader(ctx, theme, leftText, pageNum, totalPages, isCover = false) {
    const topY = 92;

    if (isCover) {
      ctx.fillStyle = theme.ink;
      ctx.fillRect(PAD, topY - 22, INNER_W, 5);
    }

    const textY = isCover ? topY + 34 : topY + 12;
    ctx.fillStyle = isCover ? theme.ink : theme.muted;
    ctx.font = `700 22px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(leftText, PAD, textY);

    ctx.fillStyle = theme.ink;
    ctx.font = `700 24px ${FONT_MONO}`;
    ctx.textAlign = 'right';
    ctx.fillText(`${pad2(pageNum)} / ${pad2(totalPages)}`, W - PAD, textY);

    ctx.strokeStyle = theme.line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(PAD, textY + 24);
    ctx.lineTo(W - PAD, textY + 24);
    ctx.stroke();
  }

  // =========================================================================
  // PAGE 01: Sculptural Magazine Cover (Popeye / Kinfolk Grid)
  // =========================================================================
  async function renderCoverPage(booklet, theme, totalPages) {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    drawPaperBackground(ctx, theme);
    drawRunningHeader(ctx, theme, 'FOLD · 折页小刊', 1, totalPages, true);

    const anchorName = (booklet.anchor && booklet.anchor.name) || '南门';

    // Oversized Sculptural Serif Masthead (Adaptive size + dynamic vertical rhythm)
    const rawTitle = (booklet.title || '周边小册子').trim();
    const titleFontSize = Array.from(rawTitle).length > 10 ? 112 : 124;
    const titleLineH = Math.round(titleFontSize * 1.12);
    ctx.fillStyle = theme.ink;
    ctx.font = `900 ${titleFontSize}px ${FONT_SERIF}`;
    ctx.textAlign = 'left';
    const titleLines = wrapTextLines(ctx, rawTitle, INNER_W, 2);
    let ty = 304;
    for (const line of titleLines) {
      ctx.fillText(line, PAD - 4, ty);
      ty += titleLineH;
    }

    // Subtitle
    if (booklet.subtitle) {
      ctx.fillStyle = theme.secondary;
      ctx.font = `400 34px ${FONT_SANS}`;
      const subLines = wrapTextLines(ctx, booklet.subtitle, INNER_W, 1);
      ctx.fillText(subLines[0] || '', PAD, ty - 22);
      ty += 24;
    }

    // 3-Column Swiss Editorial Metadata Strip
    const metaTop = Math.max(ty + 18, 484);
    ctx.strokeStyle = theme.line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(PAD, metaTop);
    ctx.lineTo(W - PAD, metaTop);
    ctx.moveTo(PAD, metaTop + 94);
    ctx.lineTo(W - PAD, metaTop + 94);
    ctx.stroke();

    const cols = [
      { k: 'CAMPUS', v: '湖工南校区' },
      { k: 'COLLECTED', v: `${pad2(booklet.spots.length)} 处回忆` },
      { k: 'EDITION', v: 'ISO A5 · NO.01' }
    ];
    const colW = INNER_W / 3;
    cols.forEach((c, idx) => {
      const x = PAD + idx * colW;
      if (idx > 0) {
        ctx.beginPath();
        ctx.moveTo(x, metaTop + 18);
        ctx.lineTo(x, metaTop + 76);
        ctx.stroke();
      }
      const tx = idx === 0 ? x : x + 28;
      ctx.fillStyle = theme.muted;
      ctx.font = `600 18px ${FONT_MONO}`;
      ctx.textAlign = 'left';
      ctx.fillText(c.k, tx, metaTop + 36);

      ctx.fillStyle = idx === 0 ? theme.accent : theme.ink;
      ctx.font = `700 28px ${FONT_SANS}`;
      ctx.fillText(c.v, tx, metaTop + 74);
    });

    // Flush-to-Grid Full-Bleed Editorial Hero Photo (Dynamic height so footer never collides)
    const firstWithPhoto = booklet.spots.find((s) => s.isCover && s.photoBlob) || booklet.spots.find((s) => s.photoBlob);
    const heroImg = firstWithPhoto ? await loadImageFromBlob(firstWithPhoto.photoBlob) : null;
    const footY = H - 92;
    const footLineY = footY - 48;
    const photoTop = metaTop + 124;
    const capBaselineY = footLineY - 44;
    const photoH = Math.max(760, capBaselineY - 46 - photoTop);

    drawImageCover(ctx, heroImg, PAD, photoTop, INNER_W, photoH, 6, {
      theme,
      category: (firstWithPhoto && firstWithPhoto.category) || 'general',
      focusY: firstWithPhoto && typeof firstWithPhoto.focusY === 'number' ? firstWithPhoto.focusY : 50,
      label: `FOLD · ${booklet.title || '周边折页'}`
    });

    // Minimal Editorial Caption under Cover Photo
    const capY = photoTop + photoH + 44;
    ctx.fillStyle = theme.muted;
    ctx.font = `500 22px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    ctx.fillText(firstWithPhoto ? `COVER / ${firstWithPhoto.name}` : 'COVER PHOTO', PAD, capY);

    ctx.textAlign = 'right';
    ctx.fillText(firstWithPhoto && firstWithPhoto.date ? firstWithPhoto.date : '2026', W - PAD, capY);

    // Bottom Colophon
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(PAD, footLineY);
    ctx.lineTo(W - PAD, footLineY);
    ctx.stroke();

    ctx.fillStyle = theme.ink;
    ctx.font = `600 28px ${FONT_SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText(booklet.author || '折页手记', PAD, footY);

    ctx.fillStyle = theme.accent;
    ctx.font = `700 24px ${FONT_MONO}`;
    ctx.textAlign = 'right';
    ctx.fillText('FOLD · POCKET ZINE', W - PAD, footY);

    return canvas;
  }

  // =========================================================================
  // PAGE 02: Hunan Institute of Engineering South Campus Wool-Felt Map
  // =========================================================================
  async function renderCampusMapPage(booklet, theme, totalPages) {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    drawPaperBackground(ctx, theme);
    drawRunningHeader(ctx, theme, booklet.title || '折页', 2, totalPages);

    const CAMPUS_MAP = window.LUGUO_CAMPUS_MAP;
    const mapStyleId = booklet.mapStyle || 'woolfelt';
    const mapStyleObj = CAMPUS_MAP ? CAMPUS_MAP.getStyle(mapStyleId) : { name: '暖绒羊毛毡', subtitle: 'CAMPUS MAP' };
    if (CAMPUS_MAP && CAMPUS_MAP.loadMapImage) {
      try {
        await CAMPUS_MAP.loadMapImage(mapStyleId);
      } catch (_) {}
    }

    ctx.fillStyle = theme.ink;
    ctx.font = `900 58px ${FONT_SERIF}`;
    ctx.textAlign = 'left';
    ctx.fillText('湖南工程学院 · 南校区', PAD, 224);

    ctx.fillStyle = theme.muted;
    ctx.font = `600 22px ${FONT_MONO}`;
    ctx.fillText(`${mapStyleObj.subtitle} · ${mapStyleObj.name} · 共收录 ${pad2(booklet.spots.length)} 处足迹`, PAD, 270);

    // Exact 2170:1347 aspect ratio for lossless campus map
    const mapW = INNER_W + 32;
    const mapH = Math.round(mapW * (CAMPUS_MAP ? CAMPUS_MAP.WORLD_H / CAMPUS_MAP.WORLD_W : 1347 / 2170));
    const mapX = PAD - 16;
    const mapY = 304;

    if (CAMPUS_MAP) {
      CAMPUS_MAP.drawBaseMap(ctx, mapX, mapY, mapW, mapH, {
        styleId: mapStyleId,
        radius: 22,
        fadeColor: theme.paper,
        stitchBorder: true,
        stitchColor: theme.line
      });
    }

    // Project spots onto wool-felt map
    const nodes = booklet.spots.map((spot, idx) => {
      const norm = CAMPUS_MAP ? CAMPUS_MAP.spotToNorm(spot) : { nx: 0.5, ny: 0.5 };
      const trueX = mapX + norm.nx * mapW;
      const trueY = mapY + norm.ny * mapH;
      return { spotNum: idx + 1, pageNum: idx + 3, spot, trueX, trueY, x: trueX, y: trueY };
    });

    // Collision avoidance on map pins
    const minSep = 62;
    for (let iter = 0; iter < 24; iter++) {
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const ox = nodes[j].x - nodes[i].x;
          const oy = nodes[j].y - nodes[i].y;
          const d = Math.hypot(ox, oy) || 0.01;
          if (d < minSep) {
            const push = (minSep - d) * 0.52;
            nodes[i].x -= (ox / d) * push;
            nodes[i].y -= (oy / d) * push;
            nodes[j].x += (ox / d) * push;
            nodes[j].y += (oy / d) * push;
          }
        }
        nodes[i].x = Math.max(mapX + 40, Math.min(mapX + mapW - 40, nodes[i].x));
        nodes[i].y = Math.max(mapY + 40, Math.min(mapY + mapH - 40, nodes[i].y));
      }
    }

    // Stitched felt trail connecting spots in booklet order
    if (CAMPUS_MAP && nodes.length > 1) {
      CAMPUS_MAP.drawFeltTrail(ctx, nodes, theme.accent, 4);
    }

    // Clean leader lines when collision-shifted
    nodes.forEach((n) => {
      if (Math.hypot(n.x - n.trueX, n.y - n.trueY) > 12) {
        ctx.save();
        ctx.strokeStyle = 'rgba(74, 46, 20, 0.45)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(n.trueX, n.trueY);
        ctx.lineTo(n.x, n.y);
        ctx.stroke();
        ctx.restore();
      }
    });

    // Numbered Felt Pin Badges
    nodes.forEach((n) => {
      ctx.save();
      ctx.shadowColor = 'rgba(58, 34, 10, 0.30)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 4;
      ctx.fillStyle = theme.accent;
      ctx.beginPath();
      ctx.arc(n.x, n.y, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = '#FFF9EF';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(n.x, n.y, 26, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 22px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pad2(n.spotNum), n.x, n.y + 1);
    });

    // Adaptive 2-Column Directory below Map (Caps at 12 items)
    const MAX_MAP_LEGEND = 12;
    const legendTop = mapY + mapH + 64;
    const legendBottom = H - 64;
    const availH = legendBottom - legendTop;
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(PAD, legendTop - 32);
    ctx.lineTo(W - PAD, legendTop - 32);
    ctx.stroke();

    const showCount = Math.min(nodes.length, MAX_MAP_LEGEND);
    const cols = 2;
    const rows = Math.max(1, Math.ceil(showCount / cols));
    const colGap = 56;
    const colW = (INNER_W - colGap) / cols;
    const baseRowH = 110;
    const rowH = Math.min(baseRowH, Math.floor(availH / rows));
    const scale = Math.min(1, rowH / baseRowH);

    const numSize = Math.max(20, Math.round(25 * scale));
    const nameSize = Math.max(22, Math.round(29 * scale));
    const subSize = Math.max(17, Math.round(22 * scale));
    const nameOffsetX = 54;
    const nameMaxW = colW - nameOffsetX - 6;

    for (let i = 0; i < showCount; i++) {
      const n = nodes[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = PAD + col * (colW + colGap);
      const y = legendTop + row * rowH;

      ctx.fillStyle = theme.accent;
      ctx.font = `700 ${numSize}px ${FONT_MONO}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(pad2(n.spotNum), x, y + Math.round(rowH * 0.32));

      ctx.fillStyle = theme.ink;
      ctx.font = `700 ${nameSize}px ${FONT_SANS}`;
      const clippedName = wrapTextLines(ctx, n.spot.name, nameMaxW, 1)[0] || n.spot.name;
      ctx.fillText(clippedName, x + nameOffsetX, y + Math.round(rowH * 0.32));

      const catLabel = (window.LUGUO_DATA.CATEGORIES[n.spot.category] || window.LUGUO_DATA.CATEGORIES.general).label;
      const parts = [n.spot.landmarkName, n.spot.momentTag].filter(Boolean);
      const locSub = parts.length > 0 ? parts.join(' · ') : `${catLabel} · 南校区`;
      ctx.fillStyle = theme.secondary;
      ctx.font = `500 ${subSize}px ${FONT_SANS}`;
      const subLine = wrapTextLines(ctx, locSub, nameMaxW, 1)[0] || '';
      ctx.fillText(subLine, x + nameOffsetX, y + Math.round(rowH * 0.66));

      ctx.strokeStyle = theme.line;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, y + rowH - 14);
      ctx.lineTo(x + colW, y + rowH - 14);
      ctx.stroke();
    }

    return canvas;
  }

  // Continuation Directory Page (Auto-generated when > 12 spots so text never overlaps)
  function renderDirectoryContinuationPage(booklet, startIdx, pageNum, totalPages, theme) {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    drawPaperBackground(ctx, theme);
    drawRunningHeader(ctx, theme, booklet.title || '折页', pageNum, totalPages);

    ctx.fillStyle = theme.ink;
    ctx.font = `900 54px ${FONT_SERIF}`;
    ctx.textAlign = 'left';
    ctx.fillText('收录目录 · 续', PAD, 224);

    ctx.fillStyle = theme.muted;
    ctx.font = `600 22px ${FONT_MONO}`;
    ctx.fillText('DIRECTORY CONTINUATION', PAD, 268);

    const rest = booklet.spots.slice(startIdx);
    const topY = 340;
    const cols = 2;
    const colGap = 56;
    const colW = (INNER_W - colGap) / cols;
    const rowH = 128;

    rest.forEach((spot, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = PAD + col * (colW + colGap);
      const y = topY + row * rowH;
      if (y + rowH > H - 96) return;

      const spotNum = startIdx + i + 1;
      const catLabel = (window.LUGUO_DATA.CATEGORIES[spot.category] || window.LUGUO_DATA.CATEGORIES.general).label;
      const parts = [spot.landmarkName, spot.momentTag].filter(Boolean);
      const sub = parts.length > 0 ? parts.join(' · ') : `${catLabel} · 南校区`;

      ctx.fillStyle = theme.accent;
      ctx.font = `700 26px ${FONT_MONO}`;
      ctx.textAlign = 'left';
      ctx.fillText(pad2(spotNum), x, y + 36);

      ctx.fillStyle = theme.ink;
      ctx.font = `700 30px ${FONT_SANS}`;
      const clipped = wrapTextLines(ctx, spot.name, colW - 60, 1)[0] || spot.name;
      ctx.fillText(clipped, x + 56, y + 36);

      ctx.fillStyle = theme.secondary;
      ctx.font = `500 22px ${FONT_SANS}`;
      ctx.fillText(sub, x + 56, y + 76);

      ctx.strokeStyle = theme.line;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, y + 106);
      ctx.lineTo(x + colW, y + 106);
      ctx.stroke();
    });

    return canvas;
  }

  // =========================================================================
  // PAGE 03..NN: Editorial Spot Page (Clean Swiss Grid + Sculptural Serif)
  // =========================================================================
  async function renderSpotPage(booklet, spot, spotOrder, pageNum, totalPages, theme) {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    drawPaperBackground(ctx, theme);
    drawRunningHeader(ctx, theme, booklet.title || '折页', pageNum, totalPages);

    const catInfo = window.LUGUO_DATA.CATEGORIES[spot.category] || window.LUGUO_DATA.CATEGORIES.general;

    // 1. Flush Full-Grid Editorial Photograph (Themed geometric art placeholder when no photo)
    const photoY = 172;
    const photoH = 1096;
    const img = await loadImageFromBlob(spot.photoBlob);
    drawImageCover(ctx, img, PAD, photoY, INNER_W, photoH, 6, {
      theme,
      category: spot.category,
      focusY: typeof spot.focusY === 'number' ? spot.focusY : 50,
      label: `NO.${pad2(spotOrder)} · ${catInfo.en}`
    });

    // 2. Micro Meta Strip right beneath photo
    const capY = photoY + photoH + 48;
    ctx.fillStyle = theme.accent;
    ctx.font = `700 22px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`NO.${pad2(spotOrder)}  ·  ${catInfo.en}`, PAD, capY);

    ctx.fillStyle = theme.muted;
    ctx.font = `500 22px ${FONT_MONO}`;
    ctx.textAlign = 'right';
    ctx.fillText(spot.date || '2026', W - PAD, capY);

    // 3. Sculptural Serif Shop Title + Campus Tag Badge (Collision-proof dynamic sizing!)
    const titleY = capY + 96;
    const badgeParts = [spot.landmarkName, spot.momentTag].filter(Boolean);
    const badgeText = badgeParts.length > 0 ? badgeParts.join(' · ') : `${catInfo.label} · 南校区`;
    ctx.font = `600 25px ${FONT_SANS}`;
    const bw = Math.min(520, ctx.measureText(badgeText).width + 40);
    const bx = W - PAD - bw;
    const by = titleY - 48;

    const maxTitleW = Math.max(280, bx - PAD - 32);
    let titleFontSize = 72;
    const rawName = String(spot.name || '未命名地点');
    ctx.font = `900 ${titleFontSize}px ${FONT_SERIF}`;
    while (titleFontSize > 46 && ctx.measureText(rawName).width > maxTitleW) {
      titleFontSize -= 4;
      ctx.font = `900 ${titleFontSize}px ${FONT_SERIF}`;
    }

    let displayName = rawName;
    if (ctx.measureText(displayName).width > maxTitleW) {
      const clipped = wrapTextLines(ctx, rawName, maxTitleW - 44, 1)[0] || rawName;
      displayName = `${clipped}…`;
    }

    ctx.fillStyle = theme.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(displayName, PAD - 2, titleY);

    ctx.fillStyle = theme.accentSoft;
    roundRectPath(ctx, bx, by, bw, 52, 26);
    ctx.fill();
    ctx.fillStyle = theme.accent;
    ctx.font = `600 25px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, bx + bw / 2, by + 26);

    // Crisp Hairline
    const divY = titleY + 50;
    ctx.strokeStyle = theme.line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(PAD, divY);
    ctx.lineTo(W - PAD, divY);
    ctx.stroke();

    // 4. The 30-Char Editorial Quote (Typographic quote mark instead of heavy vertical bar)
    const noteTop = divY + 84;
    const noteText = (spot.note || '').trim() || '路过这里，留下一张照片。';

    ctx.fillStyle = theme.accent;
    ctx.font = `900 84px Georgia, serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('“', PAD - 6, noteTop + 24);

    ctx.fillStyle = theme.ink;
    ctx.font = `500 46px ${FONT_SERIF}`;
    const noteLines = wrapTextLines(ctx, noteText, INNER_W - 64, 3);
    let ny = noteTop + 14;
    for (const line of noteLines) {
      ctx.fillText(line, PAD + 56, ny);
      ny += 76;
    }

    // 5. Minimal Editorial Colophon Footer
    const footY = H - 96;
    ctx.strokeStyle = theme.line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(PAD, footY - 46);
    ctx.lineTo(W - PAD, footY - 46);
    ctx.stroke();

    ctx.fillStyle = theme.muted;
    ctx.font = `500 23px ${FONT_SANS}`;
    ctx.textAlign = 'left';
    const footPlace = spot.landmarkName ? `湖南工程学院南校区 · ${spot.landmarkName}` : '湖南工程学院南校区';
    ctx.fillText(`${catInfo.label}  ·  ${footPlace}`, PAD, footY);

    ctx.font = `700 23px ${FONT_MONO}`;
    ctx.textAlign = 'right';
    ctx.fillText(`${pad2(pageNum)} / ${pad2(totalPages)}`, W - PAD, footY);

    return canvas;
  }

  // =========================================================================
  // FINAL PAGE: Editorial Back Cover (Colophon + Handwritten Memo Area)
  // =========================================================================
  function renderBackCoverPage(booklet, totalPages, theme) {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    drawPaperBackground(ctx, theme);
    drawRunningHeader(ctx, theme, 'COLOPHON · 封底', totalPages, totalPages);

    const anchor = booklet.anchor || { name: '起点', lat: null, lng: null };
    const now = new Date();
    const dateStr = `${now.getFullYear()}.${pad2(now.getMonth() + 1)}.${pad2(now.getDate())}`;

    // Minimalist Editorial Mark
    ctx.fillStyle = theme.accent;
    ctx.font = `700 24px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    ctx.fillText('END OF ISSUE', PAD, 264);

    ctx.fillStyle = theme.ink;
    ctx.font = `900 78px ${FONT_SERIF}`;
    ctx.fillText(booklet.title || '周边折页', PAD - 2, 370);

    if (booklet.subtitle) {
      ctx.fillStyle = theme.secondary;
      ctx.font = `400 32px ${FONT_SANS}`;
      ctx.fillText(booklet.subtitle, PAD, 434);
    }

    // Colophon Specs Table
    const tableTop = 530;
    const mapStyleName = (window.LUGUO_CAMPUS_MAP && window.LUGUO_CAMPUS_MAP.getStyle(booklet.mapStyle || 'woolfelt').name) || '暖绒羊毛毡';
    const rows = [
      ['所属校区', '湖南工程学院 · 南校区'],
      ['地图风格', `${mapStyleName} · 二维校园地图`],
      ['收录地点', `共 ${pad2(booklet.spots.length)} 处`],
      ['制册署名', booklet.author || '折页手记'],
      ['排印日期', dateStr],
      ['纸张规格', 'ISO A5 (148 × 210 mm)']
    ];

    ctx.strokeStyle = theme.line;
    ctx.lineWidth = 2;
    rows.forEach(([k, v], idx) => {
      const y = tableTop + idx * 84;
      ctx.beginPath();
      ctx.moveTo(PAD, y);
      ctx.lineTo(W - PAD, y);
      ctx.stroke();

      ctx.fillStyle = theme.muted;
      ctx.font = `600 24px ${FONT_SANS}`;
      ctx.textAlign = 'left';
      ctx.fillText(k, PAD, y + 54);

      ctx.fillStyle = theme.ink;
      ctx.font = `600 26px ${FONT_MONO}`;
      ctx.textAlign = 'right';
      ctx.fillText(v, W - PAD, y + 54);
    });

    ctx.beginPath();
    ctx.moveTo(PAD, tableTop + rows.length * 84);
    ctx.lineTo(W - PAD, tableTop + rows.length * 84);
    ctx.stroke();

    // Handwritten Memo Box (Great for gifting printed A5 booklets!)
    const memoTop = 1180;
    ctx.fillStyle = theme.muted;
    ctx.font = `600 22px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    ctx.fillText('MEMO · 手写寄语', PAD, memoTop);

    ctx.save();
    ctx.strokeStyle = theme.line;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 8]);
    for (let i = 1; i <= 5; i++) {
      const ly = memoTop + i * 98;
      ctx.beginPath();
      ctx.moveTo(PAD, ly);
      ctx.lineTo(W - PAD, ly);
      ctx.stroke();
    }
    ctx.restore();

    // Bottom Imprint
    const footY = H - 96;
    ctx.fillStyle = theme.ink;
    ctx.fillRect(PAD, footY - 52, INNER_W, 4);

    ctx.fillStyle = theme.ink;
    ctx.font = `900 32px ${FONT_SERIF}`;
    ctx.textAlign = 'left';
    ctx.fillText('折页', PAD, footY);

    ctx.fillStyle = theme.accent;
    ctx.font = `700 22px ${FONT_MONO}`;
    ctx.textAlign = 'right';
    ctx.fillText('FOLD · PRINTED BY YOURSELF', W - PAD, footY);

    return canvas;
  }

  // Blank Note Filler Page (Used only when padding A4 saddle-stitch imposition to multiple of 4)
  function renderBlankFillerPage(booklet, theme) {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    drawPaperBackground(ctx, theme);

    ctx.fillStyle = theme.muted;
    ctx.font = `600 20px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText('NOTES · 空白留页', W / 2, H / 2 - 20);

    ctx.strokeStyle = theme.line;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 120, H / 2 + 24);
    ctx.lineTo(W / 2 + 120, H / 2 + 24);
    ctx.stroke();

    return canvas;
  }

  async function renderAllPages(booklet, onProgress) {
    const theme = window.LUGUO_DATA.THEMES[booklet.theme] || window.LUGUO_DATA.THEMES.iceblue;
    const hasExtraDir = booklet.spots.length > 12;
    const totalPages = booklet.spots.length + 3 + (hasExtraDir ? 1 : 0); // Cover + Map + [ExtraDir] + Spots + BackCover
    const pages = [];

    const report = (done) => {
      if (onProgress) onProgress(done, totalPages);
    };

    let currentPage = 1;
    const coverCanvas = await renderCoverPage(booklet, theme, totalPages);
    pages.push(await canvasToPageItem(coverCanvas, currentPage, '封面'));
    report(currentPage++);

    const mapCanvas = await renderCampusMapPage(booklet, theme, totalPages);
    pages.push(await canvasToPageItem(mapCanvas, currentPage, '校园地图'));
    report(currentPage++);

    if (hasExtraDir) {
      const dirCanvas = renderDirectoryContinuationPage(booklet, 12, currentPage, totalPages, theme);
      pages.push(await canvasToPageItem(dirCanvas, currentPage, '收录目录 · 续'));
      report(currentPage++);
    }

    for (let i = 0; i < booklet.spots.length; i++) {
      const spot = booklet.spots[i];
      const spotCanvas = await renderSpotPage(booklet, spot, i + 1, currentPage, totalPages, theme);
      pages.push(await canvasToPageItem(spotCanvas, currentPage, spot.name));
      report(currentPage++);
    }

    const backCanvas = renderBackCoverPage(booklet, totalPages, theme);
    pages.push(await canvasToPageItem(backCanvas, currentPage, '封底'));
    report(currentPage);

    return pages;
  }

  function canvasToPageItem(canvas, pageNum, label) {
    return new Promise((resolve) => {
      canvas.toBlob(
        (blob) => {
          const dataUrl = URL.createObjectURL(blob);
          resolve({ pageNum, label, blob, dataUrl, width: W, height: H });
        },
        'image/jpeg',
        0.92
      );
    });
  }

  // Shared Pure-JS PDF Serializer
  function buildPdfFromJpegs(jpegBuffers, imgW, imgH, pageW, pageH) {
    const enc = new TextEncoder();
    const n = jpegBuffers.length;
    const chunks = [];
    const offsets = [0];
    let byteLen = 0;

    function pushStr(s) {
      const b = enc.encode(s);
      chunks.push(b);
      byteLen += b.length;
    }

    function pushBytes(u8) {
      chunks.push(u8);
      byteLen += u8.length;
    }

    pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

    offsets.push(byteLen);
    pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    offsets.push(byteLen);
    const kids = [];
    for (let i = 0; i < n; i++) kids.push(`${3 + i * 3} 0 R`);
    pushStr(`2 0 obj\n<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${n} >>\nendobj\n`);

    for (let i = 0; i < n; i++) {
      const pageObj = 3 + i * 3;
      const contentObj = 4 + i * 3;
      const imgObj = 5 + i * 3;
      const imgBytes = jpegBuffers[i];

      offsets.push(byteLen);
      pushStr(
        `${pageObj} 0 obj\n` +
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] ` +
        `/Resources << /XObject << /Im0 ${imgObj} 0 R >> >> /Contents ${contentObj} 0 R >>\n` +
        `endobj\n`
      );

      const streamStr = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;
      offsets.push(byteLen);
      pushStr(
        `${contentObj} 0 obj\n<< /Length ${streamStr.length} >>\nstream\n${streamStr}endstream\nendobj\n`
      );

      offsets.push(byteLen);
      pushStr(
        `${imgObj} 0 obj\n` +
        `<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imgBytes.length} >>\n` +
        `stream\n`
      );
      pushBytes(imgBytes);
      pushStr('\nendstream\nendobj\n');
    }

    const xrefStart = byteLen;
    const totalObjs = offsets.length;
    pushStr(`xref\n0 ${totalObjs}\n`);
    pushStr('0000000000 65535 f \n');
    for (let i = 1; i < totalObjs; i++) {
      pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
    }

    pushStr(`trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`);
    return new Blob(chunks, { type: 'application/pdf' });
  }

  // Output 1: Sequential ISO A5 Reading PDF (148 × 210 mm)
  async function buildA5PdfBlob(renderedPages) {
    const jpegBuffers = [];
    for (const p of renderedPages) {
      jpegBuffers.push(new Uint8Array(await p.blob.arrayBuffer()));
    }
    return buildPdfFromJpegs(jpegBuffers, W, H, 419.53, 595.28);
  }

  // Output 2: A4 Landscape Saddle-Stitch Duplex Print PDF (297 × 210 mm, [P8|P1], [P2|P7]... + center fold marks)
  async function buildA4SaddleStitchPdfBlob(renderedPages, booklet) {
    const theme = window.LUGUO_DATA.THEMES[(booklet && booklet.theme) || 'iceblue'] || window.LUGUO_DATA.THEMES.iceblue;

    // Load all page images
    const imgs = [];
    for (const p of renderedPages) {
      imgs.push(await loadImageFromBlob(p.blob));
    }

    // Pad to multiple of 4 by inserting blank note pages right BEFORE the Back Cover
    const targetCount = Math.ceil(imgs.length / 4) * 4;
    if (imgs.length < targetCount) {
      const backCoverImg = imgs.pop();
      const blankCanvas = renderBlankFillerPage(booklet, theme);
      while (imgs.length < targetCount - 1) {
        imgs.push(blankCanvas);
      }
      imgs.push(backCoverImg);
    }

    const M = imgs.length; // Multiple of 4
    const sheets = M / 4;
    const spreadW = 2480; // A4 Landscape @ ~212 DPI (exact 297:210 ratio)
    const spreadH = 1754;
    const halfW = spreadW / 2;

    const spreadCanvas = document.createElement('canvas');
    spreadCanvas.width = spreadW;
    spreadCanvas.height = spreadH;
    const ctx = spreadCanvas.getContext('2d');

    const jpegBuffers = [];

    async function captureSpread(leftIdx, rightIdx) {
      ctx.fillStyle = theme.paper;
      ctx.fillRect(0, 0, spreadW, spreadH);
      ctx.drawImage(imgs[leftIdx], 0, 0, halfW, spreadH);
      ctx.drawImage(imgs[rightIdx], halfW, 0, halfW, spreadH);

      // Subtle Center Fold Crop Marks (Top & Bottom)
      ctx.save();
      ctx.strokeStyle = 'rgba(20, 20, 24, 0.28)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(halfW, 0); ctx.lineTo(halfW, 44);
      ctx.moveTo(halfW, spreadH - 44); ctx.lineTo(halfW, spreadH);
      ctx.stroke();
      ctx.restore();

      const blob = await new Promise((resolve) => spreadCanvas.toBlob(resolve, 'image/jpeg', 0.92));
      jpegBuffers.push(new Uint8Array(await blob.arrayBuffer()));
    }

    for (let s = 0; s < sheets; s++) {
      // Front side: [P(M - 2s) | P(2s + 1)] (0-indexed: M - 1 - 2s, 2s)
      await captureSpread(M - 1 - 2 * s, 2 * s);
      // Back side:  [P(2s + 2) | P(M - 2s - 1)] (0-indexed: 2s + 1, M - 2 - 2s)
      await captureSpread(2 * s + 1, M - 2 - 2 * s);
    }

    return buildPdfFromJpegs(jpegBuffers, spreadW, spreadH, 841.89, 595.28);
  }

  function getExpectedTotalPages(booklet) {
    const hasExtraDir = booklet.spots.length > 12;
    return booklet.spots.length + 3 + (hasExtraDir ? 1 : 0);
  }

  async function renderSinglePageAt(booklet, pageIndex) {
    const theme = window.LUGUO_DATA.THEMES[booklet.theme] || window.LUGUO_DATA.THEMES.iceblue;
    const hasExtraDir = booklet.spots.length > 12;
    const totalPages = getExpectedTotalPages(booklet);
    const pageNum = pageIndex + 1;

    if (pageIndex === 0) {
      const c = await renderCoverPage(booklet, theme, totalPages);
      return canvasToPageItem(c, 1, '封面');
    }
    if (pageIndex === 1) {
      const c = await renderCampusMapPage(booklet, theme, totalPages);
      return canvasToPageItem(c, 2, '校园地图');
    }
    if (hasExtraDir && pageIndex === 2) {
      const c = renderDirectoryContinuationPage(booklet, 12, 3, totalPages, theme);
      return canvasToPageItem(c, 3, '收录目录 · 续');
    }
    if (pageIndex === totalPages - 1) {
      const c = renderBackCoverPage(booklet, totalPages, theme);
      return canvasToPageItem(c, totalPages, '封底');
    }

    const spotStartIdx = hasExtraDir ? 3 : 2;
    const spotIdx = pageIndex - spotStartIdx;
    const spot = booklet.spots[spotIdx];
    if (!spot) return null;
    const c = await renderSpotPage(booklet, spot, spotIdx + 1, pageNum, totalPages, theme);
    return canvasToPageItem(c, pageNum, spot.name);
  }

  // Output 3: 9:16 Vertical Campus Footprint Poster (1080 × 1920, Xiaohongshu / WeChat Moments Ready)
  async function renderFootprintPoster(booklet) {
    const PW = 1080;
    const PH = 1920;
    const theme = window.LUGUO_DATA.THEMES[(booklet && booklet.theme) || 'iceblue'] || window.LUGUO_DATA.THEMES.iceblue;
    const cm = window.LUGUO_CAMPUS_MAP;
    const styleId = (booklet && booklet.mapStyle) || 'woolfelt';
    const styleObj = cm && cm.getStyle ? cm.getStyle(styleId) : { name: '暖绒羊毛毡', accent: theme.accent, bg: theme.paper };
    const totalLandmarks = cm && cm.LANDMARKS ? cm.LANDMARKS.length : 38;
    const spots = (booklet && booklet.spots) || [];

    const canvas = document.createElement('canvas');
    canvas.width = PW;
    canvas.height = PH;
    const ctx = canvas.getContext('2d');

    function rrect(x, y, w, h, r) {
      const rr = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + rr, y);
      ctx.arcTo(x + w, y, x + w, y + h, rr);
      ctx.arcTo(x + w, y + h, x, y + h, rr);
      ctx.arcTo(x, y + h, x, y, rr);
      ctx.arcTo(x, y, x + w, y, rr);
      ctx.closePath();
    }

    function truncText(str, maxW) {
      const s = String(str || '');
      if (ctx.measureText(s).width <= maxW) return s;
      let out = s;
      while (out.length > 1 && ctx.measureText(out + '…').width > maxW) {
        out = out.slice(0, -1);
      }
      return out + '…';
    }

    // 1. Background & subtle ambient glow
    ctx.fillStyle = theme.paper;
    ctx.fillRect(0, 0, PW, PH);

    const g1 = ctx.createRadialGradient(PW * 0.18, PH * 0.08, 40, PW * 0.18, PH * 0.08, 620);
    g1.addColorStop(0, theme.accentSoft || 'rgba(79, 130, 196, 0.14)');
    g1.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, PW, PH);

    const g2 = ctx.createRadialGradient(PW * 0.85, PH * 0.82, 40, PW * 0.85, PH * 0.82, 560);
    g2.addColorStop(0, theme.accentSoft || 'rgba(79, 130, 196, 0.12)');
    g2.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, PW, PH);

    // Subtle editorial frame
    ctx.strokeStyle = theme.line || 'rgba(27,36,50,0.10)';
    ctx.lineWidth = 2;
    rrect(32, 32, PW - 64, PH - 64, 28);
    ctx.stroke();

    // 2. Top Header
    const padX = 68;
    // Top badge row
    ctx.save();
    ctx.fillStyle = theme.accentSoft || 'rgba(79,130,196,0.12)';
    rrect(padX, 74, 412, 46, 23);
    ctx.fill();
    ctx.fillStyle = theme.accent;
    ctx.font = '600 22px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('折页 FOLD · 湖南工程学院南校区', padX + 22, 97);

    // Right style pill
    const styleLabel = `${styleObj.icon || '✦'} ${styleObj.name || '暖绒羊毛毡'}`;
    ctx.font = '600 22px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    const sw = ctx.measureText(styleLabel).width + 40;
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    rrect(PW - padX - sw, 74, sw, 46, 23);
    ctx.fill();
    ctx.strokeStyle = theme.line || 'rgba(27,36,50,0.10)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = theme.secondary;
    ctx.fillText(styleLabel, PW - padX - sw + 20, 97);
    ctx.restore();

    // Main title & subtitle
    ctx.fillStyle = theme.ink;
    ctx.textBaseline = 'alphabetic';
    ctx.font = '900 62px "Noto Serif SC", "Songti SC", Georgia, serif';
    ctx.fillText(truncText((booklet && booklet.title) || '我的南校区折页', PW - padX * 2), padX, 206);

    ctx.fillStyle = theme.secondary;
    ctx.font = '400 28px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(
      truncText((booklet && booklet.subtitle) || '在湖南工程学院南校区留下的校园脚印', PW - padX * 2),
      padX,
      258
    );

    // 3. Framed Hero Campus Map Card
    const cardX = padX;
    const cardY = 298;
    const cardW = PW - padX * 2; // 944
    const framePad = 14;
    const mapW = cardW - framePad * 2; // 916
    const aspect = cm ? cm.WORLD_H / cm.WORLD_W : 1347 / 2170;
    const mapH = Math.round(mapW * aspect); // ~569
    const cardH = mapH + framePad * 2;

    ctx.save();
    ctx.shadowColor = 'rgba(20, 30, 50, 0.14)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 14;
    ctx.fillStyle = '#FFFFFF';
    rrect(cardX, cardY, cardW, cardH, 28);
    ctx.fill();
    ctx.restore();

    const mapX = cardX + framePad;
    const mapY = cardY + framePad;

    let mapImg = null;
    try {
      if (cm && cm.loadMapImage) {
        mapImg = await cm.loadMapImage(styleId);
      }
    } catch (_) {}

    ctx.save();
    rrect(mapX, mapY, mapW, mapH, 18);
    ctx.clip();
    ctx.fillStyle = styleObj.bg || '#E8D5B5';
    ctx.fillRect(mapX, mapY, mapW, mapH);
    if (mapImg) {
      ctx.drawImage(mapImg, mapX, mapY, mapW, mapH);
    }

    // Subtle vignette so numbered pins pop cleanly
    const mv = ctx.createLinearGradient(0, mapY, 0, mapY + mapH);
    mv.addColorStop(0, 'rgba(0,0,0,0.03)');
    mv.addColorStop(0.85, 'rgba(0,0,0,0.02)');
    mv.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = mv;
    ctx.fillRect(mapX, mapY, mapW, mapH);

    // Draw dashed route connecting spots
    const pinPts = spots
      .map((s, idx) => {
        const nx = typeof s.nx === 'number' ? s.nx : 0.5;
        const ny = typeof s.ny === 'number' ? s.ny : 0.5;
        return {
          idx: idx + 1,
          name: s.name || '',
          x: mapX + nx * mapW,
          y: mapY + ny * mapH
        };
      });

    if (pinPts.length >= 2) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.88)';
      ctx.lineWidth = 5;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      pinPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();

      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 2.6;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      pinPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      ctx.restore();
    }

    // Draw numbered pins
    pinPts.forEach((p) => {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.28)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;
      ctx.fillStyle = theme.accent;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 18px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(p.idx), p.x, p.y + 1);
    });
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.restore();

    // 4. Stats Strip (3 clean glass cards)
    const statsY = cardY + cardH + 34;
    const statGap = 20;
    const statW = (cardW - statGap * 2) / 3;
    const statH = 122;
    const progressPct = Math.min(100, Math.max(1, Math.round((spots.length / totalLandmarks) * 100)));
    const statsData = [
      { label: '已打卡地点', value: `${spots.length} 处` },
      { label: '南校区探索度', value: `${progressPct}%` },
      { label: '地图画风', value: styleObj.shortName || styleObj.name }
    ];

    statsData.forEach((st, i) => {
      const sx = cardX + i * (statW + statGap);
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      rrect(sx, statsY, statW, statH, 22);
      ctx.fill();
      ctx.strokeStyle = theme.line || 'rgba(27,36,50,0.08)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = theme.muted;
      ctx.font = '500 22px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(st.label, sx + 26, statsY + 46);

      ctx.fillStyle = theme.ink;
      ctx.font = '800 38px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(st.value, sx + 26, statsY + 96);
      ctx.restore();
    });

    // 5. Highlight Footprints List (up to 4 spots)
    const listY = statsY + statH + 38;
    ctx.fillStyle = theme.muted;
    ctx.font = '600 22px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('CAMPUS FOOTPRINTS · 精选校园足迹', cardX, listY);

    const showSpots = spots.slice(0, 4);
    const rowH = 104;
    const rowGap = 16;
    const listStartY = listY + 22;

    showSpots.forEach((sp, i) => {
      const ry = listStartY + i * (rowH + rowGap);
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      rrect(cardX, ry, cardW, rowH, 20);
      ctx.fill();
      ctx.strokeStyle = theme.line || 'rgba(27,36,50,0.08)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Index pill
      ctx.fillStyle = theme.accent;
      rrect(cardX + 20, ry + 26, 52, 52, 16);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 24px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1).padStart(2, '0'), cardX + 46, ry + 53);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = theme.ink;
      ctx.font = '700 28px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(truncText(sp.name || '校园角落', cardW - 110), cardX + 92, ry + 48);

      ctx.fillStyle = theme.secondary;
      ctx.font = '400 22px -apple-system, "PingFang SC", sans-serif';
      const noteText = (sp.note || sp.desc || '在这里留下了一段校园记忆').replace(/\s+/g, ' ');
      ctx.fillText(truncText(noteText, cardW - 110), cardX + 92, ry + 82);
      ctx.restore();
    });

    // 6. Footer with Scannable QR Code
    const footerY = 1608;
    ctx.strokeStyle = theme.line || 'rgba(27,36,50,0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cardX, footerY);
    ctx.lineTo(PW - cardX, footerY);
    ctx.stroke();

    const qrSize = 196;
    const qrX = PW - cardX - qrSize;
    const qrY = footerY + 38;

    // QR card
    ctx.save();
    ctx.shadowColor = 'rgba(20,30,50,0.10)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#FFFFFF';
    rrect(qrX - 10, qrY - 10, qrSize + 20, qrSize + 20, 22);
    ctx.fill();
    ctx.restore();

    const shareUrl =
      typeof window !== 'undefined' && window.location && window.location.href && window.location.protocol.startsWith('http')
        ? window.location.href.split('#')[0]
        : 'https://fold.hnie.campus/';

    if (window.LUGUO_QR && window.LUGUO_QR.drawToCanvas) {
      window.LUGUO_QR.drawToCanvas(ctx, shareUrl, qrX, qrY, qrSize, theme.ink || '#1B2432', '#FFFFFF');
    }

    // Left footer copy
    const authorLine = (booklet && booklet.author) ? booklet.author : '湖工院南校区同学';
    ctx.fillStyle = theme.accent;
    ctx.font = '700 24px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(`BY ${authorLine}`, cardX, footerY + 74);

    ctx.fillStyle = theme.ink;
    ctx.font = '900 38px "Noto Serif SC", "Songti SC", Georgia, serif';
    ctx.fillText('扫码逛同款南校区手绘地图', cardX, footerY + 132);

    ctx.fillStyle = theme.secondary;
    ctx.font = '400 23px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('4 种画风自由切换 · 含南门外卖架、小吃街与 38 处地标', cardX, footerY + 180);

    ctx.fillStyle = theme.muted;
    ctx.font = '500 20px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('折页 · FOLD  |  湖南工程学院南校区', cardX, footerY + 224);

    return new Promise((resolve) => {
      canvas.toBlob(
        (blob) => {
          const dataUrl = URL.createObjectURL(blob);
          resolve({ blob, dataUrl, width: PW, height: PH });
        },
        'image/jpeg',
        0.92
      );
    });
  }

  return {
    W,
    H,
    getExpectedTotalPages,
    renderSinglePageAt,
    renderAllPages,
    buildA5PdfBlob,
    buildA4SaddleStitchPdfBlob,
    renderFootprintPoster
  };
})();

/* ==========================================================================
   折页 (FOLD) · 湖南工程学院南校区 · 四风格二维校园地图引擎
   支持 4 套 1:1 坐标对齐的校园地图与漫游角色：
   1. woolfelt · 暖绒羊毛毡 + 小狐狸 + 飘雪
   2. kawaii   · 奶油可爱风 + 软萌小猫咪 + 樱花瓣
   3. anime    · 二次元动漫 + Q版看板娘 + 星芒粒子
   4. minimal  · 极简纸本风 + 折纸小纸飞机 + 轻风微粒
   ========================================================================== */

window.LUGUO_CAMPUS_MAP = (function () {
  const WORLD_W = 2170;
  const WORLD_H = 1347;

  const MAP_STYLES = {
    woolfelt: {
      id: 'woolfelt',
      name: '暖绒羊毛毡',
      shortName: '羊毛毡',
      icon: '🦊',
      charName: '小狐狸',
      subtitle: 'WOOL-FELT CAMPUS MAP',
      mapPath: 'assets/campus-map.webp?v=49',
      bg: '#E8D5B5',
      accent: '#C67B3C',
      particle: 'snow',
      particleIcon: '❄',
      swatch: 'linear-gradient(135deg,#F2D5A7,#C67B3C)'
    },
    kawaii: {
      id: 'kawaii',
      name: '奶油可爱风',
      shortName: '可爱风',
      icon: '🐱',
      charName: '小猫咪',
      subtitle: 'KAWAII CAMPUS MAP',
      mapPath: 'assets/campus-map-kawaii.webp?v=49',
      spritePath: 'assets/sprite-cat.webp?v=49',
      bg: '#FFF3EC',
      accent: '#E87A90',
      particle: 'sakura',
      particleIcon: '🌸',
      swatch: 'linear-gradient(135deg,#FFD1DC,#FFB0C4)'
    },
    anime: {
      id: 'anime',
      name: '二次元风',
      shortName: '二次元',
      icon: '✦',
      charName: '狐耳娘',
      subtitle: 'ANIME CAMPUS MAP',
      mapPath: 'assets/campus-map-anime.webp?v=49',
      spritePath: 'assets/sprite-animegirl.webp?v=49',
      bg: '#F4E6FA',
      accent: '#B84B8A',
      particle: 'sparkle',
      particleIcon: '✦',
      swatch: 'linear-gradient(135deg,#FF9BB8,#8E6BE8)'
    },
    minimal: {
      id: 'minimal',
      name: '纯白极简',
      shortName: '纯白风',
      icon: '✈️',
      charName: '纸飞机',
      subtitle: 'PURE WHITE CAMPUS MAP',
      mapPath: 'assets/campus-map-minimal.webp?v=49',
      bg: '#F8FAFC',
      accent: '#1D1D1F',
      particle: 'breeze',
      particleIcon: '🍃',
      swatch: 'linear-gradient(135deg,#FFFFFF,#DCE6F2)'
    }
  };

  const STYLE_ORDER = ['woolfelt', 'kawaii', 'anime', 'minimal'];

  const ASSET_PATHS = {
    map: MAP_STYLES.woolfelt.mapPath,
    idle: 'assets/fox-idle.webp?v=49',
    walk: [
      'assets/fox-walk-0.webp?v=49',
      'assets/fox-walk-1.webp?v=49',
      'assets/fox-walk-2.webp?v=49',
      'assets/fox-walk-3.webp?v=49',
      'assets/fox-walk-4.webp?v=49',
      'assets/fox-walk-5.webp?v=49'
    ]
  };

  // 38 处真实校内外建筑与周边地标（归一化坐标 0..1，2170×1347 四套风格 1:1 精准对齐）
  const LANDMARKS = [
    { id: 'south-gate', nx: 0.209, ny: 0.455, name: '南校门', desc: '与校外主干道平行的校园大门，拖着行李箱第一次走进来的地方', category: 'scenery', group: '地标' },
    { id: 'delivery-rack', nx: 0.213, ny: 0.346, name: '南校门外卖架', desc: '南校门右侧紧挨篮球场的外卖自提架，饭点下楼取外卖必打卡', category: 'food', group: '周边' },
    { id: 'snack-street', nx: 0.068, ny: 0.175, name: '南院小吃街', desc: '马路对面两排面对面超热闹的小吃摊，烧烤、炸鸡、螺蛳粉夜宵天堂', category: 'food', group: '周边' },
    { id: 'gate-shops', nx: 0.200, ny: 0.178, name: '校门口商贩街 · 眼镜店/螺蛳粉', desc: '出南校门右手边一路延伸的沿街小店，眼镜店、螺蛳粉、便利店一应俱全', category: 'food', group: '周边' },
    { id: 'luckin-guming', nx: 0.113, ny: 0.511, name: '瑞幸咖啡 · 古茗奶茶街区', desc: '马路对面沿街的咖啡与奶茶店，早八提神续命和下午茶首选', category: 'food', group: '周边' },
    { id: 'electric-college-gate', nx: 0.161, ny: 0.765, name: '湖南电气职业技术学院 · 东门', desc: '出南校门左转斜对面的兄弟院校大门，与我们南校门沿街平行错开', category: 'scenery', group: '周边' },
    { id: 'library', nx: 0.508, ny: 0.70, name: '图书馆', desc: '全校藏书最多的地方，考试周一座难求', category: 'hangout', group: '学习' },
    { id: 'canteen', nx: 0.770, ny: 0.175, name: '食堂', desc: '干饭人的主场，就在南6北边，麻辣香锅和现炒窗口yyds', category: 'food', group: '生活' },
    { id: 'laicigou-shop', nx: 0.748, ny: 0.105, name: '来此购超市 · 水果店', desc: '食堂北边的小楼，里面有来此购超市和新鲜水果店，下课顺路囤零食', category: 'food', group: '生活' },
    { id: 'culture-plaza', nx: 0.469, ny: 0.565, name: '文化广场', desc: '社团招新、晚会、拍毕业照都在这', category: 'scenery', group: '地标' },
    { id: 'track-field', nx: 0.677, ny: 0.783, name: '田径场', desc: '400米红色跑道，早操和夜跑都在这', category: 'scenery', group: '运动' },
    { id: 'wisdom-tree', nx: 0.624, ny: 0.805, name: '智慧树', desc: '操场跑道内草坪西侧的校园大树，树荫下乘凉、发呆、拍毕业照都超有氛围', category: 'scenery', group: '地标' },
    { id: 'teach-1', nx: 0.613, ny: 0.58, name: '第一教学楼', desc: '阶梯教室大，期末复习占座快', category: 'hangout', group: '学习' },
    { id: 'teach-2', nx: 0.601, ny: 0.371, name: '第二教学楼 · 机械工程学院', desc: '机械工程学院所在，也是早八的主战场', category: 'hangout', group: '学习' },
    { id: 'teach-3', nx: 0.686, ny: 0.457, name: '第三教学楼', desc: '小教室，适合安安静静自习', category: 'hangout', group: '学习' },
    { id: 'teach-4', nx: 0.816, ny: 0.423, name: '第四教学楼', desc: '机房课常驻地点', category: 'hangout', group: '学习' },
    { id: 'dorm-n10', nx: 0.645, ny: 0.125, name: '学生宿舍南10栋', desc: '最北边的宿舍楼，睡前总能听到八卦', category: 'general', group: '生活' },
    { id: 'dorm-n8', nx: 0.633, ny: 0.190, name: '学生宿舍南8栋', desc: '南10南边的红顶宿舍，外卖经常拿混', category: 'general', group: '生活' },
    { id: 'dorm-n7', nx: 0.617, ny: 0.255, name: '学生宿舍南7栋', desc: '离教学楼很近的宿舍楼，早八能多睡五分钟', category: 'general', group: '生活' },
    { id: 'dorm-n6', nx: 0.740, ny: 0.256, name: '学生宿舍南6栋', desc: '食堂南边的暖顶宿舍，下楼就能干饭', category: 'general', group: '生活' },
    { id: 'dorm-ab', nx: 0.859, ny: 0.195, name: '学生宿舍AB栋', desc: '食堂东边的宿舍楼，下楼干饭和去来此购都很近', category: 'general', group: '生活' },
    { id: 'basketball', nx: 0.347, ny: 0.405, name: '篮球场', desc: '南校门旁放学后最有烟火气的球场', category: 'scenery', group: '运动' },
    { id: 'pond', nx: 0.445, ny: 0.822, name: '池塘', desc: '图书馆旁的校园小池塘，傍晚水面映着晚霞', category: 'scenery', group: '地标' },
    { id: 'qinxin-pavilion', nx: 0.502, ny: 0.830, name: '沁馨亭', desc: '池塘里的小亭子，微风拂过水面很适合散步发呆', category: 'scenery', group: '地标' },
    { id: 'indoor-gym', nx: 0.793, ny: 0.594, name: '室内运动馆', desc: '下雨天打球就靠它', category: 'scenery', group: '运动' },
    { id: 'office', nx: 0.605, ny: 0.475, name: '办公楼 · 应用技术学院', desc: '应用技术学院办公楼，交材料、找辅导员都来这', category: 'general', group: '地标' },
    { id: 'zhishu-road', nx: 0.560, ny: 0.545, name: '知书路', desc: '横贯南校区的东西向主干道，每天上课干饭的必经之路', category: 'scenery', group: '地标' },
    { id: 'dali-road', nx: 0.548, ny: 0.220, name: '达礼路', desc: '宿舍区旁的主干道，串起南7南8南10与教学区', category: 'scenery', group: '地标' },
    { id: 'cainiao-station', nx: 0.310, ny: 0.695, name: '菜鸟驿站', desc: '校园西南侧的快递驿站，双十一和周末取件必排队', category: 'general', group: '生活' },
    { id: 'qinyun-kindergarten', nx: 0.402, ny: 0.455, name: '琴韵幼儿园', desc: '篮球场东边的小幼儿园，路过常能听到小朋友的笑声', category: 'scenery', group: '生活' },
    { id: 'complex-1', nx: 0.472, ny: 0.88, name: '综合楼1号', desc: '校园南侧的综合服务楼', category: 'general', group: '地标' },
    { id: 'complex-2', nx: 0.371, ny: 0.297, name: '综合楼2号', desc: '盖章、打印、办手续都在这', category: 'general', group: '地标' },
    { id: 'electric-lab', nx: 0.680, ny: 0.393, name: '电气实验楼 · 第二实验大楼', desc: '电气与信息工程系第二实验大楼，实验课和电路板的味道', category: 'hangout', group: '学习' },
    { id: 'lab-building', nx: 0.367, ny: 0.712, name: '实验大楼 · 电气与信息工程系', desc: '电气与信息工程系大楼，仪器很贵，进门要穿鞋套', category: 'hangout', group: '学习' },
    { id: 'eng-center', nx: 0.848, ny: 0.29, name: '工程训练中心', desc: '车钳铣焊，动手党的天堂', category: 'hangout', group: '学习' },
    { id: 'faculty-dorm', nx: 0.516, ny: 0.135, name: '教工宿舍区', desc: '老师们住的红屋顶小楼', category: 'scenery', group: '生活' },
    { id: 'faculty-west', nx: 0.379, ny: 0.63, name: '教工宿舍西区', desc: '安静的红瓦老楼，猫咪的地盘', category: 'scenery', group: '生活' },
    { id: 'retired-center', nx: 0.942, ny: 0.63, name: '离退休活动中心', desc: '爷爷奶奶下棋的地方，路过会闻到茶香', category: 'scenery', group: '地标' }
  ];

  // 大学生常用「出没标签」
  const MOMENT_PRESETS = [
    '早八顺路',
    '饭点必去',
    '自习常驻',
    '傍晚散步',
    '周末放空',
    '深夜打卡'
  ];

  const mapCache = {};
  const mapPromises = {};
  const spriteCache = {};
  let foxAssets = { idleImg: null, walkImgs: [], ready: false, promise: null };

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = (err) => reject(err);
      img.src = src;
    });
  }

  function getStyle(styleId) {
    return MAP_STYLES[styleId] || MAP_STYLES.woolfelt;
  }

  function loadMapImage(styleId = 'woolfelt') {
    const st = getStyle(styleId);
    if (mapCache[st.id]) return Promise.resolve(mapCache[st.id]);
    if (mapPromises[st.id]) return mapPromises[st.id];
    mapPromises[st.id] = loadImage(st.mapPath)
      .then((img) => {
        mapCache[st.id] = img;
        return img;
      })
      .catch((err) => {
        delete mapPromises[st.id];
        throw err;
      });
    return mapPromises[st.id];
  }

  function loadFoxSprites() {
    if (foxAssets.ready) return Promise.resolve(foxAssets);
    if (foxAssets.promise) return foxAssets.promise;
    foxAssets.promise = (async () => {
      const [idleImg, ...walkImgs] = await Promise.all([
        loadImage(ASSET_PATHS.idle),
        ...ASSET_PATHS.walk.map((src) => loadImage(src))
      ]);
      foxAssets.idleImg = idleImg;
      foxAssets.walkImgs = walkImgs;
      foxAssets.ready = true;
      return foxAssets;
    })().catch((err) => {
      foxAssets.promise = null;
      throw err;
    });
    return foxAssets.promise;
  }

  async function loadStyleAssets(styleId = 'woolfelt') {
    const st = getStyle(styleId);
    const mapImg = await loadMapImage(st.id);

    if (st.id === 'woolfelt') {
      const fox = await loadFoxSprites();
      return { style: st, mapImg, idleImg: fox.idleImg, walkImgs: fox.walkImgs, spriteImg: null };
    }

    if (st.spritePath) {
      if (!spriteCache[st.id]) {
        spriteCache[st.id] = await loadImage(st.spritePath);
      }
      return { style: st, mapImg, idleImg: null, walkImgs: [], spriteImg: spriteCache[st.id] };
    }

    // minimal: vector origami paper plane
    return { style: st, mapImg, idleImg: null, walkImgs: [], spriteImg: null };
  }

  function loadAssets() {
    return loadStyleAssets('woolfelt');
  }

  function getAssets(styleId = 'woolfelt') {
    const st = getStyle(styleId);
    return {
      style: st,
      mapImg: mapCache[st.id] || null,
      idleImg: foxAssets.idleImg,
      walkImgs: foxAssets.walkImgs,
      spriteImg: spriteCache[st.id] || null
    };
  }

  function clampNorm(v) {
    return Math.max(0.03, Math.min(0.97, Number(v) || 0.5));
  }

  function spotToNorm(spot) {
    if (!spot) return { nx: 0.39, ny: 0.70 };
    if (typeof spot.nx === 'number' && typeof spot.ny === 'number' && Number.isFinite(spot.nx) && Number.isFinite(spot.ny)) {
      return { nx: clampNorm(spot.nx), ny: clampNorm(spot.ny) };
    }
    const dx = Number(spot.dx) || 0;
    const dy = Number(spot.dy) || 0;
    return {
      nx: clampNorm(0.47 + dx / 1600),
      ny: clampNorm(0.73 - dy / 1200)
    };
  }

  function findNearestLandmark(nx, ny, maxDist = 0.065) {
    let best = null;
    let bestDist = Infinity;
    for (const lm of LANDMARKS) {
      const d = Math.hypot(lm.nx - nx, lm.ny - ny);
      if (d < bestDist) {
        bestDist = d;
        best = lm;
      }
    }
    return bestDist <= maxDist ? { landmark: best, dist: bestDist } : null;
  }

  function getLandmarkById(id) {
    return LANDMARKS.find((l) => l.id === id) || null;
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawBaseMap(ctx, x, y, w, h, options = {}) {
    const st = getStyle(options.styleId);
    const radius = typeof options.radius === 'number' ? options.radius : 18;
    const fadeColor = options.fadeColor || null;
    const img = mapCache[st.id] || mapCache.woolfelt;

    ctx.save();
    roundRect(ctx, x, y, w, h, radius);
    ctx.clip();

    ctx.fillStyle = st.bg;
    ctx.fillRect(x, y, w, h);

    if (img) {
      ctx.drawImage(img, x, y, w, h);
    } else {
      ctx.fillStyle = '#8A6A40';
      ctx.font = `600 ${Math.max(14, Math.round(w * 0.025))}px -apple-system, "PingFang SC", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`正在载入${st.name}校园地图…`, x + w / 2, y + h / 2);
    }

    if (fadeColor) {
      const edgeX = w * 0.032;
      const edgeY = h * 0.036;

      const gTop = ctx.createLinearGradient(x, y, x, y + edgeY);
      gTop.addColorStop(0, fadeColor);
      gTop.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gTop;
      ctx.fillRect(x, y, w, edgeY);

      const gBot = ctx.createLinearGradient(x, y + h - edgeY, x, y + h);
      gBot.addColorStop(0, 'rgba(255,255,255,0)');
      gBot.addColorStop(1, fadeColor);
      ctx.fillStyle = gBot;
      ctx.fillRect(x, y + h - edgeY, w, edgeY);

      const gLeft = ctx.createLinearGradient(x, y, x + edgeX, y);
      gLeft.addColorStop(0, fadeColor);
      gLeft.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gLeft;
      ctx.fillRect(x, y, edgeX, h);

      const gRight = ctx.createLinearGradient(x + w - edgeX, y, x + w, y);
      gRight.addColorStop(0, 'rgba(255,255,255,0)');
      gRight.addColorStop(1, fadeColor);
      ctx.fillStyle = gRight;
      ctx.fillRect(x + w - edgeX, y, edgeX, h);
    }

    ctx.restore();

    if (options.stitchBorder) {
      ctx.save();
      roundRect(ctx, x + 2, y + 2, w - 4, h - 4, radius);
      ctx.strokeStyle = options.stitchColor || 'rgba(138, 90, 43, 0.28)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawFeltTrail(ctx, points, color = '#8A5A2B', width = 4) {
    if (!points || points.length < 2) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([width * 2.2, width * 2.4]);
    ctx.beginPath();
    points.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.restore();
  }

  return {
    WORLD_W,
    WORLD_H,
    MAP_STYLES,
    STYLE_ORDER,
    ASSET_PATHS,
    LANDMARKS,
    MOMENT_PRESETS,
    getStyle,
    loadMapImage,
    loadStyleAssets,
    loadAssets,
    getAssets,
    spotToNorm,
    findNearestLandmark,
    getLandmarkById,
    drawBaseMap,
    drawFeltTrail
  };
})();

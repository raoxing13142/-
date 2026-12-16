/* ==========================================================================
   折页 (FOLD) · 四套纸本油墨配色、POI 分类映射表、30字引导句池、日杂 Risograph 样刊插画
   ========================================================================== */

window.LUGUO_DATA = (function () {
  const THEMES = {
    woolfelt: {
      id: 'woolfelt',
      label: '羊毛毡',
      fullName: '暖绒羊毛毡',
      paper: '#FAF4E8',
      ink: '#4A2E14',
      secondary: '#7A5634',
      muted: '#A68868',
      accent: '#C67B3C',
      accentSoft: 'rgba(198, 123, 60, 0.14)',
      line: 'rgba(74, 46, 20, 0.12)',
      ringStroke: 'rgba(198, 123, 60, 0.28)'
    },
    iceblue: {
      id: 'iceblue',
      label: '海盐蓝',
      fullName: '浅雾海盐蓝',
      paper: '#F5F9FE',
      ink: '#1B2432',
      secondary: '#5B6B7F',
      muted: '#94A3B5',
      accent: '#4F82C4',
      accentSoft: 'rgba(79, 130, 196, 0.11)',
      line: 'rgba(27, 36, 50, 0.10)',
      ringStroke: 'rgba(79, 130, 196, 0.22)'
    },
    softlilac: {
      id: 'softlilac',
      label: '丁香紫',
      fullName: '淡雾丁香紫',
      paper: '#F8F5FE',
      ink: '#241F30',
      secondary: '#655E77',
      muted: '#9B94AC',
      accent: '#7D6AB0',
      accentSoft: 'rgba(125, 106, 176, 0.11)',
      line: 'rgba(36, 31, 48, 0.10)',
      ringStroke: 'rgba(125, 106, 176, 0.22)'
    },
    bluebell: {
      id: 'bluebell',
      label: '蓝紫雾',
      fullName: '蓝紫暮光',
      paper: '#F5F7FE',
      ink: '#1F2233',
      secondary: '#5E647A',
      muted: '#949AB0',
      accent: '#5D70BA',
      accentSoft: 'rgba(93, 112, 186, 0.11)',
      line: 'rgba(31, 34, 51, 0.10)',
      ringStroke: 'rgba(93, 112, 186, 0.22)'
    },
    mistgreen: {
      id: 'mistgreen',
      label: '浅云绿',
      fullName: '浅云青绿',
      paper: '#F5FBF8',
      ink: '#1C2922',
      secondary: '#576B60',
      muted: '#8FA297',
      accent: '#4E8668',
      accentSoft: 'rgba(78, 134, 104, 0.11)',
      line: 'rgba(28, 41, 34, 0.10)',
      ringStroke: 'rgba(78, 134, 104, 0.22)'
    }
  };

  const CATEGORIES = {
    food: { id: 'food', label: '吃喝', en: 'FOOD & DRINK' },
    hangout: { id: 'hangout', label: '逛坐', en: 'STAY & CHILL' },
    scenery: { id: 'scenery', label: '风景', en: 'WALK & VIEW' },
    general: { id: 'general', label: '通用', en: 'MEMORY' }
  };

  function mapPoiCategory(typeCode, typeText, name) {
    const code = String(typeCode || '');
    const text = `${typeText || ''} ${name || ''}`;

    if (code.startsWith('0505') || /咖啡|茶馆|书店|自习|甜品|烘焙|酒吧|清吧|猫咖|杂货/.test(text)) {
      if (/书店|自习|咖啡|茶馆|清吧|猫咖|杂货|唱片|画廊|美术馆|电影院/.test(text)) {
        return 'hangout';
      }
      return 'food';
    }
    if (code.startsWith('05') || /饭|粉|面|烧烤|火锅|麻辣烫|小吃|粥|饺|包|食堂|奶茶|炸鸡|糖水|烤肉|菜馆|排档/.test(text)) {
      return 'food';
    }
    if (code.startsWith('11') || /公园|湖|操场|天台|江边|河畔|草坪|绿道|桥|广场|山|林|落日|海边/.test(text)) {
      return 'scenery';
    }
    if (code.startsWith('14') || code.startsWith('08') || /书|图书馆|影院|文创|市集|琴房/.test(text)) {
      return 'hangout';
    }
    return 'general';
  }

  const PROMPT_POOLS = {
    food: [
      '每次去必点的是',
      '最念念不忘那碗',
      '带朋友来都会点一份',
      '下晚课最馋他家的',
      '老板给得最足的是',
      '夏天去一定要加一份',
      '吃完最难忘的是'
    ],
    hangout: [
      '最喜欢靠窗坐着点杯',
      '在这儿翻完过一本',
      '每次来都会挑走一张',
      '店里最戳我的是角落的',
      '赶论文最爱占着那张',
      '周末下午最适合听着'
    ],
    scenery: [
      '傍晚散步总能撞见',
      '每次路过都会停下来看',
      '秋天这里最好看的是',
      '吹着晚风最适合站在',
      '下过雨后空气里全是',
      '最喜欢在这拍一张'
    ],
    general: [
      '毕业前最想再逛一次',
      '在这里留过一张',
      '每次经过都会想起',
      '最熟悉的是门口那块',
      '陪我度过一整个学期的',
      '只有常来才懂的秘密是'
    ]
  };

  const PRESET_POIS = [
    { name: '老李螺蛳粉', address: '南门后街 18 号', typeCode: '050100', typeText: '餐饮服务;快餐厅', dx: 140, dy: -210 },
    { name: '阿婆豆花糖水铺', address: '南门小吃巷口', typeCode: '050800', typeText: '餐饮服务;甜品店', dx: -160, dy: -190 },
    { name: '山谷旧书店', address: '学林路 42 号二楼', typeCode: '140500', typeText: '科教文化;书店', dx: 360, dy: 110 },
    { name: '三棵树手冲咖啡', address: '文萃街拐角', typeCode: '050500', typeText: '餐饮服务;咖啡厅', dx: -290, dy: 150 },
    { name: '西操场看台', address: '校内西区田径场', typeCode: '110100', typeText: '风景名胜;操场', dx: -420, dy: 280 },
    { name: '二食堂三楼砂锅', address: '学生第二食堂 3F', typeCode: '050100', typeText: '餐饮服务;食堂', dx: 85, dy: 180 },
    { name: '南湖木栈道', address: '南湖东岸柳树下', typeCode: '110101', typeText: '风景名胜;公园湖泊', dx: 480, dy: -320 },
    { name: '深夜烤冷面摊', address: '南门天桥下右转', typeCode: '050400', typeText: '餐饮服务;夜市小吃', dx: 220, dy: -260 },
    { name: '胶片与黑胶杂货铺', address: '老街 9 号院', typeCode: '060000', typeText: '购物;杂货唱片店', dx: -520, dy: -410 }
  ];

  // 日杂 Risograph / Popeye 风格极简城市插画样图（构图干净、色彩克制、有叙事感）
  function createEditorialArtwork(scene) {
    const W = 1200;
    const H = 1000;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    if (scene === 'noodle') {
      // 深夜街头暖光小店（深蓝夜幕 + 暖橘木格窗 + 朱砂布帘）
      ctx.fillStyle = '#1E2532';
      ctx.fillRect(0, 0, W, H);
      // Concrete facade
      ctx.fillStyle = '#2B3342';
      ctx.fillRect(120, 140, 960, 700);
      // Glowing warm shop interior
      const glow = ctx.createLinearGradient(0, 260, 0, 780);
      glow.addColorStop(0, '#F7C97E');
      glow.addColorStop(1, '#E28C4A');
      ctx.fillStyle = glow;
      ctx.fillRect(210, 260, 780, 480);
      // Wooden window mullions
      ctx.fillStyle = '#241F1E';
      ctx.fillRect(465, 260, 14, 480);
      ctx.fillRect(720, 260, 14, 480);
      ctx.fillRect(210, 565, 780, 14);
      // Hanging Noren curtains (3 terracotta panels)
      ctx.fillStyle = '#B8422B';
      ctx.fillRect(210, 260, 240, 170);
      ctx.fillRect(480, 260, 240, 170);
      ctx.fillRect(750, 260, 240, 170);
      // Warm glowing paper lantern hanging left
      ctx.fillStyle = '#FFE8B8';
      ctx.beginPath();
      ctx.ellipse(275, 488, 36, 48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1E2532';
      ctx.fillRect(256, 434, 38, 10);
      ctx.fillRect(256, 532, 38, 10);
      // Sidewalk & warm light spill
      ctx.fillStyle = '#171C26';
      ctx.fillRect(0, 740, W, 260);
      ctx.fillStyle = 'rgba(247, 201, 126, 0.16)';
      ctx.beginPath();
      ctx.moveTo(210, 740); ctx.lineTo(990, 740); ctx.lineTo(1120, 1000); ctx.lineTo(80, 1000);
      ctx.closePath();
      ctx.fill();
    } else if (scene === 'dessert') {
      // 午后糖水铺遮阳棚与阳光墙面
      ctx.fillStyle = '#EFE9DD';
      ctx.fillRect(0, 0, W, H);
      // Diagonal golden sunbeam
      ctx.fillStyle = '#F7E7C6';
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(740, 0); ctx.lineTo(1200, 780); ctx.lineTo(260, 1000); ctx.lineTo(0, 1000);
      ctx.closePath();
      ctx.fill();
      // Striped retro awning at top
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#2E5E4E' : '#FAF6EE';
        ctx.fillRect(i * 150, 0, 150, 220);
      }
      // Scalloped awning shadow
      ctx.fillStyle = 'rgba(30, 38, 34, 0.10)';
      ctx.fillRect(0, 220, W, 42);
      // Warm wooden counter at bottom
      ctx.fillStyle = '#C28E5C';
      ctx.fillRect(0, 690, W, 310);
      ctx.fillStyle = '#A67547';
      ctx.fillRect(0, 690, W, 20);
      // Ceramic dessert bowl + spoon
      ctx.fillStyle = '#FAF8F4';
      ctx.beginPath();
      ctx.arc(600, 620, 145, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#D96B43';
      ctx.fillRect(455, 620, 290, 18);
      // Soft bowl shadow
      ctx.fillStyle = 'rgba(60, 40, 24, 0.18)';
      ctx.beginPath();
      ctx.ellipse(615, 768, 118, 16, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (scene === 'bookstore') {
      // 安静旧书店：墨绿墙面 + 暖黄台灯光束 + 彩色书脊
      ctx.fillStyle = '#1E332A';
      ctx.fillRect(0, 0, W, H);
      // Warm lamp cone of light
      const cone = ctx.createLinearGradient(600, 180, 600, 860);
      cone.addColorStop(0, 'rgba(255, 226, 158, 0.45)');
      cone.addColorStop(1, 'rgba(255, 226, 158, 0.04)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(540, 220); ctx.lineTo(660, 220); ctx.lineTo(980, 820); ctx.lineTo(220, 820);
      ctx.closePath();
      ctx.fill();
      // Hanging brass pendant lamp
      ctx.strokeStyle = '#D7B97E';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(600, 0); ctx.lineTo(600, 175);
      ctx.stroke();
      ctx.fillStyle = '#D7B97E';
      ctx.beginPath();
      ctx.arc(600, 220, 74, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      // Wooden bookshelf & vintage books
      ctx.fillStyle = '#3B2B22';
      ctx.fillRect(140, 740, 920, 32);
      const books = [
        [240, 560, 56, 180, '#C85338'],
        [304, 590, 44, 150, '#E8DFCF'],
        [356, 540, 62, 200, '#2B4C7E'],
        [426, 600, 48, 140, '#D49A52'],
        [540, 690, 210, 50, '#E8DFCF'],
        [560, 646, 170, 44, '#B8422B'],
        [790, 565, 58, 175, '#4A6E5D'],
        [856, 595, 50, 145, '#E3B778']
      ];
      books.forEach(([x, y, w, h, c]) => {
        ctx.fillStyle = c;
        ctx.fillRect(x, y, w, h);
      });
    } else if (scene === 'coffee') {
      // 下午三点咖啡馆桌面光影（极简几何构图）
      ctx.fillStyle = '#E8E3D9';
      ctx.fillRect(0, 0, W, H);
      // Sunlit window rectangle cast on table
      ctx.fillStyle = '#FAF7F0';
      ctx.beginPath();
      ctx.moveTo(220, 120); ctx.lineTo(1060, 120); ctx.lineTo(920, 880); ctx.lineTo(80, 880);
      ctx.closePath();
      ctx.fill();
      // Window frame cross shadow
      ctx.fillStyle = 'rgba(42, 46, 52, 0.08)';
      ctx.beginPath();
      ctx.moveTo(620, 120); ctx.lineTo(650, 120); ctx.lineTo(510, 880); ctx.lineTo(480, 880);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(140, 470, 880, 24);
      // Long mug shadow
      ctx.fillStyle = 'rgba(30, 34, 40, 0.14)';
      ctx.beginPath();
      ctx.ellipse(540, 560, 165, 92, -0.25, 0, Math.PI * 2);
      ctx.fill();
      // Top-down saucer + coffee mug
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(640, 500, 148, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#233A5E';
      ctx.beginPath();
      ctx.arc(640, 500, 96, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6E4730';
      ctx.beginPath();
      ctx.arc(640, 500, 80, 0, Math.PI * 2);
      ctx.fill();
      // Latte art ring
      ctx.strokeStyle = 'rgba(248, 240, 226, 0.72)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(640, 500, 40, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // 西操场看台 · 永井博 (Hiroshi Nagai) 风格黄昏天空与跑道
      const sky = ctx.createLinearGradient(0, 0, 0, 620);
      sky.addColorStop(0, '#223558');
      sky.addColorStop(0.48, '#7A546E');
      sky.addColorStop(0.82, '#E08B63');
      sky.addColorStop(1, '#F5C689');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, 620);

      // Crescent moon
      ctx.fillStyle = '#FFF5DC';
      ctx.beginPath();
      ctx.arc(880, 190, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#334160';
      ctx.beginPath();
      ctx.arc(896, 180, 31, 0, Math.PI * 2);
      ctx.fill();

      // Distant trees silhouette
      ctx.fillStyle = '#1E2530';
      for (let i = 0; i < 14; i++) {
        ctx.beginPath();
        ctx.arc(i * 98, 610, 56 + (i % 3) * 18, Math.PI, 0);
        ctx.fill();
      }
      ctx.fillRect(0, 608, W, 80);

      // Terracotta running track & white lanes
      ctx.fillStyle = '#B84A39';
      ctx.fillRect(0, 688, W, 312);
      ctx.strokeStyle = 'rgba(255, 248, 238, 0.75)';
      ctx.lineWidth = 5;
      [740, 805, 875, 950].forEach((ly) => {
        ctx.beginPath();
        ctx.moveTo(0, ly);
        ctx.lineTo(W, ly);
        ctx.stroke();
      });
    }

    // Subtle tactile Risograph paper grain across entire artwork
    const grain = document.createElement('canvas');
    grain.width = 160;
    grain.height = 160;
    const gctx = grain.getContext('2d');
    const imgData = gctx.createImageData(160, 160);
    for (let i = 0; i < imgData.data.length; i += 4) {
      const v = Math.random() * 255;
      imgData.data[i] = v;
      imgData.data[i + 1] = v;
      imgData.data[i + 2] = v;
      imgData.data[i + 3] = 14;
    }
    gctx.putImageData(imgData, 0, 0);
    ctx.fillStyle = ctx.createPattern(grain, 'repeat');
    ctx.fillRect(0, 0, W, H);

    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.9);
    });
  }

  async function buildSampleBooklet() {
    const specs = [
      {
        id: 'demo-1',
        name: '南校门',
        category: 'scenery',
        landmarkId: 'south-gate',
        landmarkName: '南校门',
        momentTag: '傍晚散步',
        nx: 0.209,
        ny: 0.455,
        note: '大一拖着行李箱第一次走进来的地方，落日照在牌坊上特别温柔。',
        date: '2026.09.06',
        scene: 'track'
      },
      {
        id: 'demo-2',
        name: '食堂麻辣香锅',
        category: 'food',
        landmarkId: 'canteen',
        landmarkName: '食堂',
        momentTag: '饭点必去',
        nx: 0.770,
        ny: 0.175,
        note: '干饭人的主场，每次下课狂奔过去必点微辣加藕片和冻豆腐。',
        date: '2026.10.14',
        scene: 'noodle'
      },
      {
        id: 'demo-3',
        name: '图书馆靠窗自习位',
        category: 'hangout',
        landmarkId: 'library',
        landmarkName: '图书馆',
        momentTag: '自习常驻',
        nx: 0.508,
        ny: 0.70,
        note: '考试周一座难求，最喜欢三楼靠窗那排能晒到午后太阳的桌子。',
        date: '2026.11.03',
        scene: 'bookstore'
      },
      {
        id: 'demo-4',
        name: '第二教学楼早八',
        category: 'hangout',
        landmarkId: 'teach-2',
        landmarkName: '第二教学楼',
        momentTag: '早八顺路',
        nx: 0.601,
        ny: 0.371,
        note: '早八主战场，左手豆浆右手包子踩着铃声冲进教室的日常。',
        date: '2026.11.16',
        scene: 'coffee'
      },
      {
        id: 'demo-5',
        name: '文化广场银杏与晚会',
        category: 'scenery',
        landmarkId: 'culture-plaza',
        landmarkName: '文化广场',
        momentTag: '周末放空',
        nx: 0.469,
        ny: 0.565,
        note: '社团招新、草坪音乐节和拍毕业照都在这，风吹着特别自由。',
        date: '2026.11.24',
        scene: 'dessert'
      },
      {
        id: 'demo-6',
        name: '田径场红色跑道',
        category: 'scenery',
        landmarkId: 'track-field',
        landmarkName: '田径场',
        momentTag: '傍晚散步',
        nx: 0.677,
        ny: 0.783,
        note: '400米红色跑道，傍晚散步总能撞见橘色晚霞和一起夜跑的人。',
        date: '2026.12.01',
        scene: 'track'
      }
    ];

    const spots = [];
    for (const s of specs) {
      const photoBlob = await createEditorialArtwork(s.scene);
      spots.push({
        id: s.id,
        name: s.name,
        category: s.category,
        landmarkId: s.landmarkId,
        landmarkName: s.landmarkName,
        momentTag: s.momentTag,
        note: s.note,
        date: s.date,
        nx: s.nx,
        ny: s.ny,
        isLocated: true,
        photoBlob
      });
    }

    return {
      isDemo: true,
      theme: 'iceblue',
      title: '南校区漫游折页',
      subtitle: '在湖南工程学院南校区留下的四年脚印',
      author: '林同学 · 2026',
      spots
    };
  }

  return {
    THEMES,
    CATEGORIES,
    PROMPT_POOLS,
    PRESET_POIS,
    mapPoiCategory,
    buildSampleBooklet
  };
})();

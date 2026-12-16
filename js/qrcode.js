/* ==========================================================================
   折页 (FOLD) · 零依赖标准 QR Code 编码器 (ISO/IEC 18004, Byte Mode, EC Level M)
   用于离线生成可被微信/相机直接扫码的 9:16 校园足迹海报二维码
   ========================================================================== */

window.LUGUO_QR = (function () {
  // GF(256) with primitive polynomial 0x11d
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsGeneratorPoly(ecCount) {
    let poly = [1];
    for (let i = 0; i < ecCount; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeEC(data, ecCount) {
    const gen = rsGeneratorPoly(ecCount);
    const rem = new Uint8Array(ecCount);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ rem[0];
      for (let j = 0; j < ecCount - 1; j++) rem[j] = rem[j + 1];
      rem[ecCount - 1] = 0;
      if (factor !== 0) {
        for (let j = 0; j < ecCount; j++) {
          rem[j] ^= gfMul(gen[j + 1], factor);
        }
      }
    }
    return rem;
  }

  // Version 1..10 tables for EC Level M:
  // [totalCodewords, ecPerBlock, [[numBlocks, dataCodewordsPerBlock], ...], alignmentPositions]
  const VERSIONS_M = {
    1:  [26,  10, [[1, 16]], []],
    2:  [44,  16, [[1, 28]], [6, 18]],
    3:  [70,  26, [[1, 44]], [6, 22]],
    4:  [100, 18, [[2, 32]], [6, 26]],
    5:  [134, 24, [[2, 43]], [6, 30]],
    6:  [172, 16, [[4, 27]], [6, 34]],
    7:  [196, 18, [[4, 31]], [6, 22, 38]],
    8:  [242, 22, [[2, 38], [2, 39]], [6, 24, 42]],
    9:  [292, 22, [[3, 36], [2, 37]], [6, 26, 46]],
    10: [346, 26, [[4, 43], [1, 44]], [6, 28, 50]]
  };

  // Precomputed 15-bit format info for EC Level M (00) + mask 0..7
  const FORMAT_M = [
    0x5412, 0x5125, 0x5e7c, 0x5b4b,
    0x45f9, 0x40ce, 0x4f97, 0x4aa0
  ];

  // Precomputed 18-bit version info for versions 7..10
  const VERSION_INFO = {
    7:  0x07c94,
    8:  0x085bc,
    9:  0x09a99,
    10: 0x0a4d3
  };

  function encodeUtf8(str) {
    if (typeof TextEncoder !== 'undefined') {
      return Array.from(new TextEncoder().encode(str));
    }
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return out;
  }

  function pickVersion(byteLen) {
    for (let v = 1; v <= 10; v++) {
      const blocks = VERSIONS_M[v][2];
      const dataCap = blocks.reduce((sum, b) => sum + b[0] * b[1], 0);
      const headerBits = 4 + (v < 10 ? 8 : 16);
      if (headerBits + byteLen * 8 <= dataCap * 8) return v;
    }
    return 10;
  }

  function buildCodewords(bytes, version) {
    const [, ecPerBlock, blocks] = VERSIONS_M[version];
    const totalData = blocks.reduce((s, b) => s + b[0] * b[1], 0);

    const bits = [];
    function pushBits(val, len) {
      for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    }

    // Mode 0100 (Byte)
    pushBits(0x4, 4);
    pushBits(bytes.length, version < 10 ? 8 : 16);
    for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);

    // Terminator up to 4 bits
    const maxBits = totalData * 8;
    const term = Math.min(4, maxBits - bits.length);
    for (let i = 0; i < term; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataBytes = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      dataBytes.push(b);
    }
    const padBytes = [0xec, 0x11];
    let pi = 0;
    while (dataBytes.length < totalData) {
      dataBytes.push(padBytes[pi % 2]);
      pi++;
    }

    // Split into RS blocks
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (const [count, len] of blocks) {
      for (let i = 0; i < count; i++) {
        const slice = dataBytes.slice(offset, offset + len);
        offset += len;
        dataBlocks.push(slice);
        ecBlocks.push(rsComputeEC(slice, ecPerBlock));
      }
    }

    // Interleave data then EC
    const out = [];
    const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
    for (let i = 0; i < maxDataLen; i++) {
      for (const blk of dataBlocks) {
        if (i < blk.length) out.push(blk[i]);
      }
    }
    for (let i = 0; i < ecPerBlock; i++) {
      for (const blk of ecBlocks) out.push(blk[i]);
    }
    return out;
  }

  function createMatrix(version) {
    const size = version * 4 + 17;
    const mod = Array.from({ length: size }, () => new Int8Array(size)); // 0 empty, 1 light, 2 dark
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    function setFunc(r, c, dark) {
      if (r < 0 || c < 0 || r >= size || c >= size) return;
      mod[r][c] = dark ? 2 : 1;
      isFunc[r][c] = 1;
    }

    function drawFinder(top, left) {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const rr = top + r;
          const cc = left + c;
          if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
          const inBox = r >= 0 && r <= 6 && c >= 0 && c <= 6;
          const dark =
            inBox &&
            (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
          setFunc(rr, cc, dark);
        }
      }
    }

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Alignment patterns
    const alignPos = VERSIONS_M[version][3];
    for (let i = 0; i < alignPos.length; i++) {
      for (let j = 0; j < alignPos.length; j++) {
        const cr = alignPos[i];
        const cc = alignPos[j];
        if (isFunc[cr][cc]) continue;
        for (let r = -2; r <= 2; r++) {
          for (let c = -2; c <= 2; c++) {
            const dark = Math.max(Math.abs(r), Math.abs(c)) !== 1;
            setFunc(cr + r, cc + c, dark);
          }
        }
      }
    }

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      if (!isFunc[6][i]) setFunc(6, i, i % 2 === 0);
      if (!isFunc[i][6]) setFunc(i, 6, i % 2 === 0);
    }

    // Dark module + reserve format info
    setFunc(size - 8, 8, true);
    for (let i = 0; i < 9; i++) {
      if (i !== 6) {
        isFunc[8][i] = 1;
        isFunc[i][8] = 1;
      }
    }
    for (let i = 0; i < 8; i++) {
      isFunc[8][size - 1 - i] = 1;
      isFunc[size - 1 - i][8] = 1;
    }

    // Version info for >= 7
    if (version >= 7) {
      const vbits = VERSION_INFO[version];
      for (let i = 0; i < 18; i++) {
        const dark = ((vbits >> i) & 1) === 1;
        const a = Math.floor(i / 3);
        const b = (i % 3) + size - 11;
        setFunc(a, b, dark);
        setFunc(b, a, dark);
      }
    }

    return { size, mod, isFunc };
  }

  function applyFormat(mod, size, mask) {
    const bits = FORMAT_M[mask];
    for (let i = 0; i < 15; i++) {
      const dark = ((bits >> i) & 1) === 1 ? 2 : 1;
      if (i < 6) mod[i][8] = dark;
      else if (i < 8) mod[i + 1][8] = dark;
      else mod[size - 15 + i][8] = dark;

      if (i < 8) mod[8][size - 1 - i] = dark;
      else if (i < 9) mod[8][15 - i] = dark;
      else mod[8][14 - i] = dark;
    }
  }

  function maskBit(mask, r, c) {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  }

  function scorePenalty(mod, size) {
    let score = 0;
    // Rule 1: 5+ same color in row/col
    for (let r = 0; r < size; r++) {
      let run = 1;
      for (let c = 1; c < size; c++) {
        if (mod[r][c] === mod[r][c - 1]) {
          run++;
          if (run === 5) score += 3;
          else if (run > 5) score += 1;
        } else run = 1;
      }
    }
    for (let c = 0; c < size; c++) {
      let run = 1;
      for (let r = 1; r < size; r++) {
        if (mod[r][c] === mod[r - 1][c]) {
          run++;
          if (run === 5) score += 3;
          else if (run > 5) score += 1;
        } else run = 1;
      }
    }
    // Rule 2: 2x2 blocks
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const v = mod[r][c];
        if (v === mod[r][c + 1] && v === mod[r + 1][c] && v === mod[r + 1][c + 1]) {
          score += 3;
        }
      }
    }
    return score;
  }

  function generate(text) {
    const raw = String(text || 'https://fold.campus/');
    const bytes = encodeUtf8(raw).slice(0, 210);
    const version = pickVersion(bytes.length);
    const codewords = buildCodewords(bytes, version);
    const { size, mod, isFunc } = createMatrix(version);

    // Place data bits in zigzag
    const bits = [];
    for (let i = 0; i < codewords.length; i++) {
      for (let b = 7; b >= 0; b--) bits.push((codewords[i] >> b) & 1);
    }

    let bitIdx = 0;
    let upward = true;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        const r = upward ? size - 1 - vert : vert;
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          if (isFunc[r][c]) continue;
          const bit = bitIdx < bits.length ? bits[bitIdx++] : 0;
          mod[r][c] = bit ? 2 : 1;
        }
      }
      upward = !upward;
    }

    // Try all 8 masks and pick lowest penalty
    let bestMask = 0;
    let bestScore = Infinity;
    let bestMod = null;

    for (let m = 0; m < 8; m++) {
      const trial = mod.map((row) => Int8Array.from(row));
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (!isFunc[r][c] && maskBit(m, r, c)) {
            trial[r][c] = trial[r][c] === 2 ? 1 : 2;
          }
        }
      }
      applyFormat(trial, size, m);
      const sc = scorePenalty(trial, size);
      if (sc < bestScore) {
        bestScore = sc;
        bestMask = m;
        bestMod = trial;
      }
    }

    return {
      size,
      isDark: (r, c) => bestMod[r][c] === 2
    };
  }

  function drawToCanvas(ctx, text, x, y, drawSize, darkColor = '#1B2432', lightColor = '#FFFFFF') {
    const qr = generate(text);
    const quiet = 2;
    const total = qr.size + quiet * 2;
    const cell = drawSize / total;

    ctx.save();
    ctx.fillStyle = lightColor;
    ctx.fillRect(x, y, drawSize, drawSize);
    ctx.fillStyle = darkColor;
    for (let r = 0; r < qr.size; r++) {
      for (let c = 0; c < qr.size; c++) {
        if (qr.isDark(r, c)) {
          ctx.fillRect(
            x + (c + quiet) * cell,
            y + (r + quiet) * cell,
            Math.ceil(cell),
            Math.ceil(cell)
          );
        }
      }
    }
    ctx.restore();
  }

  return { generate, drawToCanvas };
})();

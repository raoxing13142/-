/* ==========================================================================
   路过 · EXIF 解析 + WGS-84转GCJ-02 + 距离/步行时间计算 + 导入即压图 (1800px@0.82)
   严格执行顺序：先读 EXIF → 再 Canvas 压缩，防止 EXIF 丢失
   ========================================================================== */

window.LUGUO_EXIF = (function () {
  const PI = Math.PI;
  const A = 6378245.0;
  const EE = 0.00669342162296594323;

  function outOfChina(lat, lng) {
    return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
  }

  function transformLat(x, y) {
    let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
    ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
    ret += ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin((y / 3.0) * PI)) * 2.0) / 3.0;
    ret += ((160.0 * Math.sin((y / 12.0) * PI) + 320 * Math.sin((y * PI) / 30.0)) * 2.0) / 3.0;
    return ret;
  }

  function transformLng(x, y) {
    let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
    ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
    ret += ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin((x / 3.0) * PI)) * 2.0) / 3.0;
    ret += ((150.0 * Math.sin((x / 12.0) * PI) + 300.0 * Math.sin((x / 30.0) * PI)) * 2.0) / 3.0;
    return ret;
  }

  function wgs84ToGcj02(lat, lng) {
    if (outOfChina(lat, lng)) return { lat, lng };
    let dLat = transformLat(lng - 105.0, lat - 35.0);
    let dLng = transformLng(lng - 105.0, lat - 35.0);
    const radLat = (lat / 180.0) * PI;
    let magic = Math.sin(radLat);
    magic = 1 - EE * magic * magic;
    const sqrtMagic = Math.sqrt(magic);
    dLat = (dLat * 180.0) / (((A * (1 - EE)) / (magic * sqrtMagic)) * PI);
    dLng = (dLng * 180.0) / ((A / sqrtMagic) * Math.cos(radLat) * PI);
    return {
      lat: +(lat + dLat).toFixed(6),
      lng: +(lng + dLng).toFixed(6)
    };
  }

  // 计算两点相对偏移（米：dx 东为正，dy 北为正）与直线距离
  function relativeOffsetMeters(anchorLat, anchorLng, targetLat, targetLng) {
    const dy = (targetLat - anchorLat) * 111320;
    const dx = (targetLng - anchorLng) * 111320 * Math.cos((anchorLat * PI) / 180);
    const dist = Math.hypot(dx, dy);
    return { dx, dy, dist };
  }

  // 步行时间换算：直线米数 ÷ 60（内含 1.35 绕行系数）；超 25 分钟改标 km
  function formatWalkTime(straightMeters) {
    const dist = Math.max(0, Number(straightMeters) || 0);
    const mins = Math.max(1, Math.round(dist / 60));
    if (mins > 25) {
      const km = ((dist * 1.35) / 1000).toFixed(1);
      return { text: `约 ${km} km`, short: `${km}km`, mins, isFar: true };
    }
    return { text: `走 ${mins} 分钟`, short: `走${mins}分`, mins, isFar: false };
  }

  function formatDirection(dx, dy) {
    if (Math.hypot(dx, dy) < 25) return '附近';
    const angle = (Math.atan2(dx, dy) * 180) / PI; // 0 = N, 90 = E
    const deg = (angle + 360) % 360;
    const dirs = ['正北', '东北', '正东', '东南', '正南', '西南', '正西', '西北'];
    return dirs[Math.round(deg / 45) % 8];
  }

  // 纯前端零依赖 JPEG EXIF GPS & DateTimeOriginal 读取器
  function parseJpegExif(arrayBuffer) {
    const view = new DataView(arrayBuffer);
    if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) {
      return null;
    }

    let offset = 2;
    const length = view.byteLength;

    while (offset + 4 < length) {
      // Skip any 0xFF padding bytes
      if (view.getUint8(offset) !== 0xff) break;
      while (offset < length && view.getUint8(offset) === 0xff) {
        offset++;
      }
      if (offset >= length) break;
      const markerByte = view.getUint8(offset);
      offset++;

      // SOS (0xDA) or EOI (0xD9): image scan started or ended, no more metadata segments
      if (markerByte === 0xda || markerByte === 0xd9) break;
      // Standalone markers without length (RST0..RST7, TEM, SOI)
      if ((markerByte >= 0xd0 && markerByte <= 0xd8) || markerByte === 0x01) continue;

      if (offset + 2 > length) break;
      const segSize = view.getUint16(offset, false);
      if (segSize < 2 || offset + segSize > length) break;

      if (markerByte === 0xe1) {
        // APP1 segment: check if it starts with "Exif\0\0" (0x45786966)
        if (segSize < 14 || view.getUint32(offset + 2, false) !== 0x45786966) {
          // Could be XMP or other APP1 metadata — skip and keep scanning!
          offset += segSize;
          continue;
        }
        const tiffStart = offset + 8;
        const little = view.getUint16(tiffStart, false) === 0x4949;
        const firstIfdOffset = view.getUint32(tiffStart + 4, little);
        const ifd0 = tiffStart + firstIfdOffset;

        const result = { lat: null, lng: null, date: null };
        let gpsIfdOffset = null;
        let exifIfdOffset = null;

        const entries0 = readIfdEntries(view, ifd0, little);
        for (const e of entries0) {
          if (e.tag === 0x8825) gpsIfdOffset = tiffStart + e.valueOffset;
          if (e.tag === 0x8769) exifIfdOffset = tiffStart + e.valueOffset;
          if (e.tag === 0x0132 && !result.date) {
            result.date = readAscii(view, tiffStart + e.valueOffset, e.count);
          }
        }

        if (exifIfdOffset && exifIfdOffset < length) {
          const exifEntries = readIfdEntries(view, exifIfdOffset, little);
          for (const e of exifEntries) {
            if (e.tag === 0x9003) {
              result.date = readAscii(view, tiffStart + e.valueOffset, e.count);
            }
          }
        }

        if (gpsIfdOffset && gpsIfdOffset < length) {
          const gpsEntries = readIfdEntries(view, gpsIfdOffset, little);
          let latRef = 'N', lngRef = 'E', latArr = null, lngArr = null;
          for (const e of gpsEntries) {
            if (e.tag === 0x0001) latRef = String.fromCharCode(view.getUint8(e.entryOffset + 8));
            if (e.tag === 0x0002) latArr = readRationals(view, tiffStart + e.valueOffset, 3, little);
            if (e.tag === 0x0003) lngRef = String.fromCharCode(view.getUint8(e.entryOffset + 8));
            if (e.tag === 0x0004) lngArr = readRationals(view, tiffStart + e.valueOffset, 3, little);
          }
          if (latArr && lngArr) {
            let lat = latArr[0] + latArr[1] / 60 + latArr[2] / 3600;
            let lng = lngArr[0] + lngArr[1] / 60 + lngArr[2] / 3600;
            if (latRef === 'S') lat = -lat;
            if (lngRef === 'W') lng = -lng;
            if (isFinite(lat) && isFinite(lng) && (lat !== 0 || lng !== 0)) {
              const gcj = wgs84ToGcj02(lat, lng);
              result.lat = gcj.lat;
              result.lng = gcj.lng;
            }
          }
        }

        if (result.date) {
          const m = result.date.match(/(\d{4})[:\-](\d{2})[:\-](\d{2})/);
          result.date = m ? `${m[1]}.${m[2]}.${m[3]}` : null;
        }
        return result;
      }

      offset += segSize;
    }
    return null;
  }

  function readIfdEntries(view, start, little) {
    const out = [];
    if (start + 2 > view.byteLength) return out;
    const count = view.getUint16(start, little);
    for (let i = 0; i < count; i++) {
      const entryOffset = start + 2 + i * 12;
      if (entryOffset + 12 > view.byteLength) break;
      const tag = view.getUint16(entryOffset, little);
      const type = view.getUint16(entryOffset + 2, little);
      const valCount = view.getUint32(entryOffset + 4, little);
      const valueOffset = view.getUint32(entryOffset + 8, little);
      out.push({ tag, type, count: valCount, valueOffset, entryOffset });
    }
    return out;
  }

  function readRationals(view, offset, count, little) {
    const arr = [];
    for (let i = 0; i < count; i++) {
      const p = offset + i * 8;
      if (p + 8 > view.byteLength) return null;
      const num = view.getUint32(p, little);
      const den = view.getUint32(p + 4, little);
      arr.push(den ? num / den : 0);
    }
    return arr;
  }

  function readAscii(view, offset, count) {
    let str = '';
    const max = Math.min(count, 32);
    for (let i = 0; i < max; i++) {
      if (offset + i >= view.byteLength) break;
      const code = view.getUint8(offset + i);
      if (code === 0) break;
      str += String.fromCharCode(code);
    }
    return str.trim();
  }

  function isHeicFile(file) {
    if (!file) return false;
    return /heic|heif/i.test(file.type || '') || /\.(heic|heif)$/i.test(file.name || '');
  }

  // 导入即压图：先读 EXIF → 再按长边 1800px、质量 0.82 压缩
  async function processImportedPhoto(file) {
    const heic = isHeicFile(file);
    let exif = null;
    if (!heic) {
      try {
        const buf = await file.arrayBuffer();
        exif = parseJpegExif(buf);
      } catch (_) {
        exif = null;
      }
    }

    try {
      const compressedBlob = await compressImage(file, 1800, 0.82);
      return {
        blob: compressedBlob,
        exif: exif || { lat: null, lng: null, date: null }
      };
    } catch (err) {
      if (heic) {
        const heicErr = new Error('当前浏览器暂不支持直接解析 HEIC 格式，建议转换为 JPG 或在手机相机格式中选择兼容性最佳');
        heicErr.code = 'HEIC_UNSUPPORTED';
        throw heicErr;
      }
      throw err;
    }
  }

  async function compressImage(file, maxEdge, quality) {
    let source = null;
    let width = 0;
    let height = 0;
    let closeBitmap = false;

    if (typeof createImageBitmap === 'function') {
      try {
        source = await createImageBitmap(file, { imageOrientation: 'from-image' });
        width = source.width;
        height = source.height;
        closeBitmap = true;
      } catch (_) {
        source = null;
      }
    }

    if (!source) {
      source = await new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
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
      width = source.naturalWidth || source.width;
      height = source.naturalHeight || source.height;
    }

    let targetW = width;
    let targetH = height;
    const longEdge = Math.max(width, height);
    if (longEdge > maxEdge) {
      const ratio = maxEdge / longEdge;
      targetW = Math.round(width * ratio);
      targetH = Math.round(height * ratio);
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(source, 0, 0, targetW, targetH);

    if (closeBitmap && source.close) source.close();

    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('图片压缩失败'))),
        'image/jpeg',
        quality
      );
    });
  }

  return {
    wgs84ToGcj02,
    relativeOffsetMeters,
    formatWalkTime,
    formatDirection,
    processImportedPhoto
  };
})();

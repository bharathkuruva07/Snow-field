/* ==========================================================================
   Snow Field Pizza Point — Signed Table QR Engine & Spec-Compliant SVG QR
   Pure JS Byte-Mode QR Encoder (ECC M, Versions 1-8) + WebCrypto Signing
   ========================================================================== */
(function (global) {
  'use strict';

  const QR_SECRET_SALT = 'SF-KURNOOL-UCON-2004-V2';

  // GF(256) log / exp tables for Reed-Solomon (primitive poly 0x11d)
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

  function rsGenerator(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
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

  function rsEncode(data, ecLen) {
    const gen = rsGenerator(ecLen);
    const res = new Uint8Array(data.length + ecLen);
    res.set(data);
    for (let i = 0; i < data.length; i++) {
      const coef = res[i];
      if (coef !== 0) {
        for (let j = 1; j < gen.length; j++) {
          res[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return res.slice(data.length);
  }

  // ECC Level M block specs for Versions 1..8: [totalDataBytes, ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data]
  const V_SPECS = {
    1: [16, 10, 1, 16, 0, 0],
    2: [28, 16, 1, 28, 0, 0],
    3: [44, 26, 1, 44, 0, 0],
    4: [64, 18, 2, 32, 0, 0],
    5: [86, 24, 2, 43, 0, 0],
    6: [108, 16, 4, 27, 0, 0],
    7: [124, 18, 4, 31, 0, 0],
    8: [154, 22, 2, 38, 2, 39],
  };

  const ALIGN_POS = {
    1: [],
    2: [6, 18],
    3: [6, 22],
    4: [6, 26],
    5: [6, 30],
    6: [6, 34],
    7: [6, 22, 38],
    8: [6, 24, 42],
  };

  function encodeBitsToCodewords(text) {
    const utf8 = new TextEncoder().encode(text);
    let version = 0;
    for (let v = 1; v <= 8; v++) {
      const maxBytes = V_SPECS[v][0] - 2; // 4-bit mode + 8-bit len = 12 bits + 4-bit term <= 2 bytes overhead
      if (utf8.length <= maxBytes) {
        version = v;
        break;
      }
    }
    if (!version) throw new Error('QR payload too long');

    const [totalData, ecLen, g1B, g1D, g2B, g2D] = V_SPECS[version];
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    };

    // Mode 0100 (Byte), 8-bit char count (versions 1..9)
    pushBits(0b0100, 4);
    pushBits(utf8.length, 8);
    for (const b of utf8) pushBits(b, 8);

    const maxBits = totalData * 8;
    const termLen = Math.min(4, maxBits - bits.length);
    pushBits(0, termLen);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataBytes = [];
    for (let i = 0; i < bits.length; i += 8) {
      let v = 0;
      for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
      dataBytes.push(v);
    }

    const pads = [0xec, 0x11];
    let padIdx = 0;
    while (dataBytes.length < totalData) {
      dataBytes.push(pads[padIdx++ % 2]);
    }

    // Split into blocks and generate RS ECC
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let i = 0; i < g1B; i++) {
      const blk = dataBytes.slice(offset, offset + g1D);
      offset += g1D;
      dataBlocks.push(blk);
      ecBlocks.push(rsEncode(blk, ecLen));
    }
    for (let i = 0; i < g2B; i++) {
      const blk = dataBytes.slice(offset, offset + g2D);
      offset += g2D;
      dataBlocks.push(blk);
      ecBlocks.push(rsEncode(blk, ecLen));
    }

    // Interleave data codewords then ECC codewords
    const codewords = [];
    const maxDataLen = Math.max(g1D, g2D);
    for (let i = 0; i < maxDataLen; i++) {
      for (const blk of dataBlocks) {
        if (i < blk.length) codewords.push(blk[i]);
      }
    }
    for (let i = 0; i < ecLen; i++) {
      for (const blk of ecBlocks) {
        if (i < blk.length) codewords.push(blk[i]);
      }
    }

    return { version, codewords };
  }

  function buildMatrix(text) {
    const { version, codewords } = encodeBitsToCodewords(text);
    const size = version * 4 + 17;
    const mat = Array.from({ length: size }, () => new Int8Array(size).fill(-1)); // -1 unset, 0 light, 1 dark
    const reserved = Array.from({ length: size }, () => new Uint8Array(size));

    function setMod(r, c, dark, isReserved = true) {
      if (r < 0 || c < 0 || r >= size || c >= size) return;
      mat[r][c] = dark ? 1 : 0;
      if (isReserved) reserved[r][c] = 1;
    }

    function placeFinder(r0, c0) {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = r0 + dr;
          const c = c0 + dc;
          if (r < 0 || c < 0 || r >= size || c >= size) continue;
          const inBox = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const onRing = dr === 0 || dr === 6 || dc === 0 || dc === 6;
          const inCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
          setMod(r, c, inBox && (onRing || inCore), true);
        }
      }
    }

    placeFinder(0, 0);
    placeFinder(0, size - 7);
    placeFinder(size - 7, 0);

    // Alignment patterns
    const pos = ALIGN_POS[version];
    for (const r0 of pos) {
      for (const c0 of pos) {
        if (reserved[r0][c0]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
            setMod(r0 + dr, c0 + dc, dark, true);
          }
        }
      }
    }

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      if (!reserved[6][i]) setMod(6, i, i % 2 === 0, true);
      if (!reserved[i][6]) setMod(i, 6, i % 2 === 0, true);
    }

    // Dark module
    setMod(4 * version + 9, 8, true, true);

    // Reserve format info cells
    for (let i = 0; i < 9; i++) {
      if (i !== 6) {
        reserved[8][i] = 1;
        reserved[i][8] = 1;
      }
    }
    for (let i = 0; i < 8; i++) {
      reserved[8][size - 1 - i] = 1;
      if (i < 7) reserved[size - 1 - i][8] = 1;
    }

    // Reserve version info for v >= 7
    if (version >= 7) {
      for (let i = 0; i < 6; i++) {
        for (let j = 0; j < 3; j++) {
          reserved[i][size - 11 + j] = 1;
          reserved[size - 11 + j][i] = 1;
        }
      }
    }

    // Place data bits in zig-zag
    const bitStream = [];
    for (const b of codewords) {
      for (let i = 7; i >= 0; i--) bitStream.push((b >> i) & 1);
    }

    let bitIdx = 0;
    let dir = -1; // up
    for (let col = size - 1; col >= 1; col -= 2) {
      if (col === 6) col--;
      for (let step = 0; step < size; step++) {
        const r = dir === -1 ? size - 1 - step : step;
        for (let k = 0; k < 2; k++) {
          const c = col - k;
          if (!reserved[r][c]) {
            const bit = bitIdx < bitStream.length ? bitStream[bitIdx++] : 0;
            mat[r][c] = bit;
          }
        }
      }
      dir = -dir;
    }

    // Format info BCH (ECC Level M = 00)
    function formatBits(maskId) {
      const data = (0b00 << 3) | maskId;
      let rem = data << 10;
      const poly = 0b10100110111;
      for (let i = 14; i >= 10; i--) {
        if ((rem >> i) & 1) rem ^= poly << (i - 10);
      }
      return ((data << 10) | rem) ^ 0b101010000010010;
    }

    function versionBits(v) {
      let rem = v << 12;
      const poly = 0b1111100100101;
      for (let i = 17; i >= 12; i--) {
        if ((rem >> i) & 1) rem ^= poly << (i - 12);
      }
      return (v << 12) | rem;
    }

    function applyMaskAndScore(maskId) {
      const m = mat.map((row) => Int8Array.from(row));
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (reserved[r][c]) continue;
          let invert = false;
          if (maskId === 0) invert = (r + c) % 2 === 0;
          else if (maskId === 1) invert = r % 2 === 0;
          else if (maskId === 2) invert = c % 3 === 0;
          else if (maskId === 3) invert = (r + c) % 3 === 0;
          else if (maskId === 4) invert = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
          else if (maskId === 5) invert = ((r * c) % 2) + ((r * c) % 3) === 0;
          else if (maskId === 6) invert = (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
          else invert = (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
          if (invert) m[r][c] ^= 1;
        }
      }

      const fmt = formatBits(maskId);
      for (let i = 0; i < 6; i++) m[8][i] = (fmt >> (14 - i)) & 1;
      m[8][7] = (fmt >> 8) & 1;
      m[8][8] = (fmt >> 7) & 1;
      m[7][8] = (fmt >> 6) & 1;
      for (let i = 9; i < 15; i++) m[14 - i][8] = (fmt >> (14 - i)) & 1;

      for (let i = 0; i < 8; i++) m[8][size - 1 - i] = (fmt >> i) & 1;
      for (let i = 0; i < 7; i++) m[size - 1 - i][8] = (fmt >> (14 - i)) & 1;

      if (version >= 7) {
        const vb = versionBits(version);
        for (let i = 0; i < 18; i++) {
          const bit = (vb >> i) & 1;
          m[Math.floor(i / 3)][size - 11 + (i % 3)] = bit;
          m[size - 11 + (i % 3)][Math.floor(i / 3)] = bit;
        }
      }

      // Penalty score (N1 + N2)
      let penalty = 0;
      let darkCount = 0;
      for (let r = 0; r < size; r++) {
        let runR = 1;
        let runC = 1;
        for (let c = 0; c < size; c++) {
          if (m[r][c]) darkCount++;
          if (c > 0) {
            if (m[r][c] === m[r][c - 1]) runR++;
            else {
              if (runR >= 5) penalty += 3 + (runR - 5);
              runR = 1;
            }
            if (m[c][r] === m[c - 1][r]) runC++;
            else {
              if (runC >= 5) penalty += 3 + (runC - 5);
              runC = 1;
            }
          }
          if (r < size - 1 && c < size - 1) {
            const v = m[r][c];
            if (v === m[r + 1][c] && v === m[r][c + 1] && v === m[r + 1][c + 1]) penalty += 3;
          }
        }
        if (runR >= 5) penalty += 3 + (runR - 5);
        if (runC >= 5) penalty += 3 + (runC - 5);
      }
      const pct = Math.abs((darkCount * 100) / (size * size) - 50);
      penalty += Math.floor(pct / 5) * 10;

      return { matrix: m, penalty };
    }

    let best = null;
    for (let id = 0; id < 8; id++) {
      const candidate = applyMaskAndScore(id);
      if (!best || candidate.penalty < best.penalty) best = candidate;
    }
    return { size, matrix: best.matrix };
  }

  function renderQrSvg(text, opts = {}) {
    const { size, matrix } = buildMatrix(text);
    const margin = opts.margin ?? 3;
    const total = size + margin * 2;
    const fg = opts.fg || '#1D1916';
    const bg = opts.bg || '#FFFFFF';
    const cls = opts.className ? ` class="${opts.className}"` : '';
    let paths = '';
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (matrix[r][c]) {
          paths += `M${c + margin},${r + margin}h1v1h-1z`;
        }
      }
    }
    return `<svg${cls} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="${(opts.label || 'Table QR Code').replace(/"/g, '&quot;')}"><rect width="${total}" height="${total}" fill="${bg}"/><path d="${paths}" fill="${fg}"/></svg>`;
  }

  // Deterministic Cryptographic Table Signing (WebCrypto SHA-256 + FNV fallback)
  function isValidTableNum(tableNum) {
    const n = Number(tableNum);
    return Number.isInteger(n) && n >= 1 && n <= 50;
  }

  async function signTableNumber(tableNum) {
    if (!isValidTableNum(tableNum)) throw new Error('Invalid table number (must be 1–50)');
    const payload = `${QR_SECRET_SALT}:T${Number(tableNum)}`;
    if (global.crypto?.subtle && global.TextEncoder) {
      const buf = await global.crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
      const bytes = Array.from(new Uint8Array(buf));
      return bytes.slice(0, 6).map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    }
    let h = 2166136261;
    for (let i = 0; i < payload.length; i++) {
      h ^= payload.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return ('00000000' + (h >>> 0).toString(16)).slice(-8).toUpperCase();
  }

  async function verifyTableSignature(tableNum, sig) {
    if (tableNum === null || tableNum === undefined || String(tableNum).trim() === '' || !sig || typeof sig !== 'string') {
      return { valid: false, reason: 'missing' };
    }
    if (!isValidTableNum(tableNum)) return { valid: false, reason: 'invalid-table' };
    const expected = await signTableNumber(tableNum);
    const cleanSig = String(sig).trim().toUpperCase();
    return {
      valid: cleanSig === expected,
      reason: cleanSig === expected ? 'ok' : 'mismatch',
      expected,
      received: cleanSig,
    };
  }

  async function buildSignedTableUrl(tableNum, baseOriginPath) {
    const num = Number(tableNum);
    if (!isValidTableNum(num)) throw new Error('Invalid table number');
    const sig = await signTableNumber(num);
    const base = baseOriginPath || `${global.location.origin}${global.location.pathname.replace(/[^/]*$/, 'table.html')}`;
    return {
      table: num,
      sig,
      url: `${base}?table=${num}&sig=${sig}`,
    };
  }

  global.SnowFieldQR = {
    renderQrSvg,
    signTableNumber,
    verifyTableSignature,
    buildSignedTableUrl,
  };
})(typeof window !== 'undefined' ? window : globalThis);

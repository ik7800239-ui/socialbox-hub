/**
 * qr-engine.js — Pure Client-Side Offline QR Code Generator (ISO/IEC 18004 Byte Mode, Versions 1-15)
 * Zero external requests. Tested against OpenCV QRCodeDetector.
 */
(function (globalScope) {
  "use strict";

  const ALIGN_POS = {
    1: [],
    2: [6, 18],
    3: [6, 22],
    4: [6, 26],
    5: [6, 30],
    6: [6, 34],
    7: [6, 22, 38],
    8: [6, 24, 42],
    9: [6, 26, 46],
    10: [6, 28, 50],
    11: [6, 30, 54],
    12: [6, 32, 58],
    13: [6, 34, 62],
    14: [6, 26, 46, 66],
    15: [6, 26, 48, 70],
  };

  // [totalCodewords, ecPerBlock, [[numBlocks, dataCwPerBlock], ...]] for EC Level M (versions 1..15)
  const EC_TABLE_M = {
    1:  [26,  10, [[1, 16]]],
    2:  [44,  16, [[1, 28]]],
    3:  [70,  26, [[1, 44]]],
    4:  [100, 18, [[2, 32]]],
    5:  [134, 24, [[2, 43]]],
    6:  [172, 16, [[4, 27]]],
    7:  [196, 18, [[4, 31]]],
    8:  [242, 22, [[2, 38], [2, 39]]],
    9:  [292, 22, [[3, 36], [2, 37]]],
    10: [346, 26, [[4, 43], [1, 44]]],
    11: [404, 30, [[1, 50], [4, 51]]],
    12: [466, 22, [[6, 36], [2, 37]]],
    13: [532, 22, [[8, 37], [1, 38]]],
    14: [581, 24, [[4, 40], [5, 41]]],
    15: [655, 24, [[5, 41], [5, 42]]],
  };

  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  (() => {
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
    return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function rsGeneratorPoly(deg) {
    let poly = [1];
    for (let i = 0; i < deg; i++) {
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

  function rsComputeRemainder(data, ecLen) {
    const gen = rsGeneratorPoly(ecLen);
    const res = new Uint8Array(data.length + ecLen);
    res.set(data, 0);
    for (let i = 0; i < data.length; i++) {
      const coeff = res[i];
      if (coeff !== 0) {
        for (let j = 1; j < gen.length; j++) {
          res[i + j] ^= gfMul(gen[j], coeff);
        }
      }
    }
    return res.slice(data.length);
  }

  function encodeUtf8(str) {
    if (typeof TextEncoder !== "undefined") {
      return Array.from(new TextEncoder().encode(str));
    }
    const s = unescape(encodeURIComponent(str));
    const arr = [];
    for (let i = 0; i < s.length; i++) arr.push(s.charCodeAt(i));
    return arr;
  }

  function pickVersionAndBuildCodewords(bytes) {
    for (let ver = 1; ver <= 15; ver++) {
      const spec = EC_TABLE_M[ver];
      const cap = spec[2].reduce((sum, g) => sum + g[0] * g[1], 0);
      const ccBits = ver < 10 ? 8 : 16;
      const totalBitsNeeded = 4 + ccBits + bytes.length * 8;
      if (totalBitsNeeded <= cap * 8) {
        const bits = [];
        const pushBits = (val, n) => {
          for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1);
        };
        pushBits(0b0100, 4); // Byte mode
        pushBits(bytes.length, ccBits);
        for (const b of bytes) pushBits(b, 8);
        const maxBits = cap * 8;
        for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
        while (bits.length % 8 !== 0) bits.push(0);
        const pads = [0xec, 0x11];
        let pIdx = 0;
        while (bits.length < maxBits) {
          pushBits(pads[pIdx++ & 1], 8);
        }
        const dataCw = new Uint8Array(cap);
        for (let i = 0; i < cap; i++) {
          let v = 0;
          for (let b = 0; b < 8; b++) v = (v << 1) | bits[i * 8 + b];
          dataCw[i] = v;
        }
        return { version: ver, dataCw, spec };
      }
    }
    throw new Error("QR payload too long (max ~410 UTF-8 bytes at Level M v15).");
  }

  function buildFinalBitstream(version, dataCw, spec) {
    const ecLen = spec[1];
    const groups = spec[2];
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (const [count, dcLen] of groups) {
      for (let i = 0; i < count; i++) {
        const block = dataCw.slice(offset, offset + dcLen);
        offset += dcLen;
        dataBlocks.push(block);
        ecBlocks.push(rsComputeRemainder(block, ecLen));
      }
    }
    const out = [];
    const maxDc = Math.max(...dataBlocks.map((b) => b.length));
    for (let i = 0; i < maxDc; i++) {
      for (const b of dataBlocks) if (i < b.length) out.push(b[i]);
    }
    for (let i = 0; i < ecLen; i++) {
      for (const b of ecBlocks) out.push(b[i]);
    }
    const bits = [];
    for (const cw of out) {
      for (let b = 7; b >= 0; b--) bits.push((cw >>> b) & 1);
    }
    const remBits = version >= 2 && version <= 6 ? 7 : 0;
    for (let i = 0; i < remBits; i++) bits.push(0);
    return bits;
  }

  function makeBlankGrid(size) {
    const mod = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
    const fixed = Array.from({ length: size }, () => new Uint8Array(size));
    return { size, mod, fixed };
  }

  function setFixed(grid, r, c, val) {
    grid.mod[r][c] = val ? 1 : 0;
    grid.fixed[r][c] = 1;
  }

  function placeFinder(grid, r0, c0) {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || r >= grid.size || c < 0 || c >= grid.size) continue;
        const inBorder = dr === -1 || dr === 7 || dc === -1 || dc === 7;
        const onOuter = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFixed(grid, r, c, !inBorder && (onOuter || inCenter));
      }
    }
  }

  function placeAlignment(grid, cr, cc) {
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const val = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
        setFixed(grid, cr + dr, cc + dc, val);
      }
    }
  }

  function reserveFormatAndVersion(grid, version) {
    const n = grid.size;
    for (let i = 0; i <= 8; i++) {
      if (i !== 6) {
        setFixed(grid, 8, i, 0);
        setFixed(grid, i, 8, 0);
      }
      if (i < 8) {
        setFixed(grid, 8, n - 1 - i, 0);
        if (i < 7) setFixed(grid, n - 1 - i, 8, 0);
      }
    }
    setFixed(grid, n - 8, 8, 1); // Dark module
    if (version >= 7) {
      let rem = version;
      for (let i = 0; i < 6; i++) {
        // Compute BCH(18,6) version info dynamically below; here just reserve
      }
      for (let i = 0; i < 6; i++) {
        for (let j = 0; j < 3; j++) {
          setFixed(grid, i, n - 11 + j, 0);
          setFixed(grid, n - 11 + j, i, 0);
        }
      }
      void rem;
    }
  }

  function encodeBchFormat(data5) {
    let d = data5 << 10;
    const g = 0x537;
    for (let i = 4; i >= 0; i--) {
      if (d & (1 << (i + 10))) d ^= g << i;
    }
    return ((data5 << 10) | d) ^ 0x5412;
  }

  function encodeBchVersion(ver) {
    let d = ver << 12;
    const g = 0x1f25;
    for (let i = 5; i >= 0; i--) {
      if (d & (1 << (i + 12))) d ^= g << i;
    }
    return (ver << 12) | d;
  }

  function writeFormatAndVersion(grid, version, maskIdx) {
    const n = grid.size;
    const fmt = encodeBchFormat((0b00 << 3) | maskIdx); // Level M = 00
    for (let i = 0; i < 15; i++) {
      const bit = (fmt >>> i) & 1; // i=0 is LSB, i=14 is MSB
      // Vertical strip: i=0..5 -> (0..5, 8), i=6 -> (7, 8), i=7 -> (8, 8), i=8..14 -> (n-7..n-1, 8)
      if (i < 6) grid.mod[i][8] = bit;
      else if (i < 8) grid.mod[i + 1][8] = bit;
      else grid.mod[n - 15 + i][8] = bit;

      // Horizontal strip: i=0..7 -> (8, n-1..n-8), i=8 -> (8, 7), i=9..14 -> (8, 5..0)
      if (i < 8) grid.mod[8][n - 1 - i] = bit;
      else if (i < 9) grid.mod[8][15 - i] = bit;
      else grid.mod[8][14 - i] = bit;
    }
    if (version >= 7) {
      const vb = encodeBchVersion(version);
      for (let i = 0; i < 18; i++) {
        const bit = (vb >>> i) & 1;
        const r = Math.floor(i / 3);
        const c = n - 11 + (i % 3);
        grid.mod[r][c] = bit;
        grid.mod[c][r] = bit;
      }
    }
  }

  function penaltyScore(mod) {
    const n = mod.length;
    let score = 0;
    // Rule 1: 5+ consecutive same color in row/col
    for (let r = 0; r < n; r++) {
      let runR = 1, runC = 1;
      for (let c = 1; c < n; c++) {
        if (mod[r][c] === mod[r][c - 1]) runR++;
        else { if (runR >= 5) score += 3 + (runR - 5); runR = 1; }
        if (mod[c][r] === mod[c - 1][r]) runC++;
        else { if (runC >= 5) score += 3 + (runC - 5); runC = 1; }
      }
      if (runR >= 5) score += 3 + (runR - 5);
      if (runC >= 5) score += 3 + (runC - 5);
    }
    // Rule 2: 2x2 same color blocks
    for (let r = 0; r < n - 1; r++) {
      for (let c = 0; c < n - 1; c++) {
        const v = mod[r][c];
        if (v === mod[r][c + 1] && v === mod[r + 1][c] && v === mod[r + 1][c + 1]) score += 3;
      }
    }
    // Rule 4: dark ratio
    let dark = 0;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) dark += mod[r][c];
    const pct = (dark * 100) / (n * n);
    score += Math.floor(Math.abs(pct - 50) / 5) * 10;
    return score;
  }

  const MASKS = [
    (r, c) => (r + c) % 2 === 0,
    (r) => r % 2 === 0,
    (_r, c) => c % 3 === 0,
    (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
    (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
  ];

  function createMatrix(text) {
    const bytes = encodeUtf8(String(text || ""));
    const { version, dataCw, spec } = pickVersionAndBuildCodewords(bytes);
    const bits = buildFinalBitstream(version, dataCw, spec);
    const size = version * 4 + 17;

    const base = makeBlankGrid(size);
    placeFinder(base, 0, 0);
    placeFinder(base, 0, size - 7);
    placeFinder(base, size - 7, 0);

    const alignCoords = ALIGN_POS[version] || [];
    for (const r of alignCoords) {
      for (const c of alignCoords) {
        if ((r < 9 && c < 9) || (r < 9 && c >= size - 8) || (r >= size - 8 && c < 9)) continue;
        placeAlignment(base, r, c);
      }
    }

    for (let i = 8; i < size - 8; i++) {
      if (!base.fixed[6][i]) setFixed(base, 6, i, i % 2 === 0);
      if (!base.fixed[i][6]) setFixed(base, i, 6, i % 2 === 0);
    }
    reserveFormatAndVersion(base, version);

    // Place data bits in zig-zag columns
    let bIdx = 0;
    let dir = -1;
    for (let right = size - 1; right > 0; right -= 2) {
      if (right === 6) right--;
      for (let step = 0; step < size; step++) {
        const r = dir === -1 ? size - 1 - step : step;
        for (const c of [right, right - 1]) {
          if (!base.fixed[r][c]) {
            base.mod[r][c] = bIdx < bits.length ? bits[bIdx++] : 0;
          }
        }
      }
      dir = -dir;
    }

    let bestScore = Infinity;
    let bestGrid = null;
    for (let m = 0; m < 8; m++) {
      const candidate = {
        size,
        mod: base.mod.map((row, r) => row.map((v, c) => (base.fixed[r][c] ? v : v ^ (MASKS[m](r, c) ? 1 : 0)))),
      };
      writeFormatAndVersion(candidate, version, m);
      const sc = penaltyScore(candidate.mod);
      if (sc < bestScore) {
        bestScore = sc;
        bestGrid = candidate.mod;
      }
    }
    return { version, size, modules: bestGrid };
  }

  globalScope.SocialQR = { createMatrix };
})(typeof window !== "undefined" ? window : globalThis);

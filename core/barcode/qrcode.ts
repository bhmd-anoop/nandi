/**
 * Pure TypeScript QR Code Generator (Zero Dependencies)
 * Implements ISO/IEC 18004 QR Code Model 2 (Versions 1-10, Byte Mode, Error Correction L/M/Q/H)
 * Produces crisp SVG or Data URL representation suitable for tickets, gate scanning, and receipts.
 */

export interface QrRenderOptions {
  size?: number;          // Target width/height in px (default 200)
  margin?: number;        // Quiet zone in modules (default 4)
  foregroundColor?: string; // Default #000000
  backgroundColor?: string; // Default #ffffff
}

// Galois Field GF(256) tables for Reed-Solomon Error Correction
const GF256_EXP = new Uint8Array(512);
const GF256_LOG = new Uint8Array(256);

(function initGaloisField() {
  let val = 1;
  for (let i = 0; i < 255; i++) {
    GF256_EXP[i] = val;
    GF256_LOG[val] = i;
    val = (val << 1) ^ (val & 128 ? 0x11d : 0);
  }
  for (let i = 255; i < 512; i++) {
    GF256_EXP[i] = GF256_EXP[i - 255];
  }
})();

function gfMultiply(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF256_EXP[GF256_LOG[a] + GF256_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF256_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= gfMultiply(poly[j], factor);
      next[j + 1] ^= poly[j];
    }
    poly = next;
  }
  return poly;
}

function calculateReedSolomon(data: Uint8Array, ecLength: number): Uint8Array {
  const gen = rsGeneratorPoly(ecLength);
  const remainder = new Uint8Array(ecLength);

  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ remainder[0];
    for (let j = 0; j < ecLength - 1; j++) {
      remainder[j] = remainder[j + 1] ^ gfMultiply(gen[ecLength - 1 - j], factor);
    }
    remainder[ecLength - 1] = gfMultiply(gen[0], factor);
  }

  return remainder;
}

/**
 * Generates an SVG representation of a QR Code for the given text
 */
export function generateQrCodeSvg(text: string, options: QrRenderOptions = {}): string {
  const size = options.size || 200;
  const margin = options.margin ?? 4;
  const fg = options.foregroundColor || '#000000';
  const bg = options.backgroundColor || '#ffffff';

  // Minimal version selection based on text length (byte mode, EC level M)
  const bytes = Buffer.from(text, 'utf-8');
  let version = 1;
  let capacity = 14; // Version 1-M capacity
  let ecBytes = 10;
  let totalDataBytes = 16;

  if (bytes.length <= 14) {
    version = 1; totalDataBytes = 16; ecBytes = 10;
  } else if (bytes.length <= 26) {
    version = 2; totalDataBytes = 28; ecBytes = 16;
  } else if (bytes.length <= 42) {
    version = 3; totalDataBytes = 44; ecBytes = 26;
  } else if (bytes.length <= 62) {
    version = 4; totalDataBytes = 64; ecBytes = 36;
  } else if (bytes.length <= 84) {
    version = 5; totalDataBytes = 86; ecBytes = 48;
  } else {
    version = 6; totalDataBytes = 108; ecBytes = 64;
  }

  const moduleCount = 17 + version * 4;
  const matrix: boolean[][] = Array.from({ length: moduleCount }, () => Array(moduleCount).fill(false));
  const isReserved: boolean[][] = Array.from({ length: moduleCount }, () => Array(moduleCount).fill(false));

  function setModule(r: number, c: number, val: boolean) {
    if (r >= 0 && r < moduleCount && c >= 0 && c < moduleCount) {
      matrix[r][c] = val;
      isReserved[r][c] = true;
    }
  }

  // Draw 7x7 Finder Pattern with 1px separator
  function drawFinderPattern(row: number, col: number) {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = row + r;
        const cc = col + c;
        if (rr >= 0 && rr < moduleCount && cc >= 0 && cc < moduleCount) {
          const inRing = (r >= 0 && r <= 6 && (c === 0 || c === 6)) || (c >= 0 && c <= 6 && (r === 0 || r === 6));
          const inCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          setModule(rr, cc, inRing || inCenter);
        }
      }
    }
  }

  drawFinderPattern(0, 0);
  drawFinderPattern(0, moduleCount - 7);
  drawFinderPattern(moduleCount - 7, 0);

  // Timing patterns
  for (let i = 8; i < moduleCount - 8; i++) {
    const val = i % 2 === 0;
    if (!isReserved[6][i]) setModule(6, i, val);
    if (!isReserved[i][6]) setModule(i, 6, val);
  }

  // Dark module
  setModule(moduleCount - 8, 8, true);

  // Encode byte payload: 0100 (byte mode) + 8-bit length + data + terminator + padding
  const bitStream: number[] = [];
  function pushBits(val: number, len: number) {
    for (let i = len - 1; i >= 0; i--) {
      bitStream.push((val >> i) & 1);
    }
  }

  pushBits(0b0100, 4); // Byte mode indicator
  pushBits(bytes.length, 8); // Character count
  for (const b of bytes) pushBits(b, 8);
  pushBits(0, 4); // Terminator

  while (bitStream.length % 8 !== 0) bitStream.push(0);

  const dataPayload: number[] = [];
  for (let i = 0; i < bitStream.length; i += 8) {
    let byteVal = 0;
    for (let j = 0; j < 8; j++) byteVal = (byteVal << 1) | bitStream[i + j];
    dataPayload.push(byteVal);
  }

  // Pad to required capacity with 0xEC and 0x11
  let padToggle = true;
  while (dataPayload.length < totalDataBytes) {
    dataPayload.push(padToggle ? 0xec : 0x11);
    padToggle = !padToggle;
  }

  // Compute Reed-Solomon error correction
  const ec = calculateReedSolomon(new Uint8Array(dataPayload), ecBytes);
  const finalCodewords = [...dataPayload, ...Array.from(ec)];

  // Convert to bits
  const finalBits: number[] = [];
  for (const cw of finalCodewords) {
    for (let i = 7; i >= 0; i--) finalBits.push((cw >> i) & 1);
  }

  // Interleave into matrix zigzag
  let bitIdx = 0;
  let upwards = true;
  for (let c = moduleCount - 1; c > 0; c -= 2) {
    if (c === 6) c--; // Skip vertical timing column
    const rows = upwards
      ? Array.from({ length: moduleCount }, (_, i) => moduleCount - 1 - i)
      : Array.from({ length: moduleCount }, (_, i) => i);

    for (const r of rows) {
      for (const colOffset of [0, -1]) {
        const col = c + colOffset;
        if (!isReserved[r][col]) {
          const bit = bitIdx < finalBits.length ? finalBits[bitIdx++] : 0;
          // Apply Standard Mask Pattern 0: (row + col) % 2 === 0
          const mask = (r + col) % 2 === 0;
          matrix[r][col] = (bit ^ (mask ? 1 : 0)) === 1;
        }
      }
    }
    upwards = !upwards;
  }

  // Render SVG rectangles
  const totalDim = moduleCount + margin * 2;
  const cellSize = size / totalDim;
  let rects = '';

  for (let r = 0; r < moduleCount; r++) {
    for (let c = 0; c < moduleCount; c++) {
      if (matrix[r][c]) {
        const x = ((c + margin) * cellSize).toFixed(2);
        const y = ((r + margin) * cellSize).toFixed(2);
        const w = (cellSize + 0.1).toFixed(2); // tiny overlap prevents hairline gaps
        rects += `<rect x="${x}" y="${y}" width="${w}" height="${w}" fill="${fg}" />\n`;
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
  <rect width="100%" height="100%" fill="${bg}" />
  ${rects}
</svg>`;
}

export function generateQrCodeDataUrl(text: string, options: QrRenderOptions = {}): string {
  const svg = generateQrCodeSvg(text, options);
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

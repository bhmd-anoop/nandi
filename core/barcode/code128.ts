/**
 * Pure TypeScript Code 128-B Barcode Generator (Zero Dependencies)
 * Generates standards-compliant SVG or Data URLs for retail POS, ticketing, and labels.
 */

// Code 128 patterns for B character set (indexes 0 to 106)
// Each number represents widths of bars and spaces (e.g., "212222")
const CODE128_PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112' // 106 is STOP pattern
];

const START_CODE_B = 104;
const STOP_CODE = 106;

export interface BarcodeRenderOptions {
  height?: number;       // Barcode height in px (default 60)
  moduleWidth?: number;  // Single bar module width in px (default 2)
  includeText?: boolean; // Render human-readable text below barcode (default true)
  quietZone?: number;    // Margin in px (default 10)
}

export function generateCode128Svg(text: string, options: BarcodeRenderOptions = {}): string {
  const height = options.height || 60;
  const moduleWidth = options.moduleWidth || 2;
  const includeText = options.includeText ?? true;
  const quietZone = options.quietZone ?? 10;

  // Calculate Code 128B checksum
  const codeValues: number[] = [START_CODE_B];
  let checksum = START_CODE_B;

  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i) - 32;
    if (code < 0 || code > 95) {
      throw new Error(`Character "${text[i]}" is outside Code 128B range (ASCII 32-127).`);
    }
    codeValues.push(code);
    checksum += code * (i + 1);
  }

  codeValues.push(checksum % 103);
  codeValues.push(STOP_CODE);

  // Build pattern sequence
  let barPattern = '';
  for (const val of codeValues) {
    barPattern += CODE128_PATTERNS[val];
  }

  // Convert pattern to SVG rectangles
  let currentX = quietZone;
  let svgBars = '';
  let isBar = true;

  for (const char of barPattern) {
    const width = parseInt(char, 10) * moduleWidth;
    if (isBar) {
      svgBars += `<rect x="${currentX}" y="${quietZone}" width="${width}" height="${height}" fill="#000000" />\n`;
    }
    currentX += width;
    isBar = !isBar;
  }

  const totalWidth = currentX + quietZone;
  const totalHeight = height + quietZone * 2 + (includeText ? 18 : 0);

  let textSvg = '';
  if (includeText) {
    textSvg = `<text x="${totalWidth / 2}" y="${height + quietZone + 15}" font-family="monospace, monospace" font-size="12" font-weight="600" text-anchor="middle" fill="#000000">${text}</text>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} ${totalHeight}" width="${totalWidth}" height="${totalHeight}">
  <rect width="100%" height="100%" fill="#ffffff" />
  ${svgBars}
  ${textSvg}
</svg>`;
}

export function generateCode128DataUrl(text: string, options: BarcodeRenderOptions = {}): string {
  const svg = generateCode128Svg(text, options);
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

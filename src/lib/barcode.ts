/**
 * Encoder barcode Code-128B standar ISO/IEC 15417 dalam TypeScript & SVG murni.
 * Tidak bergantung pada pustaka eksternal sehingga aman berjalan di klien maupun server
 * dan menghasilkan batang tajam yang siap dipindai oleh USB Barcode Scanner maupun dicetak A4.
 */

export const CODE128_PATTERNS: readonly string[] = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312",
  "132212", "221213", "221312", "231212", "112232", "122132", "122231", "113222",
  "123122", "123221", "223211", "221132", "221231", "213212", "223112", "312131",
  "311222", "321122", "321221", "312212", "322112", "322211", "212123", "212321",
  "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121",
  "313121", "211331", "231131", "213113", "213311", "213131", "311123", "311321",
  "331121", "312113", "312311", "332111", "314111", "221411", "431111", "111224",
  "111422", "121124", "121421", "141122", "141221", "112214", "112412", "122114",
  "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112",
  "421211", "212141", "214121", "412121", "111143", "111341", "131141", "114113",
  "114311", "411113", "411311", "113141", "114131", "311141", "411131", "211412",
  "211214", "211232", "2331112",
];

const START_B_CODE = 104;
const STOP_CODE = 106;
const QUIET_ZONE_MODULES = 10;

export interface Code128EncodeResult {
  value: string;
  bars: number[];
  checksum: number;
  totalModules: number;
}

export interface Code128SvgOptions {
  height?: number;
  moduleWidth?: number;
  showText?: boolean;
  fontSize?: number;
  background?: string;
  foreground?: string;
}

/**
 * Validasi apakah string dapat dikodekan memakai set karakter Code-128B (ASCII 32..126).
 */
export function isValidCode128B(value: string): boolean {
  const trimmed = String(value || "").trim();
  if (trimmed.length === 0 || trimmed.length > 48) return false;
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code < 32 || code > 126) return false;
  }
  return true;
}

/**
 * Mengodekan string ke pola modul Code-128B beserta checksum modulo-103 dan quiet zone.
 */
export function encodeCode128B(rawValue: string): Code128EncodeResult {
  const value = String(rawValue || "").trim();
  if (!isValidCode128B(value)) {
    throw new Error(
      "Kode barcode harus berisi 1 sampai 48 karakter ASCII cetak standar"
    );
  }

  const codes: number[] = [START_B_CODE];
  let weightedSum = START_B_CODE;

  for (let i = 0; i < value.length; i++) {
    const symbolCode = value.charCodeAt(i) - 32;
    codes.push(symbolCode);
    weightedSum += symbolCode * (i + 1);
  }

  const checksum = weightedSum % 103;
  codes.push(checksum);
  codes.push(STOP_CODE);

  const bars: number[] = [];
  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code];
    for (let j = 0; j < pattern.length; j++) {
      bars.push(Number(pattern[j]));
    }
  }

  const symbolModules = bars.reduce((sum, w) => sum + w, 0);
  return {
    value,
    bars,
    checksum,
    totalModules: symbolModules + QUIET_ZONE_MODULES * 2,
  };
}

function escapeXmlText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Merender gambar SVG tajam Code-128B untuk preview layar maupun cetak label A4.
 */
export function generateCode128Svg(
  rawValue: string,
  options: Code128SvgOptions = {}
): string {
  const {
    height = 56,
    moduleWidth = 1.8,
    showText = true,
    fontSize = 11,
    background = "#FFFFFF",
    foreground = "#0F172A",
  } = options;

  const encoded = encodeCode128B(rawValue);
  const svgWidth = Math.round(encoded.totalModules * moduleWidth * 100) / 100;
  const textAreaHeight = showText ? fontSize + 10 : 0;
  const svgHeight = height + textAreaHeight;

  let cursorModules = QUIET_ZONE_MODULES;
  const rects: string[] = [];

  for (let i = 0; i < encoded.bars.length; i++) {
    const widthModules = encoded.bars[i];
    const isBar = i % 2 === 0;
    if (isBar) {
      const x = Math.round(cursorModules * moduleWidth * 100) / 100;
      const w = Math.round(widthModules * moduleWidth * 100) / 100;
      rects.push(
        `<rect x="${x}" y="0" width="${w}" height="${height}" fill="${foreground}" />`
      );
    }
    cursorModules += widthModules;
  }

  const textNode = showText
    ? `<text x="${svgWidth / 2}" y="${height + fontSize + 4}" text-anchor="middle" font-family="'JetBrains Mono Variable', ui-monospace, SFMono-Regular, Menlo, monospace" font-size="${fontSize}" font-weight="600" letter-spacing="0.06em" fill="${foreground}">${escapeXmlText(encoded.value)}</text>`
    : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgWidth} ${svgHeight}" width="100%" height="${svgHeight}" role="img" aria-label="Barcode ${escapeXmlText(encoded.value)}" shape-rendering="crispEdges"><rect x="0" y="0" width="${svgWidth}" height="${svgHeight}" fill="${background}" />${rects.join("")}${textNode}</svg>`;
}

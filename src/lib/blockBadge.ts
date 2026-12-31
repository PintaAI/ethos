/**
 * The Ethos logo on a block's colour, as a PNG. iOS always shows the app icon
 * on a notification, so the colour travels as its thumbnail.
 *
 * The image is indexed: palette entry 0 is the background and 15 the full logo
 * colour. Painting it for a block only replaces that palette.
 */
const PALETTE_SIZE = 16;
const PALETTE_START = 41;
const PALETTE_END = PALETTE_START + PALETTE_SIZE * 3;
const LOGO_PNG = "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";

export function blockBadgePng(color: string): Uint8Array | null {
  const value = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
  if (!value) return null;
  const background = [0, 2, 4].map((start) => Number.parseInt(value.slice(start, start + 2), 16));
  const [red, green, blue] = background;
  // High enough that every colour the app offers gets the white logo.
  const logo = (red * 299 + green * 587 + blue * 114) / 1000 > 190 ? [17, 24, 39] : [255, 255, 255];
  const png = Uint8Array.from(atob(LOGO_PNG), (character) => character.charCodeAt(0));
  for (let index = 0; index < PALETTE_SIZE; index += 1) {
    const weight = index / (PALETTE_SIZE - 1);
    for (let channel = 0; channel < 3; channel += 1) {
      png[PALETTE_START + index * 3 + channel] = Math.round(background[channel] * (1 - weight) + logo[channel] * weight);
    }
  }
  // The checksum covers the chunk's type and its data.
  new DataView(png.buffer).setUint32(PALETTE_END, crc32(png.subarray(PALETTE_START - 4, PALETTE_END)));
  return png;
}

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

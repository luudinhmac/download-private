export const IMAGE_PIXELS = 32_000_000;
/** Read encoded raster dimensions before expensive decoding. */
export function imageDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 24 && bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) return { width: view.getUint32(16), height: view.getUint32(20) };
  if (bytes.length >= 10 && String.fromCharCode(...bytes.subarray(0, 3)) === 'GIF') return { width: view.getUint16(6, true), height: view.getUint16(8, true) };
  if (bytes.length >= 30 && String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP') {
    const type = String.fromCharCode(...bytes.subarray(12, 16));
    if (type === 'VP8X') return { width: 1 + view.getUint32(24, true) % 16777216, height: 1 + (view.getUint32(26, true) >>> 8) };
    if (type === 'VP8 ') return { width: view.getUint16(26, true) & 16383, height: view.getUint16(28, true) & 16383 };
    if (type === 'VP8L' && bytes[20] === 47) { const bits = view.getUint32(21, true); return { width: (bits & 16383) + 1, height: (bits >>> 14 & 16383) + 1 }; }
  }
  if (bytes[0] === 255 && bytes[1] === 216) {
    for (let offset = 2; offset + 4 < bytes.length;) {
      if (bytes[offset] !== 255) return null;
      const marker = bytes[offset + 1] || 0;
      if (marker === 255) { offset++; continue; }
      const length = view.getUint16(offset + 2);
      if (length < 2 || offset + 2 + length > bytes.length) return null;
      if ([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker) && length >= 7) return { width: view.getUint16(offset + 7), height: view.getUint16(offset + 5) };
      offset += 2 + length;
    }
  }
  return null;
}
export async function assertImageBudget(blob: Blob) {
  const dimensions = imageDimensions(new Uint8Array(await blob.slice(0, 256 * 1024).arrayBuffer()));
  if (!dimensions || dimensions.width < 1 || dimensions.height < 1 || dimensions.width * dimensions.height > IMAGE_PIXELS) throw new Error('Dữ liệu ảnh không thuộc định dạng raster hỗ trợ hoặc vượt ngân sách 32 megapixel.');
  return dimensions;
}

// Shrink booking screenshots before they are shared, so each fits in one Firestore document.

export const MAX_EDGE = 1600
export const TARGET_BYTES = 300 * 1024

/** Size that fits inside maxEdge on the long side, keeping the aspect ratio. */
export function fitWithin(width: number, height: number, maxEdge = MAX_EDGE): { width: number; height: number } {
  const long = Math.max(width, height)
  if (long <= maxEdge || long === 0) return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) }
  const s = maxEdge / long
  return { width: Math.max(1, Math.round(width * s)), height: Math.max(1, Math.round(height * s)) }
}

/** Bytes represented by a base64 string (no data: prefix). */
export function base64Bytes(b64: string): number {
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0
  return Math.floor((b64.length * 3) / 4) - pad
}

export interface CompressedImage { mime: 'image/jpeg' | 'image/webp'; data: string; width: number; height: number; bytes: number }

async function loadBitmap(blob: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' } as ImageBitmapOptions)
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() }
    } catch { /* fall back to <img> */ }
  }
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) }
  } catch (e) {
    URL.revokeObjectURL(url)
    throw e
  }
}

function encode(canvas: HTMLCanvasElement, mime: string, quality: number): string | undefined {
  const url = canvas.toDataURL(mime, quality)
  // Browsers that cannot encode WebP silently return PNG.
  if (!url.startsWith(`data:${mime}`)) return undefined
  return url.slice(url.indexOf(',') + 1)
}

/**
 * Resize to a max edge (1600px, then smaller if needed) and encode as WebP or JPEG,
 * lowering quality until the result is about 300 KB or less.
 */
export async function compressImage(blob: Blob): Promise<CompressedImage> {
  const img = await loadBitmap(blob)
  try {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas not supported')
    let best: CompressedImage | undefined
    for (const edge of [MAX_EDGE, 1280, 1024, 800]) {
      const { width, height } = fitWithin(img.width, img.height, edge)
      canvas.width = width
      canvas.height = height
      // JPEG has no alpha; put screenshots on white.
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, width, height)
      ctx.drawImage(img.source, 0, 0, width, height)
      for (const quality of [0.85, 0.75, 0.65, 0.55, 0.45]) {
        for (const mime of ['image/webp', 'image/jpeg'] as const) {
          const data = encode(canvas, mime, quality)
          if (!data) continue
          const bytes = base64Bytes(data)
          if (!best || bytes < best.bytes) best = { mime, data, width, height, bytes }
          if (bytes <= TARGET_BYTES) return { mime, data, width, height, bytes }
        }
      }
    }
    if (!best) throw new Error('Could not encode the image')
    return best
  } finally {
    img.close()
  }
}

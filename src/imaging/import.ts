export function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
export const ctx = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!
export const pixels = (c: HTMLCanvasElement) => ctx(c).getImageData(0, 0, c.width, c.height)
export function render(data: ImageData) {
  const c = canvas(data.width, data.height)
  ctx(c).putImageData(data, 0, 0)
  return c
}
export function png(c: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(Error('PNG encoding failed')))),
  )
}
export async function decode(file: Blob, max = 1440, restore = false) {
  if (
    !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
    !file.size ||
    file.size > 40 * 1024 * 1024
  )
    throw Error('Choose a PNG, JPEG or WebP under 40 MB.')
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    const { width, height } = bmp
    if (
      width * height > 64000000 ||
      Math.max(width / height, height / width) > 8 ||
      Math.min(width, height) < 8
    )
      throw Error('Use an image up to 64 MP with an aspect ratio between 1∶8 and 8∶1.')
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4
    const scale = Math.min(
      1,
      max / Math.max(width, height),
      Math.sqrt((!restore && memory <= 2 ? 650000 : 2400000) / (width * height)),
    )
    const c = canvas(Math.round(width * scale), Math.round(height * scale))
    ctx(c).imageSmoothingQuality = 'high'
    ctx(c).drawImage(bmp, 0, 0, c.width, c.height)
    return { file, width, height, source: c }
  } finally {
    bmp.close()
  }
}
export type Asset = Awaited<ReturnType<typeof decode>>

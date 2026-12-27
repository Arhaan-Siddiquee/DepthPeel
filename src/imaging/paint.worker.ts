import { refine, type Mask } from './masks'
type OpenCV = typeof import('@techstark/opencv-js')
declare const cv: Promise<OpenCV>
self.onmessage = async ({
  data,
}: {
  data: { image: ImageData; mask: Mask; radius: number; grow: number; feather: number; ns: boolean }
}) => {
  try {
    const path = '/runtime/opencv.js'
    await import(/* @vite-ignore */ path)
    const lib = await cv
    const { image, mask, radius, grow, feather, ns } = data
    const { width: w, height: h } = image
    const hole = refine(
      mask.map((v) => (v > 5 ? 255 : 0)),
      w,
      'grow',
      grow,
    )
    if (!hole.includes(0) || !hole.includes(255))
      throw Error('Choose a mask with both subject and background pixels.')
    const blend = feather ? refine(hole, w, 'feather', feather) : hole
    const src = lib.matFromArray(h, w, lib.CV_8UC4, image.data)
    const rgb = new lib.Mat(),
      dst = new lib.Mat()
    const region = lib.matFromArray(h, w, lib.CV_8UC1, hole)
    try {
      lib.cvtColor(src, rgb, lib.COLOR_RGBA2RGB)
      lib.inpaint(rgb, region, dst, radius, ns ? lib.INPAINT_NS : lib.INPAINT_TELEA)
      let changed = 0
      for (let i = 0; i < hole.length; i++) {
        if (!hole[i]) continue
        let different = false
        for (let j = 0; j < 3; j++) {
          const k = i * 4 + j,
            v = image.data[k]
          image.data[k] = v + ((dst.data[3 * i + j] - v) * blend[i]) / 255
          if (v !== image.data[k]) different = true
        }
        if (different) changed++
      }
      if (!changed) throw Error('No pixels changed. Adjust the mask or radius.')
      self.postMessage({ image, changed }, { transfer: [image.data.buffer] })
    } finally {
      ;[src, rgb, dst, region].forEach((m) => m.delete())
    }
  } catch (e) {
    self.postMessage({ error: String(e) })
  }
}

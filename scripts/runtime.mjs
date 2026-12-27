import { mkdirSync, copyFileSync } from 'node:fs'
mkdirSync('public/runtime', { recursive: true })
for (const ext of ['wasm', 'mjs']) {
  const f = 'ort-wasm-simd-threaded.asyncify.' + ext
  copyFileSync('node_modules/onnxruntime-web/dist/' + f, 'public/runtime/' + f)
}
copyFileSync('node_modules/@techstark/opencv-js/dist/opencv.js', 'public/runtime/opencv.js')

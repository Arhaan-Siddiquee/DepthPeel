import { build } from 'vite'
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir: 'public/runtime',
    emptyOutDir: false,
    lib: { entry: 'src/export/viewer.ts', formats: ['es'], fileName: () => 'viewer.js' },
  },
})

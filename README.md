# DepthPeel Studio

Turn a flat illustration into a small, interactive scene. Start with the alpine print, press **P** and move across the frame. The trees, ridges and sky sit on different textured planes. Press **Esc** to go back to the workbench.

![Alpine Echoes, the bundled example](public/samples/alpine.webp)

## A first project

1. Drop a PNG, JPEG or WebP onto the studio. Choose a working size and **Estimate depth**. The source file is kept at its original resolution. **Open original** skips inference and lets you start with masks.
2. Inspect **Depth**. White means closer by default. Adjust the histogram controls, select 3–12 uniform or quantile bands, then choose **Generate planes**. This replaces the existing stack, including its repair. Undo brings it back.
3. Select a thumbnail. Use the layer inspector to position it or split the largest connected island from the remaining pixels. Drag thumbnails to reorder unlocked layers.
4. To separate a bird from other objects at the same distance, add a blank layer, trace it with the polygon tool, and double-click to close. Check **Show cutout**. Use **Subtract from others** to remove the copied bird from the other unlocked masks. Export a transparent PNG here if all you need is a cutout.
5. Open **Inpainting** with the bird layer selected. Start with a small radius and compare the fill to the original. Refine the mask and reprocess if needed. Keep the repaired backdrop on while previewing the camera.
6. **Scene settings** controls projection, camera response, fog, haze and exposure. Press **P** to preview. Export a web viewer for publishing, a 3D model for other tools or a project ZIP for editing later.

Projects autosave in this browser's IndexedDB. Click the project name to rename, duplicate, delete or open another project. Clearing site data removes local projects. Save a project ZIP before switching devices, browsers or domains. No account or API key is required.

## Running the studio

Use Node.js 24 and npm. Current desktop Chrome and Edge with WebGL2 are the primary targets. A GPU adapter is optional for inference.

```sh
git clone https://github.com/Arhaan-Siddiquee/DepthPeel.git
cd DepthPeel
npm ci --ignore-scripts
npm run dev
```

The runtime step copies browser-only OpenCV and ONNX assets from the locked npm packages and builds a separate viewer bundle. Node inference binaries are unnecessary. Keep the development server running while editing.

| Command | What it checks |
| --- | --- |
| `npm run lint` | TypeScript lint rules |
| `npm test` | Depth, masks, geometry and a React inspector control |
| `npm run build` | Type checking, runtime assets and optimized static build in dist |
| `npm run preview` | Local production preview |
| `npx playwright install chromium` | Browser setup for tests |
| `npm run e2e` | Production build tests, including a real model download. Run after build. Requires unzip on PATH. |

The browser suite starts Vite preview by default. Set STUDIO_URL to a deployed origin to test it in a fresh browser profile. CHROME can point to an existing Chromium binary. The inference test uses CPU execution so it can also run on machines without WebGPU.

## Privacy and model

The editor sends no artwork to a processing service. A dedicated worker downloads [Depth Anything V2 Small](https://huggingface.co/onnx-community/depth-anything-v2-small-ONNX) from Hugging Face on first use. Inference uses Transformers.js and ONNX Runtime Web. Depth is relative. Thin edges, flat graphics and reflected objects often need manual work. [Model notes and licenses](docs/MODELS.md) describe browser caching, external requests and the example image.

## Files you can take with you

| Output | Contents |
| --- | --- |
| GLB | Textured, transparent planes, hierarchy, transforms and scene settings in extras |
| glTF ZIP | scene.gltf, external PNGs and binary data, plus scene.json |
| Web viewer ZIP | Bundled Three.js runtime, scene settings and graded assets. Extract, then serve the directory over HTTP. |
| Project ZIP | Source bytes, depth when available, masks, layer PNGs, repair and editable settings |
| PNG | Grayscale depth or a selected layer with alpha |

The web viewer does not need the editor, model or any CDN. Run `python -m http.server 8000` in the extracted folder and open http://localhost:8000. A file URL cannot reliably load ES modules and scene.json.

## Deployment

The Vercel project uses the repository root and the Vite preset. The production branch is main. The checked-in vercel.json runs the locked browser install and publishes dist. No build secrets are needed. To deploy from an authenticated terminal, run `npx vercel link --project depthpeel` then `npx vercel --prod`. Keep HTTPS enabled for browser GPU, caching and storage features.

## Troubleshooting

- **No model download** — Allow access to Hugging Face and its asset delivery hosts, check free browser storage and retry in Depth estimation. Manual layers still work.
- **Blank viewport** — Check WebGL2 and hardware acceleration. Switch to Original and back after a lost context. Reduce processing size on the next import.
- **Dark gaps or repeated outlines** — Reduce camera travel, refine the subject mask and use Inpainting. A single photo contains no evidence of what was hidden behind the subject.
- **No autosave** — Check private browsing restrictions and storage quota. Download a project ZIP before closing the tab.

Read [architecture](docs/ARCHITECTURE.md) and [limitations](docs/LIMITATIONS.md) for the data flow and the limits of each export.

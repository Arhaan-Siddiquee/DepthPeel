# Architecture

## From file to depth

React and TypeScript drive the Vite editor. The import module decodes orientation with createImageBitmap, draws a capped working raster and closes the bitmap. The original Blob and dimensions remain separate. The inference job sends ImageData to a module worker. A worker owns a single lazy Transformers.js pipeline and returns a transferred single-channel byte buffer. It is terminated after two idle minutes or immediately on cancellation. A failed WebGPU attempt is discarded before starting a fresh WASM worker.

The model pipeline interpolates predictions to the input dimensions and normalizes them. The editor maps these bytes through a 256-entry lookup table for clipping, contrast, inversion and gamma. Changing a control never reruns the network. The histogram supports equal-width or cumulative-count cuts. Inclusive intervals are disjoint. Repeated values can lead to empty bands.

## Editing

The project in Zustand is a collection of metadata and references. New edits replace affected records. Consecutive edits on the same control coalesce and undo history is bounded by count and an estimated working-set budget. A mask is an immutable byte array in source coordinates. Selection tools rasterize into a transient alpha canvas, then commit on pointer release or polygon closure. Morphology uses horizontal and vertical passes. Four-neighbor flood fill separates islands. PNG and GPU texture inputs share a weakly cached source-times-alpha raster.

The local InpaintingProvider opens an isolated OpenCV worker, expands a thresholded hole, converts RGBA to RGB, runs inpaint and blends the result near the boundary. It compares actual RGB bytes before accepting a repair and disposes of OpenCV matrices. The comparison slider clips one image over the other. The result is a separate backdrop. A replacement provider would need an explicit user opt-in and a server boundary for any external processing credentials.

## Rendering

React Three Fiber renders on demand. Drei supplies the active perspective or orthographic camera. The image height is two world units at the reference plane. With vertical field of view f, the reference distance is cot(f / 2). Each plane at z receives a perspective scale of (distance − z) / distance to align edges in the neutral pose. Orthographic projection uses unit compensation. A damped camera follows bounded pointer targets. Each visible plane has a transparent, unlit sRGB texture, deterministic render priority and disabled depth writes.

Distance controls color mixing, blur, saturation and contrast before texture upload. Exposure adjusts brightness. Geometry and camera math are shared with the exported viewer. A low-resolution bleed layer can hide small gaps until a background is repaired. It is deliberately separate from OpenCV output. Old textures and geometry are disposed when replaced.

## Storage and export

Dexie stores source and masks in projects and a small updated-time index in catalog. Schema version 2 backfills the index for earlier databases. A serial queue keeps autosaves ordered. Archives have their own versioned JSON schema checked with Zod. The importer reads expected entries, validates dimensions, IDs and buffer lengths, and initializes a new project ID. Layer PNGs are provided for other tools. The application regenerates cutouts from the preserved masks and source.

The 3D exporters use the same visible surfaces, grade, transforms and geometry as the viewport. GLTFExporter writes unlit materials. Standard glTF resources are split into separate files. The independent viewer is built from src/export/viewer.ts by Vite before the main build. Its ZIP includes local scripts, assets, styles, scene settings and Three.js licensing. All downloads are created locally.

# Model and runtime notes

- [Depth Anything V2 Small](https://huggingface.co/depth-anything/Depth-Anything-V2-Small) and the [ONNX Community conversion](https://huggingface.co/onnx-community/depth-anything-v2-small-ONNX) are identified as Apache-2.0. The studio requests the Small conversion only. Other model sizes may have different terms.
- The conversion uses a graph and an external weights file. The browser requests configuration, preprocessing metadata and the selected variant from Hugging Face, which may redirect to asset delivery domains. No weights are committed to Git or included in viewer exports. Browser Cache Storage may reuse requests subject to quota and eviction.
- Transformers.js 4.3.2 uses the depth-estimation pipeline with an RGB RawImage. Its normalized depth image has a single byte per working pixel. Predicted depth is relative, with brighter values typically nearer. The editor releases the prediction tensor after reading the normalized data.
- WebGPU is attempted with FP32 on an available worker adapter. The CPU path uses Q8 and one WASM thread without requiring cross-origin isolation. Browser driver support and memory vary. A failed GPU attempt can require downloading a second model variant. WebGL2 renders the scene in both cases.
- The bundled alpine illustration was generated for this project. Its paired grayscale PNG was produced by running the ONNX model in Chromium on that specific WebP. It is only loaded with the example. Uploaded images never use the example map.
- Classical repair uses @techstark/opencv-js with OpenCV Telea and Navier–Stokes. No generative inpainting model, semantic segmentation service, or private server credentials are installed.

Transformers.js and OpenCV use Apache-2.0. ONNX Runtime Web and Three.js use MIT licenses. See the packages pinned by package-lock.json and their distribution notices. The exported web runtime includes the Three.js license.

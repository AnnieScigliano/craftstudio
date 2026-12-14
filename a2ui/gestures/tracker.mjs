// Real hand tracking in the page: MediaPipe Tasks Vision Hand Landmarker, the same pinned runtime
// and model WiggleControl's browser provider uses (packaging/provider-assets.lock.json at 8ff1ae6:
// @mediapipe/tasks-vision 1.1.1, hand_landmarker float16/1). Works with a webcam, a headset's
// passthrough camera exposed through getUserMedia, or a video file.
//
// The assets are copied next to the page by `node gestures/prepare-assets.mjs` (checked against the
// lock's SHA-256). They are loaded through blob URLs so the bridge's static server needs no new
// content types.
export const ASSET_BASE = './gestures-assets/';

async function blobUrl(name, type) {
  const response = await fetch(ASSET_BASE + name);
  if (!response.ok) throw new Error(`gesture asset ${name}: HTTP ${response.status} (run node gestures/prepare-assets.mjs)`);
  return URL.createObjectURL(new Blob([await response.arrayBuffer()], {type}));
}

/** Load the Hand Landmarker. `delegate` is 'GPU' or 'CPU'; there is no silent fallback. */
export async function createTracker({delegate = 'GPU', numHands = 1} = {}) {
  const [bundle, loader, binary, model] = await Promise.all([
    blobUrl('vision_bundle.js', 'text/javascript'),
    blobUrl('vision_wasm_internal.js', 'text/javascript'),
    blobUrl('vision_wasm_internal.wasm', 'application/wasm'),
    fetch(ASSET_BASE + 'hand_landmarker.task').then(response => response.arrayBuffer()),
  ]);
  const {HandLandmarker} = await import(/* @vite-ignore */ bundle);
  const landmarker = await HandLandmarker.createFromOptions({wasmLoaderPath: loader, wasmBinaryPath: binary}, {
    baseOptions: {modelAssetBuffer: new Uint8Array(model), delegate},
    runningMode: 'VIDEO', numHands,
    // WiggleControl's provider thresholds (tools/synthetic/task_hand_worker.js).
    minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5,
  });
  let lastMs = -1;
  return {
    delegate,
    /** One frame -> the first hand as {image, world, confidence, handedness}, or null. */
    detect(source, timeMs) {
      const stamp = Math.max(lastMs + 1, Math.round(timeMs));
      lastMs = stamp;
      const result = landmarker.detectForVideo(source, stamp);
      if (!result.landmarks?.length) return null;
      const category = result.handedness?.[0]?.[0];
      return {
        image: result.landmarks[0].map(p => [p.x, p.y]),
        world: result.worldLandmarks[0].map(p => [p.x, p.y, p.z]),
        confidence: category?.score ?? 1,
        handedness: category?.categoryName ?? null,
      };
    },
    close() { landmarker.close(); },
  };
}

/** A <video> fed by the camera (front camera, mirrored only in the preview) or by a file URL. */
export async function openVideo({src = null} = {}) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.loop = Boolean(src);
  if (src) {
    video.src = src;
    video.crossOrigin = 'anonymous';
  } else {
    video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: {width: {ideal: 1280}, height: {ideal: 720}, facingMode: 'user'}, audio: false,
    });
  }
  await video.play();
  return video;
}

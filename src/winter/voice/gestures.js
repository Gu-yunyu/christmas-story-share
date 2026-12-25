import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

export const GESTURES = Object.freeze(['open_palm', 'fist']);
export const GESTURE_HOLD_MS = 700;
export const GESTURE_RELEASE_MS = 120;
export const GESTURE_SESSION_MS = 20_000;
const pageBase = globalThis.document?.baseURI ?? 'http://localhost/';

const clamp = value => Math.max(0, Math.min(1, value));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Classifies the four long fingers without relying on left/right hand labels.
 * none includes relaxed, transitional and non-target poses so it can also
 * serve as the explicit release that rearms a fired gesture.
 */
export function classifyGesture(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length < 21) return 'none';
  const wrist = landmarks[0];
  const palm = Math.max(0.05, distance(landmarks[9], wrist));
  const fingers = [8, 12, 16, 20].map(tip => {
    const tipDistance = distance(landmarks[tip], wrist);
    const jointDistance = distance(landmarks[tip - 2], wrist);
    return {tipDistance, extended: tipDistance - jointDistance > palm * .18};
  });
  const openScore = fingers.reduce((sum, finger) => sum + finger.tipDistance, 0) / (4 * palm);
  const extended = fingers.filter(finger => finger.extended).length;
  if (extended >= 3 && openScore >= 1.65) return 'open_palm';
  if (extended <= 1 && openScore <= 1.25) return 'fist';
  return 'none';
}

/**
 * A gesture fires once after a continuous hold. The hand must visibly release
 * (neutral or absent) before either gesture may fire again.
 */
export function createGestureTracker({holdMs = GESTURE_HOLD_MS, releaseMs = GESTURE_RELEASE_MS} = {}) {
  let candidate = 'none';
  let candidateSince = 0;
  let releaseSince = 0;
  let armed = true;

  function reset() {
    candidate = 'none';
    candidateSince = 0;
    releaseSince = 0;
    armed = true;
  }

  function update(value, time) {
    const pose = GESTURES.includes(value) ? value : 'none';
    if (pose !== candidate) {
      candidate = pose;
      candidateSince = time;
    }

    if (pose === 'none') {
      if (!releaseSince) releaseSince = time || 1;
      if (!armed && time - releaseSince >= releaseMs) {
        armed = true;
        releaseSince = 0;
      }
      return {gesture: null, progress: 0, armed, released: armed};
    }

    releaseSince = 0;
    const progress = clamp((time - candidateSince) / holdMs);
    const gesture = armed && progress >= 1 ? pose : null;
    if (gesture) armed = false;
    return {gesture, progress, armed, released: false};
  }

  return {update, reset, get armed() { return armed; }};
}

async function createLocalLandmarker({baseUrl, modelUrl}) {
  const fileset = await FilesetResolver.forVisionTasks(baseUrl);
  const options = delegate => ({
    baseOptions: {modelAssetPath: modelUrl, delegate},
    runningMode: 'VIDEO',
    numHands: 1,
    minHandDetectionConfidence: .55,
    minHandPresenceConfidence: .55,
    minTrackingConfidence: .55,
  });
  try {
    return await HandLandmarker.createFromOptions(fileset, options('GPU'));
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    return HandLandmarker.createFromOptions(fileset, options('CPU'));
  }
}

function stopStream(stream) {
  for (const track of stream?.getTracks?.() ?? []) {
    track.onended = null;
    track.stop();
  }
}

/**
 * Local single-hand gesture lifecycle. Loading/permission are cancellable by
 * generation: a permission prompt resolving after stop() always has its
 * tracks stopped and its detector closed before it can become active.
 *
 * Options getUserMedia, createDetector, and requestFrame are injectable
 * for deterministic tests. The default detector uses only same-origin assets.
 */
export function createGestureController({
  video = null,
  getUserMedia = (...args) => navigator.mediaDevices.getUserMedia(...args),
  createDetector = createLocalLandmarker,
  requestFrame = callback => requestAnimationFrame(callback),
  cancelFrame = id => cancelAnimationFrame(id),
  baseUrl = new URL('mediapipe/wasm/', pageBase).href,
  modelUrl = new URL('mediapipe/hand_landmarker.task', pageBase).href,
  durationMs = GESTURE_SESSION_MS,
  holdMs = GESTURE_HOLD_MS,
  onState = () => {},
  onProgress = () => {},
  onGesture = () => {},
  onTimeout = () => {},
  onError = () => {},
  now = () => performance.now(),
} = {}) {
  let generation = 0;
  let session = null;
  let cachedDetector = null;
  let disposed = false;
  const tracker = createGestureTracker({holdMs});

  function publish(state, detail) {
    onState({state, detail});
  }

  function closeDetector(detector) {
    try { detector?.close?.(); } catch {}
  }

  function detach(current) {
    if (current.frame) cancelFrame(current.frame);
    current.frame = 0;
    if (current.stream) {
      stopStream(current.stream);
      if (video?.srcObject === current.stream) {
        video.pause?.();
        video.srcObject = null;
      }
      current.stream = null;
    }
    if (current.detector) {
      if (cachedDetector === current.detector) cachedDetector = null;
      closeDetector(current.detector);
      current.detector = null;
    }
    tracker.reset();
    onProgress({gesture: null, progress: 0, armed: true});
  }

  function end(reason, current = session) {
    if (!current || current.ended) return;
    current.ended = true;
    if (session === current) session = null;
    detach(current);
    publish('idle', reason);
    if (reason === 'timeout') onTimeout();
  }

  async function start() {
    if (disposed) return false;
    if (session) return true;
    const token = ++generation;
    const current = {
      token, stream: null, detector: null, frame: 0,
      started: now(), lastVideoTime: -1, ended: false,
      pausedAt: 0, remaining: durationMs,
    };
    session = current;
    tracker.reset();
    publish('requesting', '请允许摄像头访问。');
    try {
      const stream = await getUserMedia({
        audio: false,
        video: {
          width: {ideal: 320, max: 640},
          height: {ideal: 240, max: 480},
          frameRate: {ideal: 15, max: 20},
          facingMode: 'user',
        },
      });
      if (disposed || session !== current || token !== generation) {
        stopStream(stream);
        return false;
      }
      current.stream = stream;
      const track = stream.getVideoTracks?.()[0];
      if (!track || track.readyState === 'ended') throw new Error('摄像头轨道不可用。');
      track.onended = () => { if (session === current) end('camera-ended', current); };
      if (video) {
        video.muted = true;
        video.playsInline = true;
        video.srcObject = stream;
        await video.play();
        if (disposed || session !== current || token !== generation) {
          stopStream(stream);
          if (video.srcObject === stream) video.srcObject = null;
          return false;
        }
      }
      const detector = cachedDetector ?? await createDetector({baseUrl, modelUrl});
      if (disposed || session !== current || token !== generation) {
        if (detector !== cachedDetector) closeDetector(detector);
        stopStream(stream);
        if (video?.srcObject === stream) video.srcObject = null;
        return false;
      }
      cachedDetector = detector;
      current.detector = detector;
      current.started = now();
      current.remaining = durationMs;
      publish('active');
      current.frame = requestFrame(time => detect(current, time));
      return true;
    } catch (error) {
      if (session === current && token === generation) {
        end('error', current);
        onError(error);
        publish('error', error);
      }
      return false;
    }
  }

  function detect(current, frameTime) {
    current.frame = 0;
    if (disposed || session !== current || current.ended || current.pausedAt) return;
    const elapsed = Math.max(0, now() - current.started);
    if (elapsed >= current.remaining) {
      end('timeout', current);
      return;
    }
    try {
      const ready = !video || (video.readyState >= 2 && video.currentTime !== current.lastVideoTime);
      if (ready) {
        current.lastVideoTime = video?.currentTime ?? frameTime;
        const result = current.detector.detectForVideo(video, frameTime);
        const pose = classifyGesture(result?.landmarks?.[0]);
        const state = tracker.update(pose, now());
        onProgress({...state, remaining: Math.max(0, current.remaining - elapsed)});
        if (state.gesture) onGesture(state.gesture);
      }
    } catch (error) {
      end('error', current);
      onError(error);
      publish('error', error);
      return;
    }
    if (session === current && !current.ended) {
      current.frame = requestFrame(time => detect(current, time));
    }
  }

  function pause() {
    const current = session;
    if (!current || current.pausedAt) return current?.remaining ?? 0;
    const elapsed = Math.max(0, now() - current.started);
    current.remaining = Math.max(0, current.remaining - elapsed);
    current.pausedAt = now() || 1;
    if (current.frame) cancelFrame(current.frame);
    current.frame = 0;
    publish('paused', current.remaining);
    return current.remaining;
  }

  function resume() {
    const current = session;
    if (!current || !current.pausedAt) return false;
    current.started = now();
    current.pausedAt = 0;
    tracker.reset();
    publish('active');
    current.frame = requestFrame(time => detect(current, time));
    return true;
  }

  function stop(reason = 'stopped') {
    ++generation;
    const current = session;
    if (current) end(reason, current);
    else {
      tracker.reset();
      onProgress({gesture: null, progress: 0, armed: true});
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    stop('disposed');
    closeDetector(cachedDetector);
    cachedDetector = null;
  }

  return {
    start,
    pause,
    resume,
    stop,
    dispose,
    get active() { return !!session && !session.pausedAt; },
    get remaining() {
      if (!session) return 0;
      if (session.pausedAt) return session.remaining;
      return Math.max(0, session.remaining - (now() - session.started));
    },
  };
}


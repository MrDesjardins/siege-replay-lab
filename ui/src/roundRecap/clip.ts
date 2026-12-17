import { REEL_MAX_SECONDS } from './reelPlan.ts';

const FORMATS = [
  { mimeType: 'video/mp4;codecs=avc1.42001f', extension: 'mp4' },
  { mimeType: 'video/mp4', extension: 'mp4' },
  { mimeType: 'video/webm;codecs=vp8', extension: 'webm' },
  { mimeType: 'video/webm', extension: 'webm' },
] as const;

const H264_CONFIG: VideoEncoderConfig = {
  codec: 'avc1.42001f', width: 1280, height: 720, bitrate: 2_500_000, framerate: 30, avc: { format: 'avc' },
};

async function h264EncoderSupported(): Promise<boolean> {
  if (typeof VideoEncoder === 'undefined') return false;
  try {
    const support = await VideoEncoder.isConfigSupported(H264_CONFIG);
    return Boolean(support.supported);
  } catch {
    return false;
  }
}

/**
 * Label for the container a recording attempt would prefer in this browser.
 * `VideoEncoder` presence alone is not enough: Chrome can expose it while
 * refusing this H.264 profile, so ask the async support check before promising
 * MP4 in the export summary.
 */
export async function recapFormatLabel(): Promise<'MP4' | 'WebM' | 'Unavailable'> {
  if (await h264EncoderSupported()) return 'MP4';
  if (typeof MediaRecorder !== 'undefined') {
    if (FORMATS.some(entry => entry.extension === 'mp4' && MediaRecorder.isTypeSupported(entry.mimeType))) {
      return 'MP4';
    }
    if (FORMATS.some(entry => entry.extension === 'webm' && MediaRecorder.isTypeSupported(entry.mimeType))) {
      return 'WebM';
    }
  }
  return 'Unavailable';
}

/** Encoder bitrate: a 60 s reel stays at or above 1.5 Mbps. */
export function recapBitrate(durationMs: number): number {
  const seconds = Math.max(1, durationMs / 1000);
  return Math.max(1_500_000, Math.min(3_000_000, Math.floor(75_000_000 / seconds)));
}

export async function captureRecap({ canvas, durationMs, beforeFrame, renderHud, transition, signal }: {
  canvas: HTMLCanvasElement;
  durationMs: number;
  /** Prepare the source canvas for this frame; a returned promise is awaited before capture. */
  beforeFrame?: (elapsedMs: number) => void | Promise<void>;
  renderHud: (ctx: CanvasRenderingContext2D, width: number, height: number) => void;
  /** Crossfade progress 0..1 at this frame, or null outside a transition. */
  transition?: (elapsedMs: number) => number | null;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; extension: 'mp4' | 'webm' }> {
  signal?.throwIfAborted();
  if (!Number.isFinite(durationMs) || durationMs <= 0 || durationMs > REEL_MAX_SECONDS * 1000) throw new Error('Recap length is outside the supported recording range.');
  const stage = document.createElement('canvas');
  const ctx = stage.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('This browser cannot draw the recap.');
  stage.width = 1280;
  stage.height = 720;
  const { width, height } = stage;
  // A crossfade needs the previous composite at full opacity on frame 0 and
  // the new one at full opacity by the end of the window.
  const current = document.createElement('canvas');
  current.width = width; current.height = height;
  const currentCtx = current.getContext('2d');
  const previous = document.createElement('canvas');
  previous.width = width; previous.height = height;
  const previousCtx = previous.getContext('2d');
  const paint = async (elapsedMs: number) => {
    const ready = beforeFrame?.(elapsedMs);
    if (ready) await ready;
    signal?.throwIfAborted();
    if (!canvas.width || !canvas.height) throw new Error('The replay stage is not ready.');
    ctx.fillStyle = '#09111e';
    ctx.fillRect(0, 0, width, height);
    const scale = Math.min(width / canvas.width, height / canvas.height);
    const w = canvas.width * scale, h = canvas.height * scale;
    ctx.drawImage(canvas, (width - w) / 2, (height - h) / 2, w, h);
    ctx.save();
    try { renderHud(ctx, width, height); } finally { ctx.restore(); }
    if (currentCtx && previousCtx) {
      currentCtx.clearRect(0, 0, width, height);
      currentCtx.drawImage(stage, 0, 0);
      const progress = transition?.(elapsedMs) ?? null;
      if (progress !== null) {
        const alpha = 1 - Math.max(0, Math.min(1, progress));
        if (alpha > 0) {
          ctx.save(); ctx.globalAlpha = alpha; ctx.drawImage(previous, 0, 0); ctx.restore();
        }
      }
      previousCtx.clearRect(0, 0, width, height);
      previousCtx.drawImage(current, 0, 0);
    }
  };
  if (typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined') {
    const bitrate = recapBitrate(durationMs);
    const config: VideoEncoderConfig = { codec: 'avc1.42001f', width, height, bitrate, framerate: 30, avc: { format: 'avc' } };
    const supported = await VideoEncoder.isConfigSupported(config).catch(() => null);
    if (supported?.supported) {
      const fps = 30;
      const target = new ArrayBufferTarget();
      const muxer = new Muxer({ target, video: { codec: 'avc', width, height, frameRate: fps }, fastStart: 'in-memory' });
      let failure: DOMException | null = null;
      const encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, withInBandAvcConfig(chunk, meta)), error: error => { failure = error; } });
      try {
        encoder.configure(config);
        const total = Math.ceil(durationMs * fps / 1000);
        for (let i = 0; i < total; i++) {
          signal?.throwIfAborted();
          if (failure) throw failure;
          await paint(i * 1000 / fps);
          const timestamp = Math.round(i * 1_000_000 / fps);
          const frame = new VideoFrame(stage, { timestamp, duration: Math.round((i + 1) * 1_000_000 / fps) - timestamp });
          try { encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 }); } finally { frame.close(); }
          while (encoder.encodeQueueSize > 8 && !failure) {
            signal?.throwIfAborted();
            await new Promise<void>(resolve => setTimeout(resolve, 4));
          }
          if (i % 4 === 0) await new Promise<void>(resolve => setTimeout(resolve, 0));
        }
        await encoder.flush();
        signal?.throwIfAborted();
        if (failure) throw failure;
        muxer.finalize();
        return { blob: new Blob([target.buffer], { type: 'video/mp4' }), extension: 'mp4' };
      } finally {
        if (encoder.state !== 'closed') encoder.close();
      }
    }
  }
  if (!stage.captureStream || typeof MediaRecorder === 'undefined') throw new Error('This browser cannot record the recap. Try a current version of Edge or Chrome.');
  const format = FORMATS.find(entry => MediaRecorder.isTypeSupported(entry.mimeType));
  if (!format) throw new Error('This browser does not support MP4 or WebM recording.');
  await paint(0);
  const stream = stage.captureStream(30);
  try {
    const recorder = new MediaRecorder(stream, { mimeType: format.mimeType, videoBitsPerSecond: 2_350_000 });
    const blob = await new Promise<Blob>((resolve, reject) => {
      const parts: Blob[] = [];
      let frame = 0, deadline: ReturnType<typeof setTimeout> | undefined;
      let failed = false;
      const clean = () => {
        cancelAnimationFrame(frame);
        clearTimeout(deadline);
        signal?.removeEventListener('abort', abort);
        document.removeEventListener('visibilitychange', visibility);
      };
      const fail = (error: unknown) => {
        if (failed) return;
        failed = true;
        clean();
        if (recorder.state !== 'inactive') recorder.stop();
        reject(error);
      };
      const abort = () => fail(signal?.reason ?? new DOMException('Recording cancelled', 'AbortError'));
      const visibility = () => { if (document.hidden) fail(new Error('Keep this tab visible while recording the recap.')); };
      recorder.ondataavailable = ({ data }) => { if (data.size) parts.push(data); };
      recorder.onerror = () => fail(new Error('The browser could not record this recap.'));
      recorder.onstop = () => {
        clean();
        if (failed) return;
        const output = new Blob(parts, { type: recorder.mimeType || format.mimeType });
        if (!output.size) reject(new Error('The browser returned an empty recording.'));
        else resolve(output);
      };
      signal?.addEventListener('abort', abort, { once: true });
      document.addEventListener('visibilitychange', visibility);
      if (document.hidden) { visibility(); return; }
      try { recorder.start(500); } catch (error) { fail(error); return; }
      const start = performance.now();
      deadline = setTimeout(() => fail(new Error('The recording did not finish. Try again with the tab visible.')), durationMs + 5000);
      const tick = (now: number) => {
        paint(Math.min(durationMs, now - start)).then(() => {
          if (failed) return;
          if (now - start >= durationMs) recorder.stop();
          else frame = requestAnimationFrame(tick);
        }, fail);
      };
      frame = requestAnimationFrame(tick);
    });
    return { blob, extension: format.extension };
  } finally {
    stream.getTracks().forEach(track => track.stop());
  }
}
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';

/**
 * Build an AVCDecoderConfigurationRecord (the MP4 `avcC` box) from the SPS and
 * PPS that a keyframe carries in band, as 4-byte length-prefixed NAL units.
 * Returns null when the sample has no SPS or PPS.
 */
export function avcConfigFromSample(sample: Uint8Array): Uint8Array | null {
  let sps: Uint8Array | null = null, pps: Uint8Array | null = null;
  for (let at = 0; at + 4 <= sample.length;) {
    const size = ((sample[at] << 24) | (sample[at + 1] << 16) | (sample[at + 2] << 8) | sample[at + 3]) >>> 0;
    at += 4;
    if (size === 0 || at + size > sample.length) return null;
    const type = sample[at] & 0x1f;
    if (type === 7 && !sps) sps = sample.subarray(at, at + size);
    else if (type === 8 && !pps) pps = sample.subarray(at, at + size);
    at += size;
  }
  if (!sps || !pps || sps.length < 4 || sps.length > 0xffff || pps.length > 0xffff) return null;
  const out = new Uint8Array(11 + sps.length + pps.length);
  // version, profile, compatibility, level, 4-byte NAL lengths, one SPS.
  out.set([1, sps[1], sps[2], sps[3], 0xff, 0xe1, sps.length >> 8, sps.length & 0xff]);
  out.set(sps, 8);
  out.set([1, pps.length >> 8, pps.length & 0xff], 8 + sps.length);
  out.set(pps, 11 + sps.length);
  return out;
}

/**
 * Edge's H.264 encoder can hand back a `decoderConfig.description` with each
 * parameter set's header byte doubled (`67 67 42 ...`). Players that trust the
 * MP4 header, such as Windows Media Player, then refuse the file. The keyframe
 * itself carries correct SPS and PPS, so describe the stream from those.
 */
export function withInBandAvcConfig(chunk: EncodedVideoChunk, meta?: EncodedVideoChunkMetadata): EncodedVideoChunkMetadata | undefined {
  if (!meta?.decoderConfig || chunk.type !== 'key') return meta;
  const sample = new Uint8Array(chunk.byteLength);
  chunk.copyTo(sample);
  const description = avcConfigFromSample(sample);
  return description ? { ...meta, decoderConfig: { ...meta.decoderConfig, description } } : meta;
}

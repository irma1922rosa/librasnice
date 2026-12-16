import {Muxer, ArrayBufferTarget} from '../vendor/mp4-muxer.mjs';
import {WIDTH, HEIGHT, FPS} from './player.js';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export function drawSubtitle(ctx, text) {
  if (!text) return;
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let lines, size = 22;
  do {
    ctx.font = `bold ${size}px system-ui, sans-serif`;
    lines = [];
    for (const paragraph of text.split('\n')) {
      let line = '';
      for (const word of paragraph.split(/\s+/)) {
        const candidate = line ? `${line} ${word}` : word;
        if (ctx.measureText(candidate).width > WIDTH - 58 && line) { lines.push(line); line = word; }
        else line = candidate;
      }
      if (line) lines.push(line);
    }
    if (lines.length <= 4 || size <= 12) break;
    size -= 2;
  } while (true);
  const lineHeight = size + 6, boxHeight = lines.length * lineHeight + 20;
  const y = HEIGHT - boxHeight - 24;
  ctx.fillStyle = 'rgba(0,0,0,.78)';
  ctx.fillRect(16, y, WIDTH - 32, boxHeight);
  ctx.fillStyle = '#fff';
  lines.forEach((line, index) => ctx.fillText(line, WIDTH / 2, y + 10 + (index + .5) * lineHeight, WIDTH - 52));
  ctx.restore();
}

export async function createEncoder() {
  let codecConfig;
  if (typeof VideoEncoder !== 'undefined') {
    for (const codec of ['avc1.42001f', 'avc1.42E01F', 'avc1.4d001f']) {
      try {
        const {supported, config} = await VideoEncoder.isConfigSupported({codec, width: WIDTH, height: HEIGHT, bitrate: 1400000, framerate: FPS, latencyMode: 'realtime', avc: {format: 'avc'}});
        if (supported) { codecConfig = config; break; }
      } catch { /* tenta o próximo perfil H.264 */ }
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH; canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d', {alpha: false});
  if (!ctx) throw new Error('Não foi possível iniciar a composição do vídeo.');
  let frameIndex = 0, bitmap, source;
  const draw = async (blob, text) => {
    if (document.hidden) throw new Error('Mantenha esta aba aberta e a tela ligada durante a geração.');
    if (blob !== source) {
      bitmap?.close();
      bitmap = blob ? await createImageBitmap(blob) : null;
      source = blob;
    }
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, WIDTH, HEIGHT);
    if (bitmap) ctx.drawImage(bitmap, 0, 0, WIDTH, HEIGHT);
    drawSubtitle(ctx, text);
  };

  if (codecConfig) {
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({target, video: {codec: 'avc', width: WIDTH, height: HEIGHT}, fastStart: 'in-memory'});
    let failure;
    const encoder = new VideoEncoder({
      output: (chunk, metadata) => { try { muxer.addVideoChunk(chunk, metadata); } catch (error) { failure = error; } },
      error: error => { failure = error; }
    });
    encoder.configure(codecConfig);
    return {
      get frameIndex() { return frameIndex; },
      async push(blob, subtitle) {
        if (failure) throw failure;
        await draw(blob, subtitle);
        while (encoder.encodeQueueSize > 8) { if (failure) throw failure; await pause(5); }
        const timestamp = Math.round(frameIndex * 1000000 / FPS);
        const duration = Math.round((frameIndex + 1) * 1000000 / FPS) - timestamp;
        const frame = new VideoFrame(canvas, {timestamp, duration});
        try { encoder.encode(frame, {keyFrame: frameIndex % (FPS * 2) === 0}); } finally { frame.close(); }
        frameIndex++;
        if (frameIndex % 12 === 0) await pause(0);
      },
      async finish() {
        await encoder.flush();
        if (failure) throw failure;
        muxer.finalize(); encoder.close(); bitmap?.close();
        return new Blob([target.buffer], {type: 'video/mp4'});
      },
      abort() { if (encoder.state !== 'closed') encoder.close(); bitmap?.close(); }
    };
  }

  // Fallback apenas quando o navegador realmente codifica MP4/H.264.
  // Nunca salva WebM com extensão .mp4.
  const mime = typeof MediaRecorder !== 'undefined' && ['video/mp4;codecs=avc1.42001f', 'video/mp4'].find(type => MediaRecorder.isTypeSupported(type));
  if (!mime || typeof canvas.captureStream !== 'function') {
    throw new Error('Este navegador não disponibilizou um codificador MP4/H.264. Abra o site no Chrome atualizado do celular.');
  }
  const stream = canvas.captureStream(0), track = stream.getVideoTracks()[0];
  const recorder = new MediaRecorder(stream, {mimeType: mime, videoBitsPerSecond: 1400000});
  const parts = [];
  let failure;
  recorder.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
  recorder.onerror = event => { failure = event.error || new Error('Falha na gravação MP4.'); };
  // Pausa o gravador entre frases: downloads/captura não acrescentam silêncio ao arquivo.
  const stopped = new Promise(resolve => { recorder.onstop = resolve; });
  recorder.start(); recorder.pause();
  let deadline = 0;
  return {
    get frameIndex() { return frameIndex; },
    async push(blob, subtitle) {
      if (failure) throw failure;
      await draw(blob, subtitle);
      if (recorder.state === 'paused') { recorder.resume(); deadline = performance.now(); }
      track.requestFrame();
      frameIndex++;
      deadline += 1000 / FPS;
      await pause(Math.max(0, deadline - performance.now()));
    },
    pause() { if (recorder.state === 'recording') recorder.pause(); },
    async finish() {
      if (recorder.state === 'inactive') throw failure || new Error('O gravador MP4 foi interrompido.');
      recorder.stop(); await stopped;
      stream.getTracks().forEach(item => item.stop()); bitmap?.close();
      if (failure) throw failure;
      return new Blob(parts, {type: 'video/mp4'});
    },
    abort() { if (recorder.state !== 'inactive') recorder.stop(); stream.getTracks().forEach(item => item.stop()); bitmap?.close(); }
  };
}

export async function validateMp4(blob, expectedMs) {
  const header = new Uint8Array(await blob.slice(0, 32).arrayBuffer());
  if (String.fromCharCode(...header.slice(4, 8)) !== 'ftyp' || blob.size < 1024) {
    throw new Error('O navegador não produziu um arquivo MP4 válido. Tente usar o Chrome atualizado.');
  }
  // Garante que os metadados e as dimensões são legíveis antes de liberar o download.
  const url = URL.createObjectURL(blob);
  try {
    await new Promise((resolve, reject) => {
      const video = document.createElement('video');
      const timer = setTimeout(() => { cleanup(); reject(new Error('Não foi possível verificar o MP4 gerado.')); }, 15000);
      const cleanup = () => { clearTimeout(timer); video.removeAttribute('src'); video.load(); };
      video.preload = 'metadata';
      video.onloadedmetadata = () => {
        const valid = video.videoWidth > 0 && video.videoHeight > 0 && video.duration > 0;
        const inTime = !expectedMs || Math.abs(video.duration * 1000 - expectedMs) <= 150;
        video.onloadedmetadata = null; video.onerror = null; cleanup();
        if (!valid) reject(new Error('O MP4 gerado não contém um vídeo reproduzível.'));
        else if (!inTime) reject(new Error('O gravador do navegador alterou a duração do vídeo. Tente usar o Chrome atualizado.'));
        else resolve();
      };
      video.onerror = () => { video.onerror = null; cleanup(); reject(new Error('O navegador não conseguiu abrir o MP4 gerado.')); };
      video.src = url;
    });
  } finally { URL.revokeObjectURL(url); }
}

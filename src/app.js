import {parseSrt, translationUnits, createSubtitleReader, glossFromPayload} from './srt.js';
import {LibrasPlayer, FPS} from './player.js';
import {createEncoder, validateMp4} from './encoder.js';

const upload = document.querySelector('#btn-upload');
const download = document.querySelector('#btn-download');
const input = document.querySelector('#srt-input');
const status = document.querySelector('#status');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const player = new LibrasPlayer();
const translated = new Map(), prepared = new Map();
let generatedUrl, busy = false, wakeLock;

async function translate(text) {
  if (translated.has(text)) return translated.get(text);
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await pause(1200 * attempt);
    try {
      const response = await fetch('/api/translate', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({text}), signal: AbortSignal.timeout(55000)
      });
      const raw = await response.text();
      let payload;
      try { payload = JSON.parse(raw); } catch { throw new Error('O tradutor não está ativo. Confira se a Cloudflare publicou a pasta functions.'); }
      if (!response.ok) throw new Error(payload.error || `Falha no tradutor: HTTP ${response.status}.`);
      const gloss = glossFromPayload(payload);
      translated.set(text, gloss);
      return gloss;
    } catch (error) { lastError = error; }
  }
  throw lastError;
}

async function warmBundles(gloss) {
  const signs = [...new Set(gloss.split(/\s+/))];
  let cursor = 0;
  await Promise.all(Array.from({length: Math.min(4, signs.length)}, async () => {
    while (cursor < signs.length) {
      const sign = signs[cursor++];
      if (prepared.has(sign)) continue;
      if (sign.length === 1 || /^\[(PONTO|EXCLAMAÇÃO|INTERROGAÇÃO)\]$/.test(sign)) { prepared.set(sign, true); continue; }
      const response = await fetch(`/api/bundles/${encodeURIComponent(sign)}`, {signal: AbortSignal.timeout(55000)});
      // Termos sem sinal próprio são soletrados pelo player original.
      if (response.status === 404) { prepared.set(sign, false); continue; }
      if (!response.ok) throw new Error(`Não foi possível carregar o sinal ${sign}. O dicionário do VLibras pode estar temporariamente indisponível.`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (String.fromCharCode(...bytes.slice(0, 7)) !== 'UnityFS') throw new Error(`O sinal ${sign} chegou em um formato inválido.`);
      prepared.set(sign, true);
    }
  }));
}

async function textFromFile(file) {
  const bytes = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', {fatal: true}).decode(bytes); }
  catch { return new TextDecoder('windows-1252').decode(bytes); }
}

upload.addEventListener('click', () => { if (!busy) { input.value = ''; input.click(); } });
input.addEventListener('change', async () => {
  const file = input.files?.[0];
  if (!file || busy) return;
  busy = true; upload.disabled = true; status.hidden = true;
  let encoder;
  try {
    if (file.size > 8 * 1024 * 1024) throw new Error('Envie um SRT com até 8 MB.');
    const cues = parseSrt(await textFromFile(file));
    const units = translationUnits(cues);
    try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* geração ainda funciona sem Wake Lock */ }
    upload.textContent = 'Preparando MP4…';
    encoder = await createEncoder();
    await player.load(percent => { upload.textContent = `Carregando intérprete… ${percent}%`; });
    const idle = await player.still();
    const readSubtitle = createSubtitleReader(cues);
    const caption = () => readSubtitle(encoder.frameIndex * 1000 / FPS);
    for (let i = 0; i < units.length; i++) {
      const unit = units[i];
      upload.textContent = `Traduzindo… ${i + 1}/${units.length}`;
      encoder.pause?.();
      const gloss = await translate(unit.text);
      await warmBundles(gloss);
      upload.textContent = `Sinalizando… ${i + 1}/${units.length}`;
      const frames = await player.capture(gloss);
      const startFrame = Math.ceil(unit.startMs * FPS / 1000);
      const endFrame = Math.ceil(unit.endMs * FPS / 1000);
      upload.textContent = `Gerando vídeo… ${Math.round(i / units.length * 100)}%`;
      while (encoder.frameIndex < startFrame) await encoder.push(idle, caption());
      const count = Math.max(1, endFrame - startFrame);
      // Tempos absolutos: lacunas não somem e arredondamentos não se acumulam.
      // Cada frase inteira é reamostrada para caber na janela definida pelo SRT.
      while (encoder.frameIndex < endFrame) {
        const index = Math.min(frames.length - 1, Math.floor((encoder.frameIndex - startFrame) / count * frames.length));
        await encoder.push(frames[Math.max(0, index)], caption());
      }
      frames.length = 0;
      encoder.pause?.();
    }
    upload.textContent = 'Finalizando MP4…';
    const blob = await encoder.finish(); encoder = null;
    await validateMp4(blob, units.at(-1).endMs);
    if (generatedUrl) URL.revokeObjectURL(generatedUrl);
    generatedUrl = URL.createObjectURL(blob);
    download.href = generatedUrl;
    download.hidden = false; upload.hidden = true;
    console.info('[LibrasNice] MP4 pronto', {bytes: blob.size, captions: cues.length});
  } catch (error) {
    console.error('[LibrasNice]', error);
    encoder?.abort();
    upload.textContent = 'Enviar SRT'; upload.disabled = false;
    status.textContent = error.message || 'Falha ao gerar o vídeo. Tente novamente.';
    status.hidden = false;
  } finally {
    busy = false;
    try { await wakeLock?.release(); } catch { /* já liberado pelo navegador */ }
    wakeLock = null;
  }
});

window.addEventListener('beforeunload', event => { if (busy) { event.preventDefault(); event.returnValue = ''; } });

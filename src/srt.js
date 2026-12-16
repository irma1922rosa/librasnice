export function parseTime(value) {
  const m = /^(\d{1,3}):([0-5]\d):([0-5]\d)[,.](\d{1,3})(?:\s+.*)?$/.exec(value.trim());
  if (!m) throw new Error(`Tempo inválido no SRT: ${value.trim()}`);
  return (Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000 + Number(m[4].padEnd(3, '0'));
}

function plainText(text) {
  return text.replace(/<[^>]*>/g, '').replace(/\{\\[^}]*\}/g, '')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ').trim();
}

export function parseSrt(text) {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const cues = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].includes('-->')) continue;
    const [a, b] = lines[i].split('-->');
    const startMs = parseTime(a), endMs = parseTime(b);
    if (endMs <= startMs) throw new Error(`A legenda ${cues.length + 1} termina antes de começar.`);
    const content = [];
    while (i + 1 < lines.length && lines[i + 1].trim() && !lines[i + 1].includes('-->')) {
      if (/^\d+$/.test(lines[i + 1].trim()) && lines[i + 2]?.includes('-->')) break;
      content.push(lines[++i]);
    }
    const caption = plainText(content.join(' '));
    if (caption) cues.push({startMs, endMs, text: caption});
  }
  cues.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  if (!cues.length) throw new Error('O arquivo não contém legendas SRT válidas.');
  if (cues.length > 20000) throw new Error('Use um SRT com até 20.000 legendas por vídeo.');
  return cues;
}

// A tradução considera pequenas frases quando o SRT foi dividido por palavra.
// Os tempos e o texto de cada legenda continuam sendo usados na composição final.
export function translationUnits(cues) {
  const units = [];
  for (const cue of cues) {
    const last = units.at(-1);
    const short = cue.text.split(/\s+/).length <= 2;
    const overlaps = last && cue.startMs < last.endMs;
    const joinWords = last && last.short && short && cue.startMs - last.endMs <= 350 &&
      cue.endMs - last.startMs <= 8000 && last.text.length + cue.text.length < 150 && !/[.!?]["']?$/.test(last.text);
    if (overlaps || joinWords) {
      last.endMs = Math.max(last.endMs, cue.endMs);
      last.text += ' ' + cue.text;
      last.short = last.short && short;
    } else units.push({...cue, short});
  }
  return units;
}

export function subtitleAt(cues, timeMs) {
  return cues.filter(c => c.startMs <= timeMs && timeMs < c.endMs).map(c => c.text).join('\n');
}

export function createSubtitleReader(cues) {
  let cursor = 0, active = [], previousTime = -Infinity;
  return timeMs => {
    if (timeMs < previousTime) { cursor = 0; active = []; }
    while (cursor < cues.length && cues[cursor].startMs <= timeMs) active.push(cues[cursor++]);
    active = active.filter(cue => cue.endMs > timeMs);
    previousTime = timeMs;
    return active.map(cue => cue.text).join('\n');
  };
}

export function glossFromPayload(payload) {
  let value = payload;
  if (value && typeof value === 'object') value = value.traducao ?? value.gloss ?? value.translation;
  if (typeof value !== 'string' || !value.trim() || /<\/?(?:html|body|!doctype)/i.test(value)) {
    throw new Error('O serviço do VLibras não devolveu uma tradução válida.');
  }
  // Preserva os identificadores do dicionário, inclusive &, acentos e verbos direcionais.
  return value.normalize('NFC').replace(/\s+/g, ' ').trim();
}

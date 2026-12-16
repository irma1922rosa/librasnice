export const WIDTH = 480, HEIGHT = 854, FPS = 24;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const truth = v => v === true || v === 1 || /^(true|1)$/i.test(String(v));

function jpeg(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Falha ao capturar o intérprete.')), 'image/jpeg', .86));
}

export class LibrasPlayer {
  constructor() {
    this.listeners = new Set();
    this.ready = false;
    this.state = {playing: false, paused: false, loading: false, interval: false};
    this.glossProgress = null;
    window.onLoadPlayer = () => { this.ready = true; };
    window.onPlayingStateChange = (playing, paused, interval, loading, repeatable) => {
      this.state = {playing: truth(playing), paused: truth(paused), interval: truth(interval), loading: truth(loading), repeatable: truth(repeatable)};
      this.emit('state', this.state);
    };
    window.CounterGloss = (counter, total) => {
      this.glossProgress = {counter: Number(counter), total: Number(total)};
      this.emit('progress', this.glossProgress);
    };
    window.FinishWelcome = () => {};
    window.GetAvatar = () => {};
    window.updateProgress = () => {};
  }

  emit(kind, value) { for (const listener of this.listeners) listener(kind, value); }
  send(method, value, object = 'PlayerManager') {
    if (!this.instance) throw new Error('O intérprete não foi iniciado.');
    if (value === undefined) this.instance.SendMessage(object, method);
    else this.instance.SendMessage(object, method, value);
  }

  async load(onProgress = () => {}) {
    if (this.canvas) return;
    if (!globalThis.UnityLoader) throw new Error('Não foi possível carregar o player do VLibras. Atualize a página.');
    let loadError;
    this.instance = UnityLoader.instantiate('unity-container', './final/Build/10-08-2026 [SEM TRANSPARENCIA].json', {
      onProgress: (_instance, value) => onProgress(Math.round(value * 100)),
      onError: error => { loadError = new Error(String(error)); },
      Module: {onAbort: reason => { loadError = new Error(`O player foi interrompido: ${reason}`); }}
    });
    const deadline = performance.now() + 120000;
    while (!this.ready) {
      if (loadError) throw loadError;
      if (performance.now() > deadline) throw new Error('O VLibras não iniciou. Recarregue a página e confira a conexão.');
      await pause(100);
    }
    // Mesmo domínio: tradução e animações passam pelas Pages Functions.
    this.send('setBaseUrl', new URL('/api/bundles/', location.href).href);
    this.send('setSubtitlesState', 0);
    this.send('setSlider', 1);
    this.canvas = document.querySelector('#unity-container canvas');
    if (!this.canvas) throw new Error('O navegador não conseguiu iniciar o WebGL.');
    this.canvas.width = WIDTH;
    this.canvas.height = HEIGHT;
    this.captureCanvas = document.createElement('canvas');
    this.captureCanvas.width = WIDTH;
    this.captureCanvas.height = HEIGHT;
    this.captureContext = this.captureCanvas.getContext('2d');
    if (!this.captureContext) throw new Error('Não foi possível capturar o WebGL.');
    // onLoadPlayer precede a primeira pintura em alguns aparelhos. Não guardar
    // uma imagem branca para as lacunas do SRT nem para a referência de movimento.
    const probe = document.createElement('canvas'); probe.width = 64; probe.height = 114;
    const context = probe.getContext('2d', {willReadFrequently: true});
    const paintedDeadline = performance.now() + 20000;
    while (true) {
      context.drawImage(this.canvas, 0, 0, 64, 114);
      const pixels = context.getImageData(0, 0, 64, 114).data;
      let colored = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const max = Math.max(pixels[i], pixels[i + 1], pixels[i + 2]);
        const min = Math.min(pixels[i], pixels[i + 1], pixels[i + 2]);
        if (pixels[i + 3] > 100 && max > 80 && max - min > 40) colored++;
      }
      if (colored > 50) break;
      if (performance.now() > paintedDeadline) throw new Error('O WebGL iniciou, mas o intérprete não apareceu. Recarregue a página.');
      await pause(100);
    }
  }

  async still() {
    this.captureContext.drawImage(this.canvas, 0, 0, WIDTH, HEIGHT);
    return jpeg(this.captureCanvas);
  }

  async capture(gloss) {
    if (document.hidden) throw new Error('Mantenha esta aba aberta e a tela ligada durante a geração.');
    this.send('stopAll');
    await pause(100);
    this.glossProgress = null;
    const frames = [], pending = new Set();
    const probe = document.createElement('canvas');
    probe.width = 80; probe.height = 142;
    const ctx = probe.getContext('2d', {willReadFrequently: true});
    let reference, maxChanged = 0, started = false, sawProgress = false;
    let ended = false, raf = 0, endTimer, startTimer, durationTimer;
    let lastShot = -Infinity, lastState = this.state, failure;
    const inFlight = [];

    const snap = () => {
      this.captureContext.drawImage(this.canvas, 0, 0, WIDTH, HEIGHT);
      ctx.drawImage(this.captureCanvas, 0, 0, 80, 142);
      // Só peito/braços: piscar os olhos não conta como um gesto.
      const pixels = ctx.getImageData(0, 45, 80, 70).data;
      if (!reference) reference = pixels.slice();
      else {
        let changed = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (Math.abs(pixels[i] - reference[i]) + Math.abs(pixels[i + 1] - reference[i + 1]) + Math.abs(pixels[i + 2] - reference[i + 2]) > 75) changed++;
        }
        maxChanged = Math.max(maxChanged, changed);
      }
      if (frames.length >= 1500) throw new Error('Esta frase é longa demais. Divida-a em legendas menores no SRT.');
      const index = frames.length;
      frames.push(null);
      const job = jpeg(this.captureCanvas).then(blob => { frames[index] = blob; }).catch(error => { failure = error; });
      pending.add(job); inFlight.push(job);
      job.finally(() => pending.delete(job));
    };

    let finish, fail;
    const completed = new Promise((resolve, reject) => { finish = resolve; fail = reject; });
    const finishIfStopped = () => {
      if (started && sawProgress && !lastState.playing && !lastState.loading && !lastState.paused) {
        clearTimeout(endTimer);
        endTimer = setTimeout(() => { ended = true; finish(); }, 160);
      }
    };
    const listener = (kind, value) => {
      if (ended) return;
      if (kind === 'progress' && value.total > 0) {
        // Este build mantém isLoading=True durante a frase toda. O contador
        // com total>0 é a confirmação efetiva de que a fila de clips foi carregada.
        started = true;
        clearTimeout(startTimer);
        if (value.counter > 0) sawProgress = true;
      }
      if (kind === 'state') {
        lastState = value;
        if (value.playing && !value.loading && !value.interval) {
          started = true;
          clearTimeout(startTimer); clearTimeout(endTimer);
        }
        if (value.loading || value.playing) clearTimeout(endTimer);
        finishIfStopped();
      }
    };
    const hidden = () => { if (document.hidden) fail(new Error('A geração foi interrompida. Mantenha esta aba aberta e envie o SRT novamente.')); };
    this.listeners.add(listener);
    document.addEventListener('visibilitychange', hidden);
    const tick = now => {
      if (ended) return;
      try {
        if (failure) throw failure;
        if (started && now - lastShot >= 1000 / FPS - 1 && pending.size < 2) {
          snap(); lastShot = now;
        }
      } catch (error) { fail(error); return; }
      raf = requestAnimationFrame(tick);
    };
    try {
      // Uma foto anterior ao movimento também permite verificar letras com pose estática.
      snap();
      startTimer = setTimeout(() => fail(new Error('O intérprete não começou a sinalizar. Confira a conexão com o dicionário do VLibras.')), 60000);
      durationTimer = setTimeout(() => fail(new Error('O VLibras não confirmou o fim desta frase. Envie novamente para tentar outra vez.')), Math.max(90000, gloss.split(/\s+/).length * 8000));
      raf = requestAnimationFrame(tick);
      this.send('playNow', gloss);
      await completed;
      await Promise.all(inFlight);
      if (failure) throw failure;
      if (!started || !sawProgress || frames.length < 3 || maxChanged < 24) {
        throw new Error('O intérprete ficou parado. O vídeo não foi gerado. Tente novamente após conferir a conexão com o VLibras.');
      }
      console.info('[LibrasNice] Frase sinalizada', {gloss, frames: frames.length, movementPixels: maxChanged});
      return frames;
    } finally {
      ended = true;
      cancelAnimationFrame(raf);
      clearTimeout(startTimer); clearTimeout(endTimer); clearTimeout(durationTimer);
      this.listeners.delete(listener);
      document.removeEventListener('visibilitychange', hidden);
      await Promise.allSettled(inFlight);
      this.send('stopAll');
    }
  }
}

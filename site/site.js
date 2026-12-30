/* VELOFF · site. Velocímetro de demonstração, som do motor (Web Audio) e pequenas interações. Sem dependências. */
(() => {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const NS = 'http://www.w3.org/2000/svg';
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const MAX = 200;

  /* ---------- Velocímetro ---------- */
  const svg = $('#gauge');
  const hud = $('#hud');
  const C = 160;
  const R = 132;

  const angleOf = (v) => -135 + (v / MAX) * 270;
  const polar = (deg, r) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return [C + r * Math.cos(a), C + r * Math.sin(a)];
  };
  const make = (tag, attrs, parent) => {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, String(v));
    if (parent) parent.appendChild(el);
    return el;
  };
  const arcPath = (r) => {
    const [x1, y1] = polar(-135, r);
    const [x2, y2] = polar(135, r);
    return `M${x1.toFixed(2)} ${y1.toFixed(2)} A${r} ${r} 0 1 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  };

  const defs = make('defs', {}, svg);
  const grad = make('linearGradient', { id: 'gaugeGrad', x1: 0, y1: 0, x2: 320, y2: 0, gradientUnits: 'userSpaceOnUse' }, defs);
  [['0', '#22e4ff'], ['0.3', '#b6ff3b'], ['0.55', '#ffb020'], ['0.75', '#ff7a1a'], ['1', '#ff3b55']].forEach(([o, c]) => {
    make('stop', { offset: o, 'stop-color': c }, grad);
  });

  make('path', { d: arcPath(R), class: 'g-track', pathLength: 100 }, svg);
  const progress = make('path', { d: arcPath(R), class: 'g-prog', pathLength: 100, stroke: 'url(#gaugeGrad)' }, svg);

  const ticks = make('g', {}, svg);
  for (let v = 0; v <= MAX; v += 5) {
    const major = v % 20 === 0;
    const mid = v % 10 === 0;
    const deg = angleOf(v);
    const [x1, y1] = polar(deg, R - 8);
    const [x2, y2] = polar(deg, R - (major ? 24 : mid ? 15 : 11));
    make('line', { x1, y1, x2, y2, class: major ? 'g-tick major' : 'g-tick' }, ticks);
  }
  for (let v = 0; v <= MAX; v += 20) {
    const [x, y] = polar(angleOf(v), R - 44);
    const t = make('text', { x, y, class: 'g-num', 'text-anchor': 'middle', 'dominant-baseline': 'central' }, svg);
    t.textContent = String(v);
  }

  const needle = make('g', { class: 'g-needle' }, svg);
  make('line', { x1: C, y1: C + 12, x2: C, y2: C - R + 26 }, needle);
  make('circle', { cx: C, cy: C, r: 11, class: 'g-hub' }, svg);

  const kmhEl = $('#kmh');
  const tripBar = $('#tripBar');
  const streamKmh = $('#streamKmh');
  const speedRange = $('#speedRange');
  const holdBtn = $('#holdBtn');

  let target = 0;
  let shown = 0;
  let holding = false;
  let trip = 0;
  let overLimit = false;
  let sweepTimers = [];

  const setTarget = (v) => {
    target = Math.max(0, Math.min(MAX, v));
  };
  const cancelSweep = () => {
    sweepTimers.forEach(clearTimeout);
    sweepTimers = [];
  };

  const accentFor = (v) => {
    if (v < 60) return '#b6ff3b';
    if (v < 100) return '#ffb020';
    if (v < 140) return '#ff7a1a';
    return '#ff3b55';
  };

  /* ---------- Som do motor (Web Audio, sintetizado; liga só com clique) ---------- */
  let audioCtx = null;
  let engine = null;
  let soundOn = false;
  const engineBtn = $('#engineBtn');

  const ensureCtx = () => {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  };

  const engineStart = () => {
    const ctx = ensureCtx();
    if (!ctx || engine) return;
    const saw = ctx.createOscillator();
    const square = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    saw.type = 'sawtooth';
    square.type = 'square';
    square.detune.value = 7;
    filter.type = 'lowpass';
    filter.Q.value = 5;
    gain.gain.value = 0;
    saw.connect(filter);
    square.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    saw.start();
    square.start();
    engine = { saw, square, filter, gain };
  };

  const engineUpdate = (v) => {
    if (!engine || !audioCtx) return;
    const t = audioCtx.currentTime;
    const f = 34 + v * 0.62;
    engine.saw.frequency.setTargetAtTime(f, t, 0.09);
    engine.square.frequency.setTargetAtTime(f * 0.5, t, 0.09);
    engine.filter.frequency.setTargetAtTime(320 + v * 7, t, 0.12);
    engine.gain.gain.setTargetAtTime(0.025 + (Math.min(v, MAX) / MAX) * 0.085, t, 0.12);
  };

  const engineStop = () => {
    if (!engine) return;
    const e = engine;
    engine = null;
    const t = audioCtx.currentTime;
    e.gain.gain.setTargetAtTime(0, t, 0.05);
    setTimeout(() => {
      try { e.saw.stop(); e.square.stop(); } catch { /* ignore */ }
    }, 420);
  };

  const beep = (freq = 880, dur = 0.2) => {
    if (!soundOn || !audioCtx) return;
    const t = audioCtx.currentTime;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.08, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(audioCtx.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  };

  const setSound = (on) => {
    soundOn = on;
    engineBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    engineBtn.textContent = on ? 'Desligar som do motor' : 'Ligar som do motor';
    if (on) engineStart();
    else engineStop();
  };

  engineBtn.addEventListener('click', () => setSound(!soundOn));

  /* ---------- Render ---------- */
  const render = (v) => {
    const pct = v / MAX;
    needle.style.transform = `rotate(${angleOf(v)}deg)`;
    progress.style.strokeDashoffset = String(100 - pct * 100);
    kmhEl.textContent = String(Math.round(v));
    if (streamKmh) streamKmh.textContent = String(Math.round(v));
    hud.style.setProperty('--accent', accentFor(v));

    if (v > 0.5) {
      trip = (trip + v * 0.00018) % 100;
      tripBar.style.width = `${trip.toFixed(2)}%`;
    }

    if (!overLimit && v >= 80) {
      overLimit = true;
      beep(988, 0.22);
    } else if (overLimit && v < 76) {
      overLimit = false;
    }
    engineUpdate(v);
  };

  const loop = () => {
    if (holding) setTarget(target + 1.3);
    shown += (target - shown) * 0.12;
    if (Math.abs(target - shown) < 0.05) shown = target;
    if (document.activeElement !== speedRange) speedRange.value = String(Math.round(target));
    render(shown);
    requestAnimationFrame(loop);
  };

  speedRange.addEventListener('input', () => {
    cancelSweep();
    setTarget(Number(speedRange.value));
  });

  // Segure para acelerar; ao soltar, o carro mantém a velocidade.
  const startHold = (e) => {
    e.preventDefault();
    cancelSweep();
    holding = true;
    try { holdBtn.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  };
  const endHold = () => { holding = false; };
  holdBtn.addEventListener('pointerdown', startHold);
  holdBtn.addEventListener('pointerup', endHold);
  holdBtn.addEventListener('pointercancel', endHold);
  holdBtn.addEventListener('lostpointercapture', endHold);
  holdBtn.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); holding = true; }
  });
  holdBtn.addEventListener('keyup', (e) => {
    if (e.key === 'Enter' || e.key === ' ') holding = false;
  });

  // Abertura: o ponteiro varre a escala uma vez e volta.
  if (!reduceMotion) {
    sweepTimers = [
      setTimeout(() => setTarget(150), 700),
      setTimeout(() => setTarget(40), 2300),
      setTimeout(() => setTarget(0), 2900),
    ];
  }
  requestAnimationFrame(loop);

  /* ---------- Transmissão: cronômetro da prévia ---------- */
  const timerEl = $('#streamTimer');
  let secs = 0;
  setInterval(() => {
    secs += 1;
    const m = String(Math.floor(secs / 60)).padStart(2, '0');
    const s = String(secs % 60).padStart(2, '0');
    timerEl.textContent = `${m}:${s}`;
  }, 1000);

  /* ---------- Sem internet (simulação) ---------- */
  const offToggle = $('#offlineToggle');
  const netPanel = $('#netPanel');
  const queueCount = $('#queueCount');
  offToggle.addEventListener('change', () => {
    const off = offToggle.checked;
    offToggle.setAttribute('aria-checked', off ? 'true' : 'false');
    netPanel.classList.toggle('is-offline', off);
    queueCount.textContent = off ? '3' : '0';
  });

  /* ---------- Emergência: dois toques na arte ---------- */
  const emerg = $('#emergArt');
  let lastTap = 0;
  let tapCount = 0;
  const toggleEmerg = () => {
    const live = !emerg.classList.contains('is-live');
    emerg.classList.toggle('is-live', live);
    emerg.setAttribute('aria-pressed', live ? 'true' : 'false');
  };
  const tap = () => {
    const now = Date.now();
    tapCount = now - lastTap < 450 ? tapCount + 1 : 1;
    lastTap = now;
    if (tapCount === 2) {
      tapCount = 0;
      toggleEmerg();
    }
  };
  emerg.addEventListener('click', tap);
  emerg.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleEmerg(); }
  });

  /* ---------- Passos: a linha se desenha uma vez ao chegar ---------- */
  const steps = $('#steps');
  if ('IntersectionObserver' in window && steps) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) {
          steps.classList.add('drawn');
          io.disconnect();
        }
      });
    }, { threshold: 0.35 });
    io.observe(steps);
  } else if (steps) {
    steps.classList.add('drawn');
  }

  /* ---------- Menu no celular ---------- */
  const menuBtn = $('#menuBtn');
  const setMenu = (open) => {
    document.body.classList.toggle('menu-open', open);
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    menuBtn.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
  };
  menuBtn.addEventListener('click', () => setMenu(!document.body.classList.contains('menu-open')));
  document.querySelectorAll('.nav-links a').forEach((a) => a.addEventListener('click', () => setMenu(false)));

  /* ---------- Instalar no computador ---------- */
  // O navegador só oferece a instalação com o service worker controlando a página (escopo /veloff/).
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('../sw.js').catch(() => {});
    });
  }
  const installBtn = $('#installBtn');
  const installState = $('#installState');
  let deferredPrompt = null;
  const showInstall = () => { installBtn.hidden = false; };
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    showInstall();
  });
  installBtn.addEventListener('click', async () => {
    if (!deferredPrompt) {
      installState.textContent = 'Use o ícone de instalar na barra de endereço do navegador.';
      return;
    }
    deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice.catch(() => null);
    deferredPrompt = null;
    if (choice && choice.outcome === 'accepted') {
      installState.textContent = 'Pronto: o VELOFF foi para a área de trabalho.';
      installBtn.hidden = true;
    } else {
      installState.textContent = 'Instalação cancelada. Você pode tentar de novo quando quiser.';
    }
  });
  window.addEventListener('appinstalled', () => {
    installBtn.hidden = true;
    installState.textContent = 'VELOFF instalado.';
  });

  /* ---------- Pausar animações ---------- */
  const fxBtn = $('#fxBtn');
  fxBtn.addEventListener('click', () => {
    const paused = document.body.classList.toggle('fx-paused');
    fxBtn.setAttribute('aria-pressed', paused ? 'true' : 'false');
    fxBtn.textContent = paused ? 'Retomar animações' : 'Pausar animações';
  });

  /* ---------- Banner: entra quando aparece na tela ---------- */
  const banner = $('.banner');
  if (banner) {
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            banner.classList.add('is-in');
            io.disconnect();
          }
        }
      }, { threshold: 0.2 });
      io.observe(banner);
    } else {
      banner.classList.add('is-in');
    }
  }

  /* ---------- Velocidade no suporte do celular (só roda enquanto está na tela) ---------- */
  const driveVal = $('#driveVal');
  const driveBar = $('#driveBar');
  const roadEl = $('.road');
  if (driveVal && driveBar) {
    const MAX_KMH = 120;
    const show = (kmh) => {
      driveVal.textContent = String(Math.round(kmh));
      driveBar.style.width = `${Math.min(100, (kmh / MAX_KMH) * 100)}%`;
      // Quanto mais rápido, mais depressa a estrada passa.
      if (roadEl) roadEl.style.setProperty('--road-dur', `${Math.max(0.25, 2.2 - kmh / 60).toFixed(2)}s`);
    };
    // Perfil de condução: acelera, cruza, freia e acelera de novo.
    const kmhAt = (t) => Math.max(0, 72 + 34 * Math.sin(t / 2.6) + 9 * Math.sin(t / 0.8));
    if (reduceMotion) {
      show(80);
    } else {
      const row = driveVal.closest('.banner-row');
      const t0 = performance.now();
      let visible = false;
      let raf = 0;
      const tick = (now) => {
        raf = 0;
        if (!visible) return;
        if (!document.body.classList.contains('fx-paused')) show(kmhAt((now - t0) / 1000));
        raf = requestAnimationFrame(tick);
      };
      new IntersectionObserver((entries) => {
        visible = entries.some((e) => e.isIntersecting);
        if (visible && !raf) raf = requestAnimationFrame(tick);
      }, { threshold: 0.1 }).observe(row);
    }
  }
})();

// Voz: grava pelo microfone e desenha a curva de tom (F0) para comparar com o tom
// certo. A análise acontece toda aqui no navegador; o áudio não sai do computador.

const HOP = 0.01; // uma medida a cada 10 ms

/** Curva de tom de um áudio: [{ t, hz }], hz null onde não há voz. */
export function contorno(samples, sr) {
  // ~12 kHz bastam para a voz e deixam a conta leve
  const k = Math.max(1, Math.round(sr / 12000));
  const n = Math.floor(samples.length / k);
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < k; j++) s += samples[i * k + j];
    x[i] = s / k;
  }
  const fs = sr / k;
  const W = Math.round(fs * 0.04);
  const hop = Math.round(fs * HOP);
  const lo = Math.floor(fs / 420);
  const hi = Math.ceil(fs / 70);
  const quadros = [];
  let pico = 0;
  for (let p = 0; p + W + hi < n; p += hop) {
    let e = 0;
    for (let i = 0; i < W; i++) e += x[p + i] * x[p + i];
    e = Math.sqrt(e / W);
    pico = Math.max(pico, e);
    quadros.push({ p, e });
  }
  const out = quadros.map(({ p, e }) => {
    const t = p / fs;
    if (e < pico * 0.12 || e < 0.004) return { t, hz: null };
    // autocorrelação normalizada; a primeira crista perto da máxima evita errar a oitava
    const c = new Float32Array(hi + 2);
    let melhor = 0;
    for (let lag = lo; lag <= hi + 1; lag++) {
      let ab = 0;
      let aa = 0;
      let bb = 0;
      for (let i = 0; i < W; i++) {
        const a = x[p + i];
        const b = x[p + i + lag];
        ab += a * b;
        aa += a * a;
        bb += b * b;
      }
      c[lag] = ab / Math.sqrt(aa * bb + 1e-12);
      if (c[lag] > melhor) melhor = c[lag];
    }
    if (melhor < 0.6) return { t, hz: null };
    for (let lag = lo + 1; lag <= hi; lag++) {
      if (c[lag] >= melhor * 0.92 && c[lag] >= c[lag - 1] && c[lag] >= c[lag + 1]) {
        const d = c[lag - 1] - 2 * c[lag] + c[lag + 1];
        const fino = d ? (0.5 * (c[lag - 1] - c[lag + 1])) / d : 0;
        return { t, hz: fs / (lag + fino) };
      }
    }
    return { t, hz: null };
  });
  // mediana de 5: tira estalos sem mudar a forma
  return out.map((q, i) => {
    if (q.hz == null) return q;
    const viz = out.slice(Math.max(0, i - 2), i + 3).map((v) => v.hz).filter(Boolean).sort((a, b) => a - b);
    return viz.length < 2 ? { t: q.t, hz: null } : { t: q.t, hz: viz[Math.floor(viz.length / 2)] };
  });
}

/** O maior trecho com voz (tolera falhas de até 60 ms), em semitons. */
export function trechoDeVoz(curva) {
  let melhor = [];
  let atual = [];
  let falha = 0;
  for (const q of curva) {
    if (q.hz) {
      atual.push({ t: q.t, st: 12 * Math.log2(q.hz / 100) });
      falha = 0;
    } else if (atual.length && ++falha > 6) {
      if (atual.length > melhor.length) melhor = atual;
      atual = [];
      falha = 0;
    }
  }
  if (atual.length > melhor.length) melhor = atual;
  if (melhor.length < 12) return null; // menos de 120 ms não dá para julgar
  // as pontas têm ruído de ataque e de fim de fôlego
  const corte = Math.max(1, Math.floor(melhor.length * 0.06));
  return melhor.slice(corte, melhor.length - corte);
}

const amostrar = (trecho, n = 24) =>
  Array.from({ length: n }, (_, i) => {
    const p = (i / (n - 1)) * (trecho.length - 1);
    const a = Math.floor(p);
    const b = Math.min(trecho.length - 1, a + 1);
    return trecho[a].st + (trecho[b].st - trecho[a].st) * (p - a);
  });

// Forma de cada tom na escala de 1 (grave) a 5 (agudo).
const FORMAS = { 1: [5, 5, 5], 2: [3, 3.4, 5], 3: [2.4, 1, 2.6], 4: [5, 3.6, 1] };
export const forma = (tom, n = 24) => {
  const f = FORMAS[tom] || [3, 2.6, 2];
  return Array.from({ length: n }, (_, i) => {
    const u = i / (n - 1);
    // curva suave que passa pelos três pontos
    return f[0] * (1 - u) * (1 - 2 * u) + f[1] * 4 * u * (1 - u) + f[2] * u * (2 * u - 1);
  });
};

/**
 * Compara a fala com os quatro tons. `voz` é a faixa da pessoa em semitons
 * ({ min, max }), aprendida nas gravações anteriores; sem ela, vale a forma.
 */
export function julgarTom(trecho, voz) {
  const s = amostrar(trecho);
  const n = s.length;
  const media = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const ini = media(s.slice(0, 5));
  const fim = media(s.slice(-5));
  const meio = Math.min(...s.slice(4, n - 4));
  const sobe = fim - ini;
  const vale = Math.min(ini, fim) - meio;
  const amp = Math.max(...s) - Math.min(...s);
  const faixa = voz && voz.max - voz.min >= 5 ? voz : null;
  const altura = faixa ? (media(s) - faixa.min) / (faixa.max - faixa.min) : null; // 0 grave … 1 agudo
  const nota = {
    1: -Math.abs(sobe) * 1.1 - amp * 0.55 + 2.6 + (altura == null ? 0 : (altura - 0.6) * 2.5),
    2: sobe * 0.9 - Math.max(0, vale - 1.2) * 1.4,
    3: vale * 1.9 - Math.max(0, sobe - 4) * 0.5 - Math.max(0, -sobe - 4) * 0.4 + (altura == null ? 0 : (0.45 - altura) * 3),
    4: -sobe * 0.9 - Math.max(0, vale) * 1.2
  };
  const tom = Number(Object.keys(nota).sort((a, b) => nota[b] - nota[a])[0]);
  // curva na escala 1–5, para desenhar por cima do modelo
  const min = faixa ? faixa.min : Math.min(...s) - Math.max(0, (6 - amp) / 2);
  const max = faixa ? faixa.max : Math.max(...s) + Math.max(0, (6 - amp) / 2);
  return { tom, sobe, vale, amp, curva: s.map((v) => Math.min(5.3, Math.max(0.7, 1 + (4 * (v - min)) / Math.max(1, max - min)))) };
}

/** Faixa de voz que se ajusta a cada gravação (guardada no navegador). */
const CHAVE = 'idl-voz';
export function lerVoz() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE) || 'null');
  } catch {
    return null;
  }
}
export function aprenderVoz(trecho) {
  const st = trecho.map((x) => x.st).sort((a, b) => a - b);
  const p = (q) => st[Math.floor(q * (st.length - 1))];
  const v = lerVoz();
  const nova = v ? { min: Math.min(v.min + 0.05, p(0.05)), max: Math.max(v.max - 0.05, p(0.95)), n: v.n + 1 } : { min: p(0.05), max: p(0.95), n: 1 };
  try {
    localStorage.setItem(CHAVE, JSON.stringify(nova));
  } catch {
    /* sem armazenamento */
  }
  return nova.n >= 4 ? nova : null; // só confia depois de algumas gravações
}

export const temMicrofone = () => Boolean(typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

/** Grava até `ms`; devolve { parar, fim } — fim resolve com { url, samples, sr }. */
export async function gravar(ms = 2500, onNivel) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const an = ctx.createAnalyser();
  an.fftSize = 1024;
  ctx.createMediaStreamSource(stream).connect(an);
  const buf = new Float32Array(an.fftSize);
  let raf = 0;
  const medir = () => {
    an.getFloatTimeDomainData(buf);
    let e = 0;
    for (const v of buf) e += v * v;
    onNivel?.(Math.min(1, Math.sqrt(e / buf.length) * 8));
    raf = requestAnimationFrame(medir);
  };
  medir();
  const rec = new MediaRecorder(stream);
  const partes = [];
  rec.ondataavailable = (e) => e.data.size && partes.push(e.data);
  const fim = new Promise((ok, erro) => {
    rec.onstop = async () => {
      cancelAnimationFrame(raf);
      stream.getTracks().forEach((t) => t.stop());
      try {
        const blob = new Blob(partes, { type: rec.mimeType });
        const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
        ok({ url: URL.createObjectURL(blob), samples: audio.getChannelData(0), sr: audio.sampleRate });
      } catch {
        erro(new Error('Não consegui ler a gravação.'));
      } finally {
        ctx.close();
      }
    };
  });
  rec.start();
  const parar = () => rec.state !== 'inactive' && rec.stop();
  setTimeout(parar, ms);
  return { parar, fim };
}

/** Reconhecimento de fala do navegador (Chrome e Safari mandam o áudio ao serviço deles). */
const Rec = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
export const temReconhecimento = () => Boolean(Rec);
export function reconhecer(alvo) {
  return new Promise((ok, erro) => {
    const r = new Rec();
    r.lang = 'zh-CN';
    r.maxAlternatives = 5;
    r.interimResults = false;
    let texto = null;
    r.onresult = (e) => {
      const alt = [...e.results[0]].map((a) => a.transcript);
      // entre as hipóteses, fica a mais parecida com o que era para dizer
      texto = alt.sort((a, b) => semelhanca(alvo, b) - semelhanca(alvo, a))[0];
    };
    r.onerror = (e) => erro(new Error(e.error === 'not-allowed' ? 'O navegador não liberou o microfone.' : e.error === 'no-speech' ? 'Não ouvi nada. Tente de novo.' : 'O reconhecimento de fala falhou agora.'));
    r.onend = () => (texto == null ? erro(new Error('Não ouvi nada. Tente de novo.')) : ok(texto));
    r.start();
  });
}

const soHanzi = (t) => [...String(t || '')].filter((c) => /\p{Script=Han}/u.test(c));
/** 0 a 1: quanto do alvo foi dito, na ordem (maior subsequência comum). */
export function semelhanca(alvo, dito) {
  const a = soHanzi(alvo);
  const b = soHanzi(dito);
  if (!a.length) return 0;
  return ditos(a, b).filter(Boolean).length / a.length;
}
/** Para cada caractere do alvo, se ele foi dito. */
export function ditos(alvo, dito) {
  const a = Array.isArray(alvo) ? alvo : soHanzi(alvo);
  const b = Array.isArray(dito) ? dito : soHanzi(dito);
  const m = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) m[i][j] = a[i] === b[j] ? m[i + 1][j + 1] + 1 : Math.max(m[i + 1][j], m[i][j + 1]);
  const out = a.map(() => false);
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) {
      out[i] = true;
      i++;
      j++;
    } else if (m[i + 1][j] >= m[i][j + 1]) i++;
    else j++;
  }
  return out;
}

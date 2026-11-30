// FSRS-5 (Free Spaced Repetition Scheduler, o algoritmo atual do Anki), com os
// pesos padrão publicados. Calcula quando cada cartão volta para a retenção ficar
// em ~90%. Notas: 1 = errei, 2 = difícil, 3 = bom, 4 = fácil.
//
// Estado do cartão: { state, stability, difficulty, reps, lapses, due, last_review }
// state: 0 novo, 1 aprendendo, 2 revisão, 3 reaprendendo.

const W = [
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925,
  1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621
];
const DECAY = -0.5;
const FACTOR = 19 / 81;
export const RETENTION = 0.9;
const MAX_DAYS = 365;
const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

const clampD = (d) => Math.min(10, Math.max(1, d));
const initS = (g) => Math.max(W[g - 1], 0.1);
const initD = (g) => clampD(W[4] - Math.exp(W[5] * (g - 1)) + 1);

export const retrievability = (elapsedDays, s) => Math.pow(1 + (FACTOR * elapsedDays) / s, DECAY);
const intervalDays = (s) => Math.min(MAX_DAYS, Math.max(1, Math.round((s / FACTOR) * (Math.pow(RETENTION, 1 / DECAY) - 1))));

function nextD(d, g) {
  const delta = -W[6] * (g - 3);
  const linear = d + (delta * (10 - d)) / 9;
  return clampD(W[7] * initD(4) + (1 - W[7]) * linear);
}
function recallS(d, s, r, g) {
  const hard = g === 2 ? W[15] : 1;
  const easy = g === 4 ? W[16] : 1;
  return s * (Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * hard * easy + 1);
}
function forgetS(d, s, r) {
  return Math.min(s, W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r)));
}
const shortTermS = (s, g) => s * Math.exp(W[17] * (g - 3 + W[18]));

/** Devolve o novo estado do cartão depois de uma resposta. */
export function schedule(card, grade, now = new Date()) {
  const g = Math.min(4, Math.max(1, Math.round(Number(grade) || 1)));
  const t = now.getTime();
  const c = {
    state: Number(card.state) || 0,
    stability: Number(card.stability) || 0,
    difficulty: Number(card.difficulty) || 0,
    reps: Number(card.reps) || 0,
    lapses: Number(card.lapses) || 0
  };
  let { state, stability: s, difficulty: d } = c;
  const last = card.last_review ? new Date(card.last_review).getTime() : null;
  const elapsed = last ? Math.max(0, (t - last) / DAY) : 0;

  if (state === 0 || !s) {
    s = initS(g);
    d = initD(g);
  } else if (elapsed < 1) {
    // Revisto no mesmo dia (passos de aprendizado): estabilidade de curto prazo.
    s = shortTermS(s, g);
    d = nextD(d, g);
  } else {
    const r = retrievability(elapsed, s);
    s = g === 1 ? forgetS(d, s, r) : recallS(d, s, r, g);
    d = nextD(d, g);
  }

  let due;
  if (g === 1) {
    // Errou: volta ainda nesta sessão.
    state = state === 2 ? 3 : 1;
    due = t + (state === 3 ? 10 : 1) * MIN;
    if (c.state === 2) c.lapses += 1;
  } else if ((state === 0 || state === 1 || state === 3) && g === 2) {
    state = state === 0 ? 1 : state;
    due = t + 6 * MIN;
  } else {
    state = 2;
    due = t + intervalDays(s) * DAY;
  }
  return {
    state,
    stability: Number(s.toFixed(4)),
    difficulty: Number(d.toFixed(4)),
    reps: c.reps + 1,
    lapses: c.lapses,
    due: new Date(due),
    last_review: now
  };
}

/** Texto curto do próximo intervalo de cada nota (para os botões). */
export function preview(card, now = new Date()) {
  const out = {};
  for (const g of [1, 2, 3, 4]) {
    const ms = schedule(card, g, now).due.getTime() - now.getTime();
    out[g] = ms < 60 * MIN ? `${Math.max(1, Math.round(ms / MIN))} min` : ms < DAY ? `${Math.round(ms / (60 * MIN))} h` : `${Math.round(ms / DAY)} d`;
  }
  return out;
}

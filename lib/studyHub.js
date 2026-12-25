// Estudos do Ideal, guardados no sistema (a web do PC é o lugar principal de estudo;
// o iPhone lê e escreve aqui pela chave própria). Tudo de estudo fica neste banco:
// aulas (texto do Hermes), cartões com repetição espaçada (FSRS), tentativas de
// questões reais do ENEM, caderno de erros e redações corrigidas.
import { imagePrompt, startImage, checkImage } from './studyImage.js';
import { q } from './db.js';
import { schedule, preview, retrievability } from './fsrs.js';
import { TOPICS, topicById, curriculum, ENEM_DAY_AREA, AREA_DISCIPLINE } from './studyCurriculum.js';
import { studyAI, StudyError } from './study.js';

export { StudyError };

const TZ = 'America/Sao_Paulo';
const dayKey = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d));
const weekdayIn = (d) => {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' }).format(new Date(d));
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(name);
};
const parse = (s, fallback = null) => {
  try {
    return s ? JSON.parse(s) : fallback;
  } catch {
    return fallback;
  }
};
const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const int = (v, d = 0) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : d);

let ready = null;
export function ensureStudySchema() {
  ready ||= (async () => {
    await q(`CREATE TABLE IF NOT EXISTS ideal_study_image (
      topic_id TEXT NOT NULL,
      idx INT NOT NULL,
      tarefa TEXT,
      status TEXT NOT NULL DEFAULT 'gerando',
      jpeg TEXT,
      erro TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (topic_id, idx)
    )`);
    await q(`CREATE TABLE IF NOT EXISTS ideal_study_lesson (
      topic_id TEXT PRIMARY KEY,
      track TEXT NOT NULL,
      area TEXT,
      title TEXT,
      lesson TEXT,
      quiz TEXT,
      chat TEXT,
      seen TEXT,
      answered INTEGER NOT NULL DEFAULT 0,
      correct INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      completed_at TIMESTAMPTZ
    )`);
    await q(`CREATE TABLE IF NOT EXISTS ideal_study_card (
      id SERIAL PRIMARY KEY,
      kind TEXT NOT NULL,
      ref TEXT NOT NULL UNIQUE,
      topic_id TEXT,
      data TEXT NOT NULL,
      state INTEGER NOT NULL DEFAULT 0,
      stability REAL NOT NULL DEFAULT 0,
      difficulty REAL NOT NULL DEFAULT 0,
      reps INTEGER NOT NULL DEFAULT 0,
      lapses INTEGER NOT NULL DEFAULT 0,
      due TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_review TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
    await q(`CREATE TABLE IF NOT EXISTS ideal_study_log (
      id SERIAL PRIMARY KEY,
      kind TEXT NOT NULL,
      track TEXT NOT NULL,
      area TEXT,
      ref TEXT,
      ok BOOLEAN,
      ms INTEGER NOT NULL DEFAULT 0,
      data TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
    await q(`CREATE TABLE IF NOT EXISTS ideal_study_essay (
      id SERIAL PRIMARY KEY,
      tema TEXT NOT NULL,
      texto TEXT NOT NULL,
      feedback TEXT,
      nota INTEGER,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
    await q(`CREATE TABLE IF NOT EXISTS ideal_study_pref (
      id TEXT PRIMARY KEY,
      data TEXT NOT NULL
    )`);
  })().catch((err) => {
    ready = null;
    throw err;
  });
  return ready;
}

// ---------- leitura ----------

const lessonRow = (r) =>
  r && {
    topic_id: r.topic_id,
    track: r.track,
    area: r.area,
    title: r.title,
    lesson: parse(r.lesson),
    quiz: parse(r.quiz),
    chat: parse(r.chat, []),
    answered: r.answered,
    correct: r.correct,
    created_at: r.created_at,
    completed_at: r.completed_at
  };

// A revisão vence no dia, não na hora: quem estudou ontem à noite já revê hoje de manhã.
// O que foi visto hoje mesmo respeita os minutos (é o "de novo" da própria sessão).
function venceu(c, now = new Date()) {
  if (new Date(c.due) <= now) return true;
  const hoje = dayKey(now);
  return dayKey(c.due) === hoje && !(c.last_review && dayKey(c.last_review) === hoje);
}

// Chance de lembrar agora (0 a 1), pela curva de esquecimento do FSRS.
const forca = (r, now = Date.now()) =>
  r.last_review && r.stability > 0 ? retrievability(Math.max(0, (now - new Date(r.last_review).getTime()) / 86400000), r.stability) : 0;

const cardRow = (r) => ({
  id: r.id,
  kind: r.kind,
  ref: r.ref,
  topic_id: r.topic_id,
  data: parse(r.data, {}),
  state: r.state,
  reps: r.reps,
  lapses: r.lapses,
  due: r.due,
  vence: venceu(r),
  stability: r.stability,
  forca: Number(forca(r).toFixed(3)),
  created_at: r.created_at,
  preview: preview(r)
});

async function getLessonRow(topicId) {
  const { rows } = await q('SELECT * FROM ideal_study_lesson WHERE topic_id = $1', [topicId]);
  return rows[0] || null;
}

async function ensureLessonRow(topic) {
  const found = await getLessonRow(topic.id);
  if (found) return found;
  await q(
    `INSERT INTO ideal_study_lesson (topic_id, track, area, title) VALUES ($1, $2, $3, $4) ON CONFLICT (topic_id) DO NOTHING`,
    [topic.id, topic.track, topic.area, topic.title]
  );
  return getLessonRow(topic.id);
}

function needTopic(id) {
  const t = topicById(String(id || ''));
  if (!t) throw new StudyError('Tema não encontrado.', 404);
  return t;
}

export async function getLesson(topicId) {
  await ensureStudySchema();
  const t = needTopic(topicId);
  return { topic: t, ...(lessonRow(await getLessonRow(t.id)) || {}) };
}

// ---------- estado + plano do dia ----------

function streakOf(days) {
  // days: Set de 'yyyy-mm-dd' com estudo. Conta até hoje (ou ontem, se hoje ainda não estudou).
  let n = 0;
  const d = new Date();
  if (!days.has(dayKey(d))) d.setTime(d.getTime() - 86400000);
  while (days.has(dayKey(d))) {
    n++;
    d.setTime(d.getTime() - 86400000);
  }
  return n;
}

export async function studyState() {
  await ensureStudySchema();
  const now = new Date();
  const [{ rows: lessons }, { rows: cards }, { rows: logs }, { rows: essays }] = await Promise.all([
    q('SELECT topic_id, track, area, title, answered, correct, created_at, completed_at, (lesson IS NOT NULL) AS has_lesson FROM ideal_study_lesson'),
    q('SELECT * FROM ideal_study_card ORDER BY due ASC'),
    q("SELECT kind, track, area, ref, ok, ms, data, created_at FROM ideal_study_log WHERE created_at > now() - interval '120 days' ORDER BY created_at ASC"),
    q('SELECT id, tema, nota, created_at FROM ideal_study_essay ORDER BY created_at DESC LIMIT 20')
  ]);

  const today = dayKey(now);
  const done = new Set(lessons.filter((l) => l.completed_at).map((l) => l.topic_id));
  const due = cards.filter((c) => venceu(c, now));
  const dueOf = (kind) => due.filter((c) => c.kind === kind);

  // Desempenho por área (questões do ENEM, reais e da IA, últimos 120 dias).
  const byArea = {};
  for (const l of logs) {
    if (l.track !== 'enem' || l.ok === null || !['questao', 'simulado', 'erro'].includes(l.kind)) continue;
    const a = (byArea[l.area || '—'] ||= { area: l.area || '—', answered: 0, correct: 0 });
    a.answered++;
    if (l.ok) a.correct++;
  }

  // Minutos e atividade por dia (heatmap das últimas semanas).
  const perDay = {};
  for (const l of logs) {
    const k = dayKey(l.created_at);
    const d = (perDay[k] ||= { day: k, ms: 0, chines: 0, enem: 0 });
    d.ms += l.ms || 0;
    d[l.track === 'chines' ? 'chines' : 'enem']++;
  }
  const todayLogs = logs.filter((l) => dayKey(l.created_at) === today);
  const count = (fn) => todayLogs.filter(fn).length;

  const nextTopic = (track, area) =>
    TOPICS.find((t) => t.track === track && (!area || t.area === area) && !done.has(t.id)) || TOPICS.find((t) => t.track === track && !done.has(t.id)) || null;

  const wd = weekdayIn(now);
  let enemArea = ENEM_DAY_AREA[wd] || null;
  const weekend = !enemArea;
  if (weekend) {
    // Fim de semana: simulado misturado; a aula vai para a área com menos temas feitos.
    const areas = [...new Set(TOPICS.filter((t) => t.track === 'enem').map((t) => t.area))];
    const ratio = (a) => {
      const ts = TOPICS.filter((t) => t.area === a);
      return ts.filter((t) => done.has(t.id)).length / ts.length;
    };
    enemArea = areas.sort((a, b) => ratio(a) - ratio(b))[0];
  }

  const plan = {
    day: today,
    weekday: wd,
    chines: {
      reviewsDue: dueOf('vocab').length,
      reviewsDone: count((l) => l.kind === 'revisao' && l.track === 'chines'),
      lesson: nextTopic('chines'),
      lessonDoneToday: todayLogs.some((l) => l.kind === 'aula' && l.track === 'chines'),
      tonesDone: count((l) => l.kind === 'tons'),
      // Palavras apresentadas hoje (o app traz algumas por dia, fora as da aula).
      newToday: cards.filter((c) => c.kind === 'vocab' && c.reps > 0 && parse(c.data, {}).novo === today).length,
      storyToday: todayLogs.some((l) => l.kind === 'historia' || l.kind === 'conversa')
    },
    enem: {
      area: enemArea,
      weekend,
      discipline: AREA_DISCIPLINE[enemArea] || null,
      errorsDue: dueOf('erro').length,
      errorsDone: count((l) => l.kind === 'erro'),
      cardsDue: dueOf('conceito').length,
      cardsDone: count((l) => l.kind === 'conceito'),
      lesson: nextTopic('enem', enemArea),
      lessonDoneToday: todayLogs.some((l) => l.kind === 'aula' && l.track === 'enem'),
      questionsGoal: weekend ? 30 : enemArea === 'Redação' ? 0 : 10,
      // Nos dias de semana só contam as questões da área do dia.
      questionsDone: count((l) => (l.kind === 'questao' || l.kind === 'simulado') && l.track === 'enem' && (weekend || l.area === enemArea)),
      essayToday: todayLogs.some((l) => l.kind === 'redacao')
    }
  };

  const studyDays = new Set(Object.keys(perDay));
  const { rows: prefRows } = await q("SELECT data FROM ideal_study_pref WHERE id = 'geral'");
  return {
    prefs: { ...PREFS, ...parse(prefRows[0]?.data, {}) },
    memoria: memoria(cards, logs, now),
    dominio: dominio(lessons, cards),
    simulados: simulados(logs),
    curriculum: curriculum(),
    lessons,
    cards: {
      vocab: { total: cards.filter((c) => c.kind === 'vocab').length, due: dueOf('vocab').length, mature: cards.filter((c) => c.kind === 'vocab' && c.stability >= 21).length },
      erro: { total: cards.filter((c) => c.kind === 'erro').length, due: dueOf('erro').length },
      conceito: {
        total: cards.filter((c) => c.kind === 'conceito').length,
        due: dueOf('conceito').length,
        mature: cards.filter((c) => c.kind === 'conceito' && c.stability >= 21).length,
        baralhos: [...new Set(cards.filter((c) => c.ref.startsWith('b:')).map((c) => c.ref.split(':')[1]))]
      }
    },
    due: due.slice(0, 400).map(cardRow),
    plan,
    stats: {
      streak: streakOf(studyDays),
      todayMinutes: Math.round((perDay[today]?.ms || 0) / 60000),
      days: Object.values(perDay).slice(-84),
      byArea: Object.values(byArea),
      lessonsDone: done.size
    },
    essays
  };
}

// ---------- memória, domínio e simulados (contas do estado) ----------

const PREFS = { metaMin: 60, novasPorDia: 6 };
const DAY = 86400000;

/** Previsão de revisões, retenção real e onde estão os erros. */
function memoria(cards, logs, now) {
  const hoje = dayKey(now);
  const previsao = Array.from({ length: 14 }, (_, i) => ({ day: dayKey(now.getTime() + i * DAY), vocab: 0, conceito: 0, erro: 0 }));
  const porDia = new Map(previsao.map((p) => [p.day, p]));
  for (const c of cards) {
    const k = dayKey(c.due);
    const p = k < hoje ? previsao[0] : porDia.get(k);
    if (p && c.kind in p) p[c.kind]++;
  }
  const mes = logs.filter((l) => now - new Date(l.created_at) < 30 * DAY);
  const rev = mes.filter((l) => ['revisao', 'conceito', 'erro'].includes(l.kind) && l.ok !== null);
  const motivos = {};
  for (const c of cards) {
    const m = c.kind === 'erro' && parse(c.data, {}).motivo;
    if (m) motivos[m] = (motivos[m] || 0) + 1;
  }
  // Acerto por grau de certeza: mostra se "tenho certeza" é mesmo certeza.
  const certeza = {};
  const tons = {};
  for (const l of mes) {
    const d = parse(l.data, {});
    if (d?.certeza) {
      const c = (certeza[d.certeza] ||= { n: 0, ok: 0 });
      c.n++;
      if (l.ok) c.ok++;
    }
    for (const [t, v] of Object.entries((l.kind === 'tons' && d?.tons) || {})) {
      const x = (tons[t] ||= { n: 0, ok: 0 });
      x.n += int(v?.n);
      x.ok += int(v?.ok);
    }
  }
  return { previsao, revisoes: rev.length, retencao: rev.length ? rev.filter((l) => l.ok).length / rev.length : null, motivos, certeza, tons };
}

/** Domínio de cada tema, de 0 a 4: aula feita, questões ≥ 70%, memória de 7 e de 21 dias. */
function dominio(lessons, cards) {
  const est = {};
  for (const c of cards) if (c.topic_id && c.kind !== 'erro') (est[c.topic_id] ||= []).push(Number(c.stability) || 0);
  const out = {};
  for (const l of lessons) {
    if (!l.completed_at) {
      if (l.has_lesson) out[l.topic_id] = 0;
      continue;
    }
    let n = 1;
    if (l.answered >= 3 && l.correct / l.answered >= 0.7) n = 2;
    const s = est[l.topic_id];
    const media = s?.length ? s.reduce((a, b) => a + b, 0) / s.length : 0;
    if (n === 2 && media >= 7) n = media >= 21 ? 4 : 3;
    out[l.topic_id] = n;
  }
  return out;
}

function simulados(logs) {
  const m = new Map();
  for (const l of logs) {
    if (l.kind !== 'simulado') continue;
    const id = parse(l.data, {})?.simulado;
    if (!id) continue;
    const s = m.get(id) || { id, created_at: l.created_at, n: 0, ok: 0, ms: 0, areas: {} };
    const a = (s.areas[l.area || '—'] ||= { n: 0, ok: 0 });
    s.n++;
    a.n++;
    s.ms += l.ms || 0;
    if (l.ok) {
      s.ok++;
      a.ok++;
    }
    m.set(id, s);
  }
  return [...m.values()].slice(-20);
}

export async function savePrefs(body = {}) {
  await ensureStudySchema();
  const lim = (v, min, max, d) => Math.min(max, Math.max(min, int(v, d)));
  const p = { metaMin: lim(body.metaMin, 10, 480, PREFS.metaMin), novasPorDia: lim(body.novasPorDia, 0, 30, PREFS.novasPorDia) };
  await q("INSERT INTO ideal_study_pref (id, data) VALUES ('geral', $1) ON CONFLICT (id) DO UPDATE SET data = $1", [JSON.stringify(p)]);
  return p;
}

// Prática sem cartão (história lida, conversa, escrita): conta nos minutos e na sequência.
export async function recordActivity({ kind, ref, ms, ok } = {}) {
  await ensureStudySchema();
  if (!['historia', 'conversa', 'escrita', 'fala'].includes(kind)) throw new StudyError('Atividade inválida.');
  await log(kind, 'chines', { ref: str(ref, 60) || null, ok: ok == null ? null : Boolean(ok), ms });
  return { ok: true };
}

// ---------- registro de atividade ----------

async function log(kind, track, { area = null, ref = null, ok = null, ms = 0, data = null } = {}) {
  await q('INSERT INTO ideal_study_log (kind, track, area, ref, ok, ms, data) VALUES ($1, $2, $3, $4, $5, $6, $7)', [
    kind,
    track,
    area,
    ref,
    ok,
    Math.min(Math.max(int(ms), 0), 30 * 60000),
    data ? JSON.stringify(data) : null
  ]);
}

// ---------- aulas (Hermes) ----------

export async function generate(topicId, what) {
  await ensureStudySchema();
  const t = needTopic(topicId);
  const row = await ensureLessonRow(t);
  const doneTitles = (await q('SELECT topic_id FROM ideal_study_lesson WHERE track = $1 AND completed_at IS NOT NULL', [t.track])).rows
    .map((r) => topicById(r.topic_id))
    .filter((x) => x && (t.track === 'chines' || x.area === t.area))
    .map((x) => x.title);
  const base = { trilha: t.track, area: t.area, tema: t.title, anteriores: doneTitles.slice(0, 40) };
  if (what === 'aula') {
    const lesson = await studyAI({ ...base, tipo: 'aula' });
    await q('DELETE FROM ideal_study_image WHERE topic_id = $1', [t.id]); // aula nova, ilustrações novas
    await q('UPDATE ideal_study_lesson SET lesson = $2 WHERE topic_id = $1', [t.id, JSON.stringify(lesson)]);
  } else if (what === 'aula2') {
    // Segunda metade da aula interativa do ENEM (a primeira já está salva).
    const first = parse(row.lesson);
    if (!first?.pendente) return getLesson(t.id);
    const lesson = await studyAI({ ...base, tipo: 'aula2', base: first });
    await q('UPDATE ideal_study_lesson SET lesson = $2 WHERE topic_id = $1', [t.id, JSON.stringify(lesson)]);
  } else if (what === 'questoes') {
    const seen = parse(row.seen, []);
    const quiz = await studyAI({ ...base, tipo: 'questoes', evitar: seen.map((s) => s.slice(0, 90)) });
    await q('UPDATE ideal_study_lesson SET quiz = $2 WHERE topic_id = $1', [t.id, JSON.stringify(quiz)]);
  } else throw new StudyError('Pedido inválido.');
  return getLesson(t.id);
}

export async function answerQuiz(topicId, { index, choice, ms } = {}) {
  await ensureStudySchema();
  const t = needTopic(topicId);
  const row = await getLessonRow(t.id);
  const quiz = parse(row?.quiz);
  const qn = quiz?.questoes?.[int(index, -1)];
  if (!qn) throw new StudyError('Questão não encontrada.', 404);
  if (qn.escolha != null) return getLesson(t.id);
  qn.escolha = int(choice);
  const ok = qn.escolha === qn.correta;
  const seen = [...parse(row.seen, []), qn.enunciado.slice(0, 120)].slice(-12);
  await q('UPDATE ideal_study_lesson SET quiz = $2, seen = $3, answered = answered + 1, correct = correct + $4 WHERE topic_id = $1', [
    t.id,
    JSON.stringify(quiz),
    JSON.stringify(seen),
    ok ? 1 : 0
  ]);
  await log('questao', t.track, { area: t.area, ref: `ia:${t.id}`, ok, ms });
  if (!ok && t.track === 'enem') {
    await upsertErrorCard(`ia:${t.id}:${qn.enunciado.slice(0, 60)}`, t.id, {
      fonte: 'ia',
      area: t.area,
      tema: t.title,
      enunciado: qn.enunciado,
      alternativas: qn.alternativas,
      correta: qn.correta,
      explicacao: qn.explicacao
    });
  }
  return getLesson(t.id);
}

export async function askLesson(topicId, pergunta) {
  await ensureStudySchema();
  const t = needTopic(topicId);
  const row = await ensureLessonRow(t);
  const chat = parse(row.chat, []);
  const lesson = parse(row.lesson);
  const { resposta } = await studyAI({
    tipo: 'pergunta',
    trilha: t.track,
    area: t.area,
    tema: t.title,
    pergunta,
    resumo: lesson?.resumo || '',
    historico: chat.slice(-4)
  });
  chat.push({ p: str(pergunta, 1200), r: resposta });
  await q('UPDATE ideal_study_lesson SET chat = $2 WHERE topic_id = $1', [t.id, JSON.stringify(chat.slice(-30))]);
  return getLesson(t.id);
}

/** Conclui a aula. No chinês, as palavras viram cartões (FSRS). */
export async function completeLesson(topicId, { ms } = {}) {
  await ensureStudySchema();
  const t = needTopic(topicId);
  const row = await getLessonRow(t.id);
  if (!row?.lesson) throw new StudyError('A aula ainda não foi escrita.');
  if (!row.completed_at) {
    await q('UPDATE ideal_study_lesson SET completed_at = now() WHERE topic_id = $1', [t.id]);
    await log('aula', t.track, { area: t.area, ref: t.id, ok: true, ms });
  }
  if (t.track === 'chines') {
    for (const w of parse(row.lesson)?.vocab || []) {
      if (!w.hanzi) continue;
      await q(`INSERT INTO ideal_study_card (kind, ref, topic_id, data) VALUES ('vocab', $1, $2, $3) ON CONFLICT (ref) DO NOTHING`, [
        `zh:${w.hanzi}`,
        t.id,
        JSON.stringify({ hanzi: w.hanzi, pinyin: w.pinyin, pt: w.pt })
      ]);
    }
  }
  // No ENEM, o que a aula pediu para completar, ligar e explicar volta como cartão.
  for (const [i, c] of cartoesDaAula(t.track === 'enem' ? parse(row.lesson)?.passos : null).entries()) {
    await insertCard('conceito', `c:${t.id}:${i}`, t.id, { fonte: 'aula', area: t.area, tema: t.title, ...c }, 1);
  }
  return getLesson(t.id);
}

/** Até 6 perguntas de memória tiradas dos passos da aula, sem pedir nada à IA. */
export function cartoesDaAula(passos) {
  const out = [];
  for (const p of passos || []) {
    if (p.tipo === 'completar') out.push({ frente: p.frase, verso: p.resposta, nota: p.porque || '' });
    else if (p.tipo === 'explicar') out.push({ frente: p.pergunta, verso: p.chave.join(' · '), nota: '' });
    else if (p.tipo === 'ligar') out.push(...p.pares.slice(0, 2).map(([a, b]) => ({ frente: a, verso: b, nota: p.titulo || '' })));
  }
  return out.slice(0, 6);
}

// ---------- cartões ----------

const insertCard = (kind, ref, topicId, data, dias = 0) =>
  q(
    `INSERT INTO ideal_study_card (kind, ref, topic_id, data, due) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (ref) DO NOTHING`,
    [kind, str(ref, 200), topicId, JSON.stringify(data), new Date(Date.now() + dias * DAY)]
  );

/** Põe no baralho palavras do HSK 1 (as novas do dia) ou cartas de um baralho pronto. */
export async function addCards({ cards } = {}) {
  await ensureStudySchema();
  const lista = (Array.isArray(cards) ? cards : []).slice(0, 60);
  const refs = [];
  for (const c of lista) {
    if (c?.kind === 'vocab') {
      const hanzi = str(c.hanzi, 20);
      if (!/^\p{Script=Han}+$/u.test(hanzi) || !c.pt) throw new StudyError('Palavra inválida.');
      await insertCard('vocab', `zh:${hanzi}`, null, { hanzi, pinyin: str(c.pinyin, 60), pt: str(c.pt, 120), novo: dayKey(new Date()) });
      refs.push(`zh:${hanzi}`);
    } else if (c?.kind === 'conceito') {
      const ref = str(c.ref, 40);
      if (!/^b:[a-z]{2,8}:\d{2}$/.test(ref) || !c.frente || !c.verso) throw new StudyError('Carta inválida.');
      await insertCard('conceito', ref, null, { fonte: 'baralho', area: str(c.area, 40), tema: str(c.tema, 80), frente: str(c.frente, 400), verso: str(c.verso, 600), nota: str(c.nota, 400) });
      refs.push(ref);
    } else throw new StudyError('Carta inválida.');
  }
  if (!refs.length) return [];
  const { rows } = await q(`SELECT * FROM ideal_study_card WHERE ref IN (${refs.map((_, i) => `$${i + 1}`).join(', ')})`, refs);
  return refs.map((r) => rows.find((x) => x.ref === r)).filter(Boolean).map(cardRow);
}

async function upsertErrorCard(ref, topicId, data) {
  await q(
    `INSERT INTO ideal_study_card (kind, ref, topic_id, data, due) VALUES ('erro', $1, $2, $3, now() + interval '1 day')
     ON CONFLICT (ref) DO NOTHING`,
    [str(ref, 200), topicId, JSON.stringify(data)]
  );
}

export async function reviewCard({ id, grade, ms, mode } = {}) {
  await ensureStudySchema();
  const { rows } = await q('SELECT * FROM ideal_study_card WHERE id = $1', [int(id)]);
  const card = rows[0];
  if (!card) throw new StudyError('Cartão não encontrado.', 404);
  const g = Math.min(4, Math.max(1, int(grade, 1)));
  const next = schedule(card, g);
  await q(
    `UPDATE ideal_study_card SET state = $2, stability = $3, difficulty = $4, reps = $5, lapses = $6, due = $7, last_review = $8 WHERE id = $1`,
    [card.id, next.state, next.stability, next.difficulty, next.reps, next.lapses, next.due, next.last_review]
  );
  const data = parse(card.data, {});
  if (card.kind === 'vocab') await log('revisao', 'chines', { ref: card.ref, ok: g > 1, ms, data: { mode: str(mode, 20) } });
  else if (card.kind === 'conceito') await log('conceito', 'enem', { area: data.area || null, ref: card.ref, ok: g > 1, ms });
  else await log('erro', 'enem', { area: data.area || null, ref: card.ref, ok: g > 1, ms });
  const { rows: after } = await q('SELECT * FROM ideal_study_card WHERE id = $1', [card.id]);
  return cardRow(after[0]);
}

/** Cartões de vocabulário (para o treino de tons e escrita, mesmo sem vencer). */
export async function vocabCards() {
  await ensureStudySchema();
  const { rows } = await q("SELECT * FROM ideal_study_card WHERE kind = 'vocab' ORDER BY created_at ASC");
  return rows.map(cardRow);
}

export async function errorCards() {
  await ensureStudySchema();
  const { rows } = await q("SELECT * FROM ideal_study_card WHERE kind = 'erro' ORDER BY due ASC");
  return rows.map(cardRow);
}

// ---------- questões reais do ENEM e simulados ----------

const DISCIPLINE_AREA = Object.fromEntries(Object.entries(AREA_DISCIPLINE).map(([a, d]) => [d, a]));

/** Uma resposta a questão real (api.enem.dev). Errou → caderno de erros. */
export async function recordAttempt(body = {}) {
  await ensureStudySchema();
  const ref = str(body.ref, 80);
  if (!/^enem:\d{4}:\d{1,3}(:[a-z]+)?$/.test(ref)) throw new StudyError('Questão inválida.');
  const area = DISCIPLINE_AREA[str(body.discipline, 40)] || str(body.area, 40) || null;
  const ok = Boolean(body.ok);
  const mode = body.mode === 'simulado' ? 'simulado' : 'questao';
  const certeza = ['certeza', 'duvida', 'chute'].includes(body.certeza) ? body.certeza : undefined;
  await log(mode, 'enem', { area, ref, ok, ms: body.ms, data: { chosen: str(body.chosen, 2), certeza, simulado: str(body.simulado, 40) || undefined } });
  // Acertar no chute não é saber: a questão também volta para ser refeita.
  if (!ok || certeza === 'chute') {
    await upsertErrorCard(ref, null, {
      ...(ok ? { chute: true } : {}),
      fonte: 'enem',
      area,
      ano: int(body.year),
      indice: int(body.index),
      escolha: str(body.chosen, 2),
      correta: str(body.correct, 2)
    });
  }
  return { ok: true };
}

/** Por que errou: conteúdo, leitura, conta ou tempo. Mostra o que atacar primeiro. */
export async function setErrorReason({ ref, motivo } = {}) {
  await ensureStudySchema();
  if (!['conteudo', 'leitura', 'conta', 'tempo'].includes(motivo)) throw new StudyError('Motivo inválido.');
  const { rows } = await q("SELECT id, data FROM ideal_study_card WHERE ref = $1 AND kind = 'erro'", [str(ref, 200)]);
  if (!rows[0]) throw new StudyError('Esta questão não está no caderno.', 404);
  await q('UPDATE ideal_study_card SET data = $2 WHERE id = $1', [rows[0].id, JSON.stringify({ ...parse(rows[0].data, {}), motivo })]);
  return { ok: true };
}

/** Conversa em chinês com o Hermes, numa cena e no nível do aluno. */
export async function talk(body = {}) {
  await ensureStudySchema();
  const { rows } = await q("SELECT data FROM ideal_study_card WHERE kind = 'vocab' AND reps > 0 ORDER BY created_at DESC LIMIT 60");
  return studyAI({ ...body, tipo: 'conversa', palavras: rows.map((r) => parse(r.data, {}).hanzi).filter(Boolean) });
}

/** O Hermes explica uma questão (real ou da IA) e diz qual tema rever. */
export async function explainQuestion(body = {}) {
  await ensureStudySchema();
  const temas = TOPICS.filter((t) => t.track === 'enem').map((t) => `${t.id}: ${t.title}`);
  const out = await studyAI({
    tipo: 'explicar',
    trilha: 'enem',
    area: str(body.area, 60),
    tema: 'Questão do ENEM',
    questao: str(body.questao, 5000),
    alternativas: (Array.isArray(body.alternativas) ? body.alternativas : []).slice(0, 5).map((a) => str(a, 600)),
    correta: str(body.correta, 2),
    escolha: str(body.escolha, 2),
    temas
  });
  const ref = str(body.ref, 200);
  if (ref) {
    const { rows } = await q('SELECT id, data FROM ideal_study_card WHERE ref = $1', [ref]);
    if (rows[0]) {
      const data = { ...parse(rows[0].data, {}), explicacao: out.explicacao, tema_id: out.tema_id || null };
      await q('UPDATE ideal_study_card SET data = $2, topic_id = COALESCE(topic_id, $3) WHERE id = $1', [rows[0].id, JSON.stringify(data), out.tema_id || null]);
    }
  }
  return out;
}

// ---------- redação ----------

export async function gradeEssay(body = {}) {
  await ensureStudySchema();
  const tema = str(body.tema, 300);
  const texto = String(body.texto ?? '').trim().slice(0, 6000);
  if (!tema) throw new StudyError('Escolha o tema.');
  if (texto.split(/\s+/).length < 60) throw new StudyError('Escreva pelo menos 60 palavras para a correção valer.');
  const feedback = await studyAI({ tipo: 'redacao', trilha: 'enem', area: 'Redação', tema, texto });
  const { rows } = await q('INSERT INTO ideal_study_essay (tema, texto, feedback, nota) VALUES ($1, $2, $3, $4) RETURNING id', [
    tema,
    texto,
    JSON.stringify(feedback),
    feedback.total
  ]);
  await log('redacao', 'enem', { area: 'Redação', ref: `essay:${rows[0].id}`, ok: feedback.total >= 600, ms: body.ms });
  return getEssay(rows[0].id);
}

export async function getEssay(id) {
  await ensureStudySchema();
  const { rows } = await q('SELECT * FROM ideal_study_essay WHERE id = $1', [int(id)]);
  if (!rows[0]) throw new StudyError('Redação não encontrada.', 404);
  return { ...rows[0], feedback: parse(rows[0].feedback) };
}

const limparTons = (t) => {
  const out = {};
  for (const k of ['1', '2', '3', '4', '5']) if (t?.[k]) out[k] = { n: Math.min(200, int(t[k].n)), ok: Math.min(200, int(t[k].ok)) };
  return out;
};

/** Treino de tons: só registra (o exercício roda no navegador). */
export async function recordTones({ total, correct, ms, tons } = {}) {
  await ensureStudySchema();
  await log('tons', 'chines', { ok: int(correct) >= int(total) * 0.8, ms, data: { total: int(total), correct: int(correct), tons: limparTons(tons) } });
  return { ok: true };
}

// ---------- ilustrações dos conceitos (gpt-image-2 pelo Hermes) ----------

/**
 * Uma chamada por consulta da tela: começa a imagem do passo, ou confere a tarefa
 * na VPS, ou devolve a pronta. { status: 'gerando'|'pronta'|'erro', src?, erro? }
 */
export async function lessonImage(topicId, { idx, retry } = {}) {
  await ensureStudySchema();
  const t = needTopic(topicId);
  const i = int(idx, -1);
  const passo = parse((await getLessonRow(t.id))?.lesson)?.passos?.[i];
  if (!passo?.imagem) throw new StudyError('Este passo não tem ilustração.', 404);
  const row = (await q('SELECT * FROM ideal_study_image WHERE topic_id = $1 AND idx = $2', [t.id, i])).rows[0];
  if (row?.status === 'pronta') return { status: 'pronta', src: `data:image/jpeg;base64,${row.jpeg}` };
  if (row?.status === 'erro' && !retry) return { status: 'erro', erro: row.erro };
  // Tarefa perdida (VPS reiniciou etc.): depois de 4 min começa de novo.
  const stale = row && Date.now() - new Date(row.created_at).getTime() > 4 * 60000;
  if (!row || row.status === 'erro' || stale) {
    const tarefa = await startImage(imagePrompt({ area: t.area, topic: t.title, desc: passo.imagem }));
    await q(
      `INSERT INTO ideal_study_image (topic_id, idx, tarefa, status) VALUES ($1, $2, $3, 'gerando')
       ON CONFLICT (topic_id, idx) DO UPDATE SET tarefa = $3, status = 'gerando', erro = NULL, jpeg = NULL, created_at = now()`,
      [t.id, i, tarefa]
    );
    return { status: 'gerando' };
  }
  try {
    const r = await checkImage(row.tarefa);
    if (r.pending) return { status: 'gerando' };
    const b64 = r.jpeg.toString('base64');
    await q(`UPDATE ideal_study_image SET status = 'pronta', jpeg = $3 WHERE topic_id = $1 AND idx = $2`, [t.id, i, b64]);
    return { status: 'pronta', src: `data:image/jpeg;base64,${b64}` };
  } catch (err) {
    const erro = String(err.message || err).slice(0, 300);
    await q(`UPDATE ideal_study_image SET status = 'erro', erro = $3 WHERE topic_id = $1 AND idx = $2`, [t.id, i, erro]);
    return { status: 'erro', erro };
  }
}

/** Corrige o passo "explique com suas palavras" (Feynman). Não guarda nada. */
export async function explainStep(topicId, { idx, resposta } = {}) {
  await ensureStudySchema();
  const t = needTopic(topicId);
  const passo = parse((await getLessonRow(t.id))?.lesson)?.passos?.[int(idx, -1)];
  if (passo?.tipo !== 'explicar') throw new StudyError('Passo inválido.', 404);
  return studyAI({ tipo: 'avaliar', area: t.area, tema: t.title, pergunta: passo.pergunta, chave: passo.chave, resposta });
}

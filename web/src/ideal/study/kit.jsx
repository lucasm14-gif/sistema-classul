import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { api } from '../../api';

// Peças comuns dos Estudos: chamadas à API, texto rico, voz em mandarim, tons do
// pinyin, atalhos de teclado e as questões reais do ENEM (api.enem.dev, pública).

export const study = api.idealStudy;

export const LETTERS = ['A', 'B', 'C', 'D', 'E'];
export const AREA_LABEL = { matematica: 'Matemática', 'ciencias-natureza': 'Natureza', 'ciencias-humanas': 'Humanas', linguagens: 'Linguagens' };
export const DISCIPLINES = Object.keys(AREA_LABEL);
export const YEARS = Array.from({ length: 15 }, (_, i) => 2023 - i); // 2023 … 2009

export const dm = (d) => new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '');
export const mmss = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Pedido com estado de carregando/erro. */
export function useCall(onLocked) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = useCallback(
    async (fn) => {
      setBusy(true);
      setError('');
      try {
        return await fn();
      } catch (err) {
        if (onLocked && onLocked(err)) return null;
        setError(err.message || 'Algo deu errado.');
        return null;
      } finally {
        setBusy(false);
      }
    },
    [onLocked]
  );
  return { busy, error, run, setError };
}

/** Atalhos de teclado enquanto o componente está na tela (ignora quando digita). */
export function useKeys(map, deps) {
  const ref = useRef(map);
  ref.current = map;
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const fn = ref.current[e.key] || ref.current[e.key?.toLowerCase?.()] || (e.key === ' ' && ref.current.Space);
      if (fn) {
        e.preventDefault();
        fn(e);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/** Cronômetro simples (ms desde start). */
export function useElapsed(running = true) {
  const start = useRef(Date.now());
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!running) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);
  return { ms: now - start.current, reset: () => ((start.current = Date.now()), setNow(Date.now())), since: () => Date.now() - start.current };
}

// ---------- texto ----------

const inline = (line, k) =>
  line.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <b key={`${k}-${i}`}>{part.slice(2, -2)}</b> : <React.Fragment key={`${k}-${i}`}>{part}</React.Fragment>
  );

/** **negrito**, listas com "- " e imagens markdown (questões reais), sem HTML cru. */
export function Rich({ text, className = '' }) {
  const blocks = [];
  let list = null;
  String(text || '')
    .split('\n')
    .forEach((raw, i) => {
      const line = raw.trimEnd();
      const img = line.match(/^\s*!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)\s*$/);
      if (img) {
        list = null;
        blocks.push({ type: 'img', src: img[1] });
      } else if (/^\s*[-•*]\s+/.test(line)) {
        if (!list) blocks.push((list = { type: 'ul', items: [] }));
        list.items.push(inline(line.replace(/^\s*[-•*]\s+/, ''), i));
      } else {
        list = null;
        if (line.trim()) blocks.push({ type: 'p', content: inline(line.replace(/!\[[^\]]*\]\([^)]+\)/g, ''), i) });
      }
    });
  return (
    <div className={`idl-rich ${className}`}>
      {blocks.map((b, i) =>
        b.type === 'ul' ? (
          <ul key={i}>{b.items.map((it, j) => <li key={j}>{it}</li>)}</ul>
        ) : b.type === 'img' ? (
          <img key={i} src={b.src} alt="" loading="lazy" className="idl-q-img" />
        ) : (
          <p key={i}>{b.content}</p>
        )
      )}
    </div>
  );
}

// ---------- voz e pinyin ----------

let zhVoice = null;
function pickVoice() {
  if (!('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  zhVoice = voices.find((v) => /zh[-_]CN/i.test(v.lang)) || voices.find((v) => /^zh/i.test(v.lang)) || null;
  return zhVoice;
}
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  pickVoice();
  window.speechSynthesis.onvoiceschanged = pickVoice;
}
export const hasChineseVoice = () => Boolean(zhVoice || pickVoice());

export function speak(text, slow = false) {
  if (!('speechSynthesis' in window) || !text) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'zh-CN';
  if (zhVoice) u.voice = zhVoice;
  u.rate = slow ? 0.55 : 0.85;
  window.speechSynthesis.speak(u);
}

export function Say({ text, slow, size = 14, className = '' }) {
  return (
    <button type="button" className={`idl-icon sm ${className}`} onClick={(e) => (e.stopPropagation(), speak(text, slow))} title="Ouvir">
      <Volume2 size={size - 2} />
    </button>
  );
}

const TONE_MARKS = {
  1: 'āēīōūǖĀĒĪŌŪǕ',
  2: 'áéíóúǘÁÉÍÓÚǗ',
  3: 'ǎěǐǒǔǚǍĚǏǑǓǙ',
  4: 'àèìòùǜÀÈÌÒÙǛ'
};
const toneOfChar = (ch) => Number(Object.keys(TONE_MARKS).find((t) => TONE_MARKS[t].includes(ch)) || 0);

/** Sílabas do pinyin com o tom (5 = neutro). "nǐ hǎo" → [{s:'nǐ', tone:3}, …]. */
export function syllables(pinyin) {
  const out = [];
  const words = String(pinyin || '').toLowerCase().replace(/[^a-züÀ-ɏ\s']/g, ' ').split(/[\s']+/).filter(Boolean);
  const re = /(zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?([aeiouüvāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]+)(ng|n(?![aeiouüāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ])|r(?![aeiouü]))?/g;
  for (const w of words) {
    let m;
    re.lastIndex = 0;
    while ((m = re.exec(w))) {
      const s = m[0];
      const tone = [...s].map(toneOfChar).find(Boolean) || 5;
      out.push({ s, tone });
    }
  }
  return out;
}

export const TONE_NAMES = { 1: '1º alto', 2: '2º sobe', 3: '3º desce-sobe', 4: '4º cai', 5: 'neutro' };

// ---------- questões reais do ENEM ----------

const ENEM_API = 'https://api.enem.dev/v1';
const memo = new Map();

/** Todas as questões de uma prova (uma língua estrangeira), com cache. */
export async function enemExam(year, language = 'ingles') {
  const k = `${year}:${language}`;
  if (memo.has(k)) return memo.get(k);
  const p = (async () => {
    const lsKey = `idl-enem-${k}`;
    try {
      const hit = localStorage.getItem(lsKey);
      if (hit) return JSON.parse(hit);
    } catch {
      /* sem armazenamento: busca de novo */
    }
    const all = [];
    for (let offset = 0; offset < 400; offset += 50) {
      const r = await fetch(`${ENEM_API}/exams/${year}/questions?limit=50&offset=${offset}&language=${language}`);
      if (!r.ok) throw new Error(`Não consegui baixar o ENEM ${year} (${r.status}).`);
      const j = await r.json();
      all.push(...(j.questions || []));
      if (!j.metadata?.hasMore) break;
    }
    // Sem as anuladas (sem gabarito).
    const clean = all.filter((q) => q.correctAlternative && q.alternatives?.length === 5);
    try {
      localStorage.setItem(lsKey, JSON.stringify(clean));
    } catch {
      /* cheio: fica só na memória */
    }
    return clean;
  })();
  memo.set(k, p);
  p.catch(() => memo.delete(k));
  return p;
}

export const enemRef = (q) => `enem:${q.year}:${q.index}${q.language ? `:${q.language}` : ''}`;

export async function enemQuestion(year, index, language) {
  const list = await enemExam(year, language || 'ingles');
  return list.find((q) => q.index === Number(index) && (!language || q.language === language || !q.language)) || null;
}

/** Sorteia n questões das provas e disciplinas pedidas, intercalando anos e assuntos. */
export async function drawQuestions({ n, disciplines, years, exclude = new Set() }) {
  const ys = [...years].sort(() => Math.random() - 0.5).slice(0, Math.max(2, Math.min(years.length, Math.ceil(n / 8))));
  const pools = await Promise.all(ys.map((y) => enemExam(y).catch(() => [])));
  const pool = pools.flat().filter((q) => disciplines.includes(q.discipline) && !exclude.has(enemRef(q)));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, n);
}

/** Enunciado + alternativas de uma questão real, para mandar ao Hermes. */
export function enemText(q) {
  return {
    questao: [q.context, q.alternativesIntroduction].filter(Boolean).join('\n\n').replace(/!\[[^\]]*\]\([^)]+\)/g, '[imagem]'),
    alternativas: q.alternatives.map((a) => a.text || '[alternativa em imagem]')
  };
}

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { juntar, partes } from './texto.js';
import { Volume2 } from 'lucide-react';
import { api } from '../../api';

export { silabas } from './pinyin';

// Peças comuns dos Estudos: chamadas à API, texto rico, voz em mandarim, tons do
// pinyin, atalhos de teclado e as questões reais do ENEM (api.enem.dev, pública).

export const study = api.idealStudy;

export const LETTERS = ['A', 'B', 'C', 'D', 'E'];
export const AREA_LABEL = { matematica: 'Matemática', 'ciencias-natureza': 'Natureza', 'ciencias-humanas': 'Humanas', linguagens: 'Linguagens' };
export const DISCIPLINA_DE = { Matemática: 'matematica', Natureza: 'ciencias-natureza', Humanas: 'ciencias-humanas', Linguagens: 'linguagens' };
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

/** Desliga os atalhos da página que ficou por baixo do palco. */
export const Teclas = createContext(true);

/** Atalhos de teclado enquanto o componente está na tela (ignora quando digita). */
export function useKeys(map, deps) {
  const ligado = useContext(Teclas);
  const ref = useRef(map);
  ref.current = ligado ? map : {};
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // Botão focado pelo Tab responde por ele mesmo; com um aviso aberto, só o aviso responde.
      if ((e.key === 'Enter' || e.key === ' ') && e.target?.matches?.('button:focus-visible, a:focus-visible, summary:focus-visible')) return;
      if (document.querySelector('.est-dialogo')) return;
      if (e.repeat && (e.key === 'Enter' || e.key === ' ')) return; // segurar a tecla não pula telas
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

/** Lê um caminho da API de estudos, com recarregar. */
export function useDados(path, onLocked) {
  const [dados, setDados] = useState(null);
  const { busy, error, run } = useCall(onLocked);
  const recarregar = useCallback(() => run(async () => {
    const r = await study(path);
    setDados(r);
    return r;
  }), [run, path]);
  useEffect(() => {
    recarregar();
  }, [recarregar]);
  return { dados, busy, error, recarregar };
}

/** Valor que fica no navegador. */
export function useGuardado(chave, inicial) {
  const [v, setV] = useState(() => {
    try {
      const h = localStorage.getItem(chave);
      return h ? JSON.parse(h) : inicial;
    } catch {
      return inicial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(chave, JSON.stringify(v));
    } catch {
      /* sem armazenamento */
    }
  }, [chave, v]);
  return [v, setV];
}

// ---------- aulas escritas pelo Hermes ----------

// Uma geração por vez por tema: a sessão adianta a aula enquanto você revisa, e a tela
// da aula pega carona no mesmo pedido em vez de fazer outro.
const emCurso = new Map();
export function gerar(topicId, what) {
  const k = `${topicId}:${what}`;
  if (!emCurso.has(k)) emCurso.set(k, study(`/lesson/${topicId}/generate`, { what }).finally(() => emCurso.delete(k)));
  return emCurso.get(k);
}

/**
 * Deixa a aula pronta e avisa a cada parte que chega. Chinês: teoria e questões juntas.
 * ENEM: metade, metade e questões, uma chamada por vez para o Hermes não recusar.
 */
export async function prepararAula(topicId, onParte = () => {}) {
  let d = await study(`/lesson/${topicId}`);
  onParte(d);
  const parte = async (what) => {
    d = await gerar(topicId, what);
    onParte(d);
  };
  if (d.topic.track !== 'enem') {
    await Promise.all([!d.lesson && parte('aula'), !d.quiz && parte('questoes')]);
    return d;
  }
  if (!d.lesson) await parte('aula');
  if (d.lesson?.pendente) await parte('aula2');
  if (!d.quiz) await parte('questoes');
  return d;
}

// ---------- texto ----------

export const inline = (line, k = 0) =>
  partes(line).map(([T, t], i) => (T ? <T key={`${k}-${i}`}>{t}</T> : <React.Fragment key={`${k}-${i}`}>{t}</React.Fragment>));

/** Imagem que abre em tela cheia ao tocar. No celular em pé, a ampliada rola para os lados. */
export function ImagemZoom({ src, alt = '', className }) {
  const [aberta, setAberta] = useState(false);
  useEffect(() => {
    if (!aberta) return undefined;
    // Com a imagem aberta, qualquer tecla só fecha (sem responder a questão por trás).
    const tecla = (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      setAberta(false);
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, [aberta]);
  const abrir = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setAberta(true);
  };
  return (
    <>
      <img src={src} alt={alt} loading="lazy" className={className} title="Ampliar" role="button" tabIndex={0} onClick={abrir} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && abrir(e)} />
      {aberta && createPortal(
        <div className="est-ix-zoom" role="dialog" aria-label="Imagem ampliada. Toque para fechar." onClick={(e) => (e.stopPropagation(), setAberta(false))}>
          <img src={src} alt={alt} />
        </div>,
        document.querySelector('.est') || document.body
      )}
    </>
  );
}

/** **negrito**, listas com "- " e imagens markdown (questões reais), sem HTML cru. */
export function Rich({ text, className = '' }) {
  const blocks = [];
  let list = null;
  juntar(text)
    .forEach((raw, i) => {
      const line = raw.trimEnd().replace(/^\s*>\s?/, '');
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
    <div className={`est-rico ${className}`}>
      {blocks.map((b, i) =>
        b.type === 'ul' ? (
          <ul key={i}>{b.items.map((it, j) => <li key={j}>{it}</li>)}</ul>
        ) : b.type === 'img' ? (
          <ImagemZoom key={i} src={b.src} alt="Figura da questão" className="est-q-img" />
        ) : (
          <p key={i}>{b.content}</p>
        )
      )}
    </div>
  );
}

// ---------- voz e pinyin ----------

let zhVoice = null;
// O Mac lista primeiro as vozes "Eddy", "Flo"…, que são robóticas e erram o tom. E zh-HK é cantonês.
const ROBO = /^(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i;
const nota = (v) =>
  (/CN|Hans/i.test(v.lang) ? 20 : 0) +
  (/premium|enhanced|natural|neural|aprimorad|superior|优质|高音质/i.test(v.name) ? 60 : 0) +
  (/xiaoxiao|yunxi|yunyang/i.test(v.name) ? 40 : 0) +
  (/ting-?ting|婷婷|lili|yue/i.test(v.name) ? 35 : 0) +
  (/google/i.test(v.name) ? 30 : 0) -
  (ROBO.test(v.name) ? 100 : 0);
function pickVoice() {
  if (!('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices().filter((v) => /^(zh|cmn)/i.test(v.lang) && !/HK|yue/i.test(v.lang));
  zhVoice = voices.sort((x, y) => nota(y) - nota(x))[0] || null;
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
  u.rate = slow === true ? 0.55 : slow || 0.85;
  window.speechSynthesis.speak(u);
}

export function Say({ text, slow, size = 18, className = '', rotulo = 'Ouvir' }) {
  return (
    <button type="button" className={`est-icone ${className}`} onClick={(e) => (e.stopPropagation(), speak(text, slow))} title={rotulo} aria-label={rotulo}>
      <Volume2 size={size} />
    </button>
  );
}

export const TONE_NAMES = { 1: 'alto e reto', 2: 'sobe', 3: 'desce e sobe', 4: 'cai', 5: 'neutro, leve' };

// ---------- questões reais do ENEM ----------

const ENEM_API = 'https://api.enem.dev/v1';
const memo = new Map();

const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
let fila = Promise.resolve();

/** O serviço aceita 10 pedidos a cada 10 s: um por vez e, se pedir calma, espera e repete. */
function baixar(caminho) {
  const p = fila.then(async () => {
    for (let t = 0; ; t++) {
      const r = await fetch(`${ENEM_API}/exams/${caminho}`).catch(() => null);
      if (r?.ok) return r.json();
      if (t >= 4 || (r && r.status !== 429 && r.status < 500)) throw new Error('As provas oficiais não carregaram agora. Tente de novo em instantes.');
      await dorme(r?.status === 429 ? Math.min(11000, Number(r.headers.get('retry-after')) || 4000) + 300 : 800 * (t + 1));
    }
  });
  fila = p.catch(() => {});
  return p;
}

const lsProva = (k) => `idl-enem-${k}`;
function provaGuardada(k) {
  try {
    return JSON.parse(localStorage.getItem(lsProva(k)));
  } catch {
    return null;
  }
}
const temProva = (year) => {
  try {
    return memo.has(`${year}:ingles`) || Boolean(localStorage.getItem(lsProva(`${year}:ingles`)));
  } catch {
    return false;
  }
};

/** Todas as questões de uma prova (uma língua estrangeira), com cache. */
export async function enemExam(year, language = 'ingles') {
  const k = `${year}:${language}`;
  if (memo.has(k)) return memo.get(k);
  const p = (async () => {
    const hit = provaGuardada(k);
    if (hit) return hit;
    const all = [];
    for (let offset = 0; offset < 400; offset += 50) {
      const j = await baixar(`${year}/questions?limit=50&offset=${offset}&language=${language}`);
      all.push(...(j.questions || []));
      if (!j.metadata?.hasMore) break;
    }
    // Sem as anuladas (sem gabarito).
    const clean = all.filter((q) => q.correctAlternative && q.alternatives?.length === 5);
    try {
      localStorage.setItem(lsProva(k), JSON.stringify(clean));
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

const avulsas = new Map();
export async function enemQuestion(year, index, language) {
  const k = `${year}:${language || 'ingles'}`;
  if (memo.has(k) || provaGuardada(k)) {
    const list = await enemExam(year, language || 'ingles');
    return list.find((q) => q.index === Number(index) && (!language || q.language === language || !q.language)) || null;
  }
  // Uma questão só: não baixa a prova inteira por causa dela.
  const url = `${year}/questions/${index}${language ? `?language=${language}` : ''}`;
  if (!avulsas.has(url)) {
    avulsas.set(url, baixar(url).then((q) => (q?.correctAlternative && q.alternatives?.length === 5 ? q : null)));
    avulsas.get(url).catch(() => avulsas.delete(url));
  }
  return avulsas.get(url);
}

/** Anos de onde sortear: os já baixados e, por vez, no máximo dois novos. */
export function sortearAnos(years, quantos) {
  const m = [...years].map((y) => [Math.random(), y]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const novos = m.filter((y) => !temProva(y)).slice(0, 2);
  return [...novos, ...m.filter(temProva)].slice(0, Math.max(2, quantos));
}

/** Sorteia n questões das disciplinas pedidas, misturando os anos; completa com já vistas se faltar. */
export async function drawQuestions({ n, disciplines, years, exclude = new Set() }) {
  const provas = await Promise.all(sortearAnos(years, Math.min(years.length, Math.ceil(n / 8))).map((y) => enemExam(y).catch(() => [])));
  const todas = provas.flat().filter((q) => disciplines.includes(q.discipline));
  for (let i = todas.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [todas[i], todas[j]] = [todas[j], todas[i]];
  }
  return [...todas.filter((q) => !exclude.has(enemRef(q))), ...todas.filter((q) => exclude.has(enemRef(q)))].slice(0, n);
}

/** Enunciado + alternativas de uma questão real, para mandar ao Hermes. */
export function enemText(q) {
  return {
    questao: [q.context, q.alternativesIntroduction].filter(Boolean).join('\n\n').replace(/!\[[^\]]*\]\([^)]+\)/g, '[imagem]'),
    alternativas: q.alternatives.map((a) => a.text || '[alternativa em imagem]')
  };
}

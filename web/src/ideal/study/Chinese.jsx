import React, { useEffect, useMemo, useRef, useState } from 'react';
import HanziWriter from 'hanzi-writer';
import { RotateCcw, Eye, Check, PenLine, Ear, BookOpen, LoaderCircle } from 'lucide-react';
import { Panel } from '../ui';
import { study, useCall, useKeys, speak, Say, syllables, TONE_NAMES, useElapsed, hasChineseVoice } from './kit';

// Chinês no PC: revisão espaçada (FSRS) em três modos que se alternam, treino de
// tons pelo ouvido e escrita dos caracteres traço a traço.

/* ---------------------------------------------------------- escrita */

/** Quadro para escrever um caractere com o mouse/caneta (corrige a ordem dos traços). */
export function HanziPad({ char, size = 180, mode = 'quiz', onDone }) {
  const el = useRef(null);
  const writer = useRef(null);
  const [mistakes, setMistakes] = useState(0);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!el.current || !char) return undefined;
    el.current.innerHTML = '';
    setMistakes(0);
    setDone(false);
    const w = HanziWriter.create(el.current, char, {
      width: size,
      height: size,
      padding: 8,
      showOutline: mode !== 'quiz',
      showCharacter: false,
      strokeColor: '#f4f4f5',
      outlineColor: 'rgba(255,255,255,0.14)',
      drawingColor: '#c7c7cc',
      highlightColor: '#34d27b',
      radicalColor: '#c7c7cc',
      strokeAnimationSpeed: 1.4,
      delayBetweenStrokes: 180
    });
    writer.current = w;
    if (mode === 'quiz') {
      w.quiz({
        leniency: 1.1,
        showHintAfterMisses: 2,
        onMistake: () => setMistakes((m) => m + 1),
        onComplete: (s) => {
          setDone(true);
          onDone?.(s.totalMistakes);
        }
      });
    } else {
      w.showCharacter();
    }
    return () => {
      try {
        w.cancelQuiz?.();
      } catch {
        /* já saiu */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [char, mode, size]);
  return (
    <div className="idl-hz">
      <div className="idl-hz-grid" style={{ width: size, height: size }}>
        <div ref={el} />
      </div>
      <div className="idl-hz-bar">
        <button className="idl-link" onClick={() => writer.current?.animateCharacter()}>ver a ordem</button>
        {mode === 'quiz' && (
          <span className={`idl-mono ${done ? (mistakes ? '' : 'good') : 'muted'}`}>{done ? (mistakes ? `${mistakes} erro(s)` : 'perfeito') : `${mistakes} erro(s)`}</span>
        )}
      </div>
    </div>
  );
}

/** Escreve uma palavra inteira, caractere por caractere. */
export function WordPad({ word, size = 150, onDone }) {
  const chars = [...(word || '')].filter((c) => /\p{Script=Han}/u.test(c));
  const [i, setI] = useState(0);
  const errors = useRef(0);
  useEffect(() => {
    setI(0);
    errors.current = 0;
  }, [word]);
  if (!chars.length) return null;
  return (
    <div className="idl-wordpad">
      {chars.map((c, k) =>
        k < i ? (
          <div key={k} className="idl-hz-done" style={{ width: size, height: size, fontSize: size * 0.7 }}>{c}</div>
        ) : k === i ? (
          <HanziPad
            key={`${word}-${k}`}
            char={c}
            size={size}
            onDone={(m) => {
              errors.current += m;
              if (k + 1 >= chars.length) onDone?.(errors.current);
              setI(k + 1);
            }}
          />
        ) : (
          <div key={k} className="idl-hz-wait" style={{ width: size, height: size }} />
        )
      )}
    </div>
  );
}

/* ---------------------------------------------------------- revisão */

const MODES = {
  reconhecer: { label: 'Ler', icon: BookOpen, hint: 'Leia e lembre o som e o significado.' },
  ouvir: { label: 'Ouvir', icon: Ear, hint: 'Ouça e lembre o significado.' },
  escrever: { label: 'Escrever', icon: PenLine, hint: 'Escreva os caracteres de memória.' }
};
// Alterna os modos conforme o cartão amadurece: ler primeiro, depois ouvir e escrever.
const modeFor = (card) => (card.reps < 1 ? 'reconhecer' : ['reconhecer', 'ouvir', 'escrever'][card.reps % 3]);

export function Review({ due, onLocked, onExit, onChanged }) {
  const [queue, setQueue] = useState(() => due.filter((c) => c.kind === 'vocab'));
  const [shown, setShown] = useState(false);
  const [doneCount, setDoneCount] = useState(0);
  const [again, setAgain] = useState(0);
  const { busy, error, run } = useCall(onLocked);
  const timer = useElapsed();
  const card = queue[0];
  const mode = card ? modeFor(card) : null;
  const d = card?.data || {};

  useEffect(() => {
    setShown(false);
    timer.reset();
    if (card && mode === 'ouvir') setTimeout(() => speak(d.hanzi), 250);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card?.id, card?.reps]);

  const rate = (grade) =>
    run(async () => {
      if (!card || busy) return;
      const next = await study('/review', { id: card.id, grade, ms: timer.since(), mode });
      setDoneCount((n) => n + 1);
      if (grade === 1) setAgain((n) => n + 1);
      setQueue((qs) => {
        const rest = qs.slice(1);
        // Errou: volta no fim da fila desta sessão (o servidor marcou para daqui a 1 min).
        return grade === 1 ? [...rest, { ...card, ...next }] : rest;
      });
      onChanged?.();
    });

  useKeys(
    {
      Space: () => (shown ? rate(3) : setShown(true)),
      Enter: () => (shown ? rate(3) : setShown(true)),
      1: () => shown && rate(1),
      2: () => shown && rate(2),
      3: () => shown && rate(3),
      4: () => shown && rate(4),
      r: () => card && speak(d.hanzi)
    },
    [card?.id, shown, busy]
  );

  if (!card) {
    return (
      <Panel title="Revisão do dia" className="idl-review">
        <div className="idl-review-end">
          <Check size={28} className="good" />
          <h2>{doneCount ? 'Revisão feita' : 'Nada para revisar agora'}</h2>
          <p className="idl-mono">{doneCount ? `${doneCount} respostas · ${again} para rever` : 'As palavras novas entram quando você conclui uma aula.'}</p>
          <button className="idl-btn" onClick={onExit}>Voltar</button>
        </div>
      </Panel>
    );
  }
  const M = MODES[mode];
  return (
    <Panel
      title="Revisão do dia"
      right={<span className="idl-mono">{queue.length} na fila · {doneCount} feitas</span>}
      className="idl-review"
    >
      <div className="idl-review-mode">
        <M.icon size={13} /> {M.label} <span>{M.hint}</span>
      </div>
      <div className="idl-review-card">
        {mode === 'reconhecer' && <div className="idl-hanzi">{d.hanzi}</div>}
        {mode === 'ouvir' && (
          <button className="idl-review-listen" onClick={() => speak(d.hanzi)}>
            <Ear size={34} />
            <span className="idl-mono">ouvir de novo (R)</span>
          </button>
        )}
        {mode === 'escrever' && !shown && (
          <>
            <p className="idl-review-pt">{d.pt}</p>
            <p className="idl-mono">{d.pinyin}</p>
            <WordPad word={d.hanzi} size={140} onDone={() => setShown(true)} />
          </>
        )}
        {shown && (
          <div className="idl-review-back">
            {mode !== 'reconhecer' && <div className="idl-hanzi sm">{d.hanzi}</div>}
            <p className="idl-pinyin">
              {d.pinyin} <Say text={d.hanzi} />
            </p>
            {mode !== 'escrever' && <p className="idl-review-pt">{d.pt}</p>}
          </div>
        )}
      </div>
      {!shown ? (
        <div className="idl-review-actions">
          <button className="idl-btn primary" onClick={() => setShown(true)}>
            <Eye size={14} /> Mostrar <kbd>espaço</kbd>
          </button>
        </div>
      ) : (
        <div className="idl-review-actions grades">
          {[
            [1, 'Errei'],
            [2, 'Difícil'],
            [3, 'Bom'],
            [4, 'Fácil']
          ].map(([g, label]) => (
            <button key={g} className={`idl-grade g${g}`} disabled={busy} onClick={() => rate(g)}>
              <b>{label}</b>
              <small>{card.preview?.[g]}</small>
              <kbd>{g}</kbd>
            </button>
          ))}
        </div>
      )}
      {error && <p className="idl-error">{error}</p>}
    </Panel>
  );
}

/* ---------------------------------------------------------- tons */

// Palavras do HSK 1 sem mudança de tom na fala (para o ouvido bater com o pinyin).
const BASE_WORDS = [
  ['谢谢', 'xièxie'], ['再见', 'zàijiàn'], ['我', 'wǒ'], ['他', 'tā'], ['是', 'shì'], ['中国', 'Zhōngguó'],
  ['老师', 'lǎoshī'], ['学生', 'xuésheng'], ['朋友', 'péngyou'], ['喜欢', 'xǐhuan'], ['吃', 'chī'], ['喝', 'hē'],
  ['水', 'shuǐ'], ['茶', 'chá'], ['米饭', 'mǐfàn'], ['大', 'dà'], ['钱', 'qián'], ['今天', 'jīntiān'],
  ['明天', 'míngtiān'], ['妈妈', 'māma'], ['爸爸', 'bàba'], ['猫', 'māo'], ['狗', 'gǒu'], ['书', 'shū'],
  ['买', 'mǎi'], ['看', 'kàn'], ['听', 'tīng'], ['说', 'shuō'], ['写', 'xiě'], ['家', 'jiā'],
  ['学校', 'xuéxiào'], ['医生', 'yīshēng'], ['飞机', 'fēijī'], ['名字', 'míngzi'], ['苹果', 'píngguǒ'], ['电视', 'diànshì']
];

export function Tones({ vocab, onLocked, onExit, rounds = 12 }) {
  const words = useMemo(() => {
    const mine = (vocab || []).map((c) => [c.data.hanzi, c.data.pinyin]).filter(([h, p]) => h && syllables(p).length === [...h].length);
    const pool = [...mine, ...BASE_WORDS].filter(([h, p]) => !/[不一]/.test(h) && !(syllables(p).filter((s) => s.tone === 3).length > 1));
    const uniq = [...new Map(pool.map((w) => [w[0], w])).values()];
    return uniq.sort(() => Math.random() - 0.5).slice(0, rounds);
  }, [vocab, rounds]);
  const [i, setI] = useState(0);
  const [picks, setPicks] = useState([]);
  const [score, setScore] = useState(0);
  const [checked, setChecked] = useState(false);
  const [finished, setFinished] = useState(false);
  const timer = useElapsed();
  const { run } = useCall(onLocked);
  const word = words[i];
  const syl = word ? syllables(word[1]) : [];

  useEffect(() => {
    setPicks([]);
    setChecked(false);
    if (word) setTimeout(() => speak(word[0], true), 200);
  }, [i, word]);

  const pick = (tone) => {
    if (checked || !word) return;
    const next = [...picks, tone];
    setPicks(next);
    if (next.length >= syl.length) {
      setChecked(true);
      if (next.every((t, k) => t === syl[k].tone)) setScore((s) => s + 1);
    }
  };
  const advance = () => {
    if (i + 1 >= words.length) {
      setFinished(true);
      run(() => study('/tones', { total: words.length, correct: score, ms: timer.since() }));
    } else setI(i + 1);
  };
  useKeys({ 1: () => pick(1), 2: () => pick(2), 3: () => pick(3), 4: () => pick(4), 5: () => pick(5), r: () => word && speak(word[0], true), Enter: () => checked && advance(), Space: () => checked && advance() }, [i, picks, checked]);

  if (!hasChineseVoice()) {
    return (
      <Panel title="Treino de tons">
        <p className="idl-empty">Este navegador não tem voz em chinês. No Chrome do Windows ou do Mac ela vem instalada; no Windows, dá para adicionar em Configurações → Hora e idioma → Fala.</p>
      </Panel>
    );
  }
  if (finished) {
    return (
      <Panel title="Treino de tons" className="idl-review">
        <div className="idl-review-end">
          <h2>{score} de {words.length}</h2>
          <p className="idl-mono">{score >= words.length * 0.8 ? 'Ouvido afiado.' : 'Repita amanhã: tom se aprende ouvindo muito.'}</p>
          <div className="idl-row">
            <button className="idl-btn" onClick={onExit}>Voltar</button>
            <button className="idl-btn primary" onClick={() => (setI(0), setScore(0), setFinished(false), timer.reset())}>
              <RotateCcw size={13} /> De novo
            </button>
          </div>
        </div>
      </Panel>
    );
  }
  return (
    <Panel title="Treino de tons" right={<span className="idl-mono">{i + 1}/{words.length} · {score} certas</span>} className="idl-review">
      <div className="idl-review-mode">
        <Ear size={13} /> Ouvir <span>Marque o tom de cada sílaba (teclas 1–5; R repete).</span>
      </div>
      <div className="idl-review-card">
        <button className="idl-review-listen" onClick={() => speak(word[0], true)}>
          <Ear size={34} />
          <span className="idl-mono">ouvir de novo (R)</span>
        </button>
        <div className="idl-tone-slots">
          {syl.map((s, k) => {
            const p = picks[k];
            const cls = checked ? (p === s.tone ? 'good' : 'bad') : p ? 'on' : '';
            return (
              <div key={k} className={`idl-tone-slot ${cls}`}>
                <b>{checked ? s.s : p ? p : '?'}</b>
                {checked && p !== s.tone && <small>você: {p}</small>}
              </div>
            );
          })}
        </div>
        {checked && (
          <p className="idl-review-pt">
            {word[0]} · {word[1]} <Say text={word[0]} />
          </p>
        )}
      </div>
      {!checked ? (
        <div className="idl-review-actions grades">
          {[1, 2, 3, 4, 5].map((t) => (
            <button key={t} className="idl-grade" onClick={() => pick(t)}>
              <b>{t === 5 ? '·' : t}</b>
              <small>{TONE_NAMES[t]}</small>
            </button>
          ))}
        </div>
      ) : (
        <div className="idl-review-actions">
          <button className="idl-btn primary" onClick={advance}>Próxima <kbd>enter</kbd></button>
        </div>
      )}
    </Panel>
  );
}

/* ---------------------------------------------------------- escrita livre */

export function Writing({ vocab, onExit }) {
  const list = (vocab || []).filter((c) => /\p{Script=Han}/u.test(c.data.hanzi || ''));
  const [i, setI] = useState(0);
  const [ok, setOk] = useState(null);
  const w = list[i]?.data;
  useEffect(() => setOk(null), [i]);
  if (!w) {
    return (
      <Panel title="Escrita">
        <p className="idl-empty">As palavras das aulas concluídas aparecem aqui para treinar a escrita.</p>
        <button className="idl-btn" onClick={onExit}>Voltar</button>
      </Panel>
    );
  }
  return (
    <Panel title="Escrita" right={<span className="idl-mono">{i + 1}/{list.length}</span>} className="idl-review">
      <div className="idl-review-mode">
        <PenLine size={13} /> Escrever <span>Escreva de memória; depois de 2 erros no mesmo traço aparece a dica.</span>
      </div>
      <div className="idl-review-card">
        <p className="idl-review-pt">{w.pt}</p>
        <p className="idl-pinyin">
          {w.pinyin} <Say text={w.hanzi} />
        </p>
        <WordPad word={w.hanzi} size={150} onDone={(m) => setOk(m)} />
        {ok !== null && <p className={`idl-mono ${ok ? '' : 'good'}`}>{ok ? `${ok} erro(s) — escreva de novo amanhã` : 'sem erros'}</p>}
      </div>
      <div className="idl-review-actions">
        <button className="idl-btn" onClick={() => setI((i - 1 + list.length) % list.length)}>Anterior</button>
        <button className="idl-btn primary" onClick={() => setI((i + 1) % list.length)}>Próxima</button>
      </div>
    </Panel>
  );
}

export function useVocab(onLocked, deps = []) {
  const [vocab, setVocab] = useState(null);
  const { run } = useCall(onLocked);
  useEffect(() => {
    run(async () => setVocab(await study('/vocab')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return vocab;
}

export const Loading = () => (
  <p className="idl-empty center">
    <LoaderCircle size={16} className="idl-spin" /> carregando…
  </p>
);



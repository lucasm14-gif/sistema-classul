import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Eye, ImageIcon, LoaderCircle, RotateCcw } from 'lucide-react';
import { Rich, LETTERS, useKeys, study } from './kit';

// Os passos da aula interativa do ENEM. Cada um só libera o próximo quando o aluno
// interage: chuta, acerta, completa, liga, ordena, mexe no gráfico. Quem os coloca em
// sequência é a Aula.jsx.

// ---------- utilidades ----------

/** Embaralha com semente fixa (não muda a cada render) e garante ordem diferente da original. */
function shuffled(arr, seed) {
  const out = arr.map((v, i) => ({ v, i }));
  let s = seed || 1;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  if (out.length > 1 && out.every((o, k) => o.i === k)) out.push(out.shift());
  return out;
}
const seedOf = (str) => [...String(str)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 100000, 7);

const norm = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/[^a-z0-9.%/+\-]/g, '');

// ---------- expressões do gráfico (sem eval) ----------

const FUNCS = { sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, abs: Math.abs, log: Math.log10, ln: Math.log, exp: Math.exp };

/** "a*x^2 + 2x - sqrt(x)" → (vars) => número. Lança erro se não entender. */
export function compileExpr(src) {
  const toks = [];
  const re = /\s*(\d+(?:[.,]\d+)?|[a-z_][a-z0-9_]*|[-+*/^(),])/giy;
  let m;
  let pos = 0;
  const s = String(src);
  while (pos < s.length) {
    re.lastIndex = pos;
    m = re.exec(s);
    if (!m) {
      if (/^\s*$/.test(s.slice(pos))) break;
      throw new Error('expressão');
    }
    toks.push(m[1].replace(',', '.'));
    pos = re.lastIndex;
  }
  // Multiplicação implícita: 2x, 2(x), x(…), )(, )x
  const isVal = (t) => /^[\d.]+$/.test(t) || (/^[a-z_]/i.test(t) && !FUNCS[t.toLowerCase()]) || t === ')';
  const isStart = (t) => /^[\d.]+$/.test(t) || /^[a-z_]/i.test(t) || t === '(';
  const T = [];
  toks.forEach((t, i) => {
    if (i && isVal(toks[i - 1]) && isStart(t)) T.push('*');
    T.push(t);
  });
  let i = 0;
  const peek = () => T[i];
  const eat = (t) => {
    if (T[i] !== t) throw new Error('expressão');
    i++;
  };
  const prec = { '+': 1, '-': 1, '*': 2, '/': 2, '^': 4 };
  function atom() {
    const t = T[i++];
    if (t === undefined) throw new Error('expressão');
    if (t === '-') {
      const a = parse(3);
      return (v) => -a(v);
    }
    if (t === '+') return parse(3);
    if (t === '(') {
      const e = parse(0);
      eat(')');
      return e;
    }
    if (/^[\d.]+$/.test(t)) {
      const n = Number(t);
      return () => n;
    }
    const name = t.toLowerCase();
    if (FUNCS[name]) {
      eat('(');
      const a = parse(0);
      eat(')');
      return (v) => FUNCS[name](a(v));
    }
    if (name === 'pi') return () => Math.PI;
    if (name === 'e') return () => Math.E;
    return (v) => {
      if (t in v) return v[t];
      if (name in v) return v[name];
      throw new Error(`variável ${t}`);
    };
  }
  function parse(min) {
    let left = atom();
    for (;;) {
      const op = peek();
      const p = prec[op];
      if (!p || p < min) return left;
      i++;
      const right = parse(op === '^' ? p : p + 1);
      const l = left;
      left =
        op === '+' ? (v) => l(v) + right(v) : op === '-' ? (v) => l(v) - right(v) : op === '*' ? (v) => l(v) * right(v) : op === '/' ? (v) => l(v) / right(v) : (v) => l(v) ** right(v);
    }
  }
  const fn = parse(0);
  if (i !== T.length) throw new Error('expressão');
  return fn;
}

const stepOf = (range) => (range <= 2 ? 0.01 : range <= 20 ? 0.1 : range <= 200 ? 1 : 10);

/** 100*(1+i)^x vira 100·(1+i) com o x de expoente. */
const bonita = (e) => {
  const t = String(e).replace(/\((-?[\d,]+)\)/g, (_, n) => (n.startsWith('-') ? `(${n})` : n)).replace(/\s*\*\s*/g, ' · ').replace(/sqrt\(/g, '√(');
  return t.split(/\^(\([^()]*\)|-?[\w,]+)/).map((x, i) => (i % 2 ? <sup key={i}>{x.replace(/^\((.*)\)$/, '$1')}</sup> : x));
};
const fmt = (n) => {
  if (!Number.isFinite(n)) return '—';
  const a = Math.abs(n);
  return (a >= 1000 || (a > 0 && a < 0.01) ? n.toPrecision(3) : String(Math.round(n * 100) / 100)).replace('.', ',');
};

// ---------- peças ----------

const Kicker = ({ children }) => <p className="est-pede">{children}</p>;

function Options({ opcoes, onPick, state, disabled, active }) {
  useKeys(
    Object.fromEntries(
      opcoes.flatMap((_, k) => [
        [LETTERS[k].toLowerCase(), () => active && !disabled && onPick(k)],
        [String(k + 1), () => active && !disabled && onPick(k)]
      ])
    ),
    [active, disabled, opcoes.length]
  );
  return (
    <ol className="est-alts">
      {opcoes.map((o, k) => (
        <li key={k}>
          <button className={state(k)} disabled={disabled} onClick={() => onPick(k)}>
            <b>{LETTERS[k]}</b>
            <span>
              <Rich text={o} />
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

function Feedback({ ok, children }) {
  return <div className={`est-ix-fb ${ok === true ? 'ok' : ok === false ? 'no' : ''}`}>{children}</div>;
}

// ---------- passos ----------

function ConceptImage({ img, onRetry, alt }) {
  const [zoom, setZoom] = useState(false);
  if (img?.status === 'pronta')
    return (
      <>
        <figure className="est-ix-img" onClick={() => setZoom(true)} title="Ampliar">
          <img src={img.src} alt={alt} />
        </figure>
        {zoom && (
          <div className="est-ix-zoom" onClick={() => setZoom(false)}>
            <img src={img.src} alt={alt} />
          </div>
        )}
      </>
    );
  if (img?.status === 'erro')
    return (
      <div className="est-ix-img wait">
        <span>Não consegui desenhar esta ilustração.</span>
        <button className="est-bt p liso" onClick={onRetry}>
          <RotateCcw size={12} /> Tentar de novo
        </button>
      </div>
    );
  return (
    <div className="est-ix-img wait">
      <ImageIcon size={16} />
      <span>{img?.status === 'gerando' ? 'Desenhando a ilustração…' : 'Ilustração na fila…'}</span>
      <small>uns 45 segundos; pode seguir</small>
    </div>
  );
}

function Ideia({ p, onDone, img, onRetryImg }) {
  useEffect(() => {
    onDone(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <Kicker>A ideia</Kicker>
      {p.titulo && <h3 className="est-ix-title">{p.titulo}</h3>}
      {p.imagem && <ConceptImage img={img} onRetry={onRetryImg} alt={p.imagem} />}
      <Rich text={p.texto} className="est-ix-text" />
      {p.exemplo && (
        <div className="est-ix-example">
          <span>no dia a dia</span>
          {p.exemplo}
        </div>
      )}
    </>
  );
}

function Prever({ p, done, onDone, active }) {
  const [pick, setPick] = useState(done ? p.correta : null);
  const choose = (k) => {
    if (pick != null) return;
    setPick(k);
    onDone(k === p.correta);
  };
  return (
    <>
      <Kicker>Chute antes de aprender</Kicker>
      <Rich text={p.pergunta} className="est-ix-q" />
      <Options
        opcoes={p.opcoes}
        active={active}
        disabled={pick != null}
        onPick={choose}
        state={(k) => (pick == null ? '' : k === p.correta ? 'right' : k === pick ? 'wrong' : 'dim')}
      />
      {pick != null && (
        <Feedback ok={pick === p.correta}>
          <b>{pick === p.correta ? 'Boa intuição!' : 'Normal errar aqui. É isso que a aula vai mostrar.'}</b>
          {p.revela && <Rich text={p.revela} />}
        </Feedback>
      )}
    </>
  );
}

function Checar({ p, done, onDone, active }) {
  const [wrong, setWrong] = useState([]);
  const [right, setRight] = useState(Boolean(done));
  const choose = (k) => {
    if (right || wrong.includes(k)) return;
    if (k === p.correta) {
      setRight(true);
      onDone(wrong.length === 0);
    } else setWrong((w) => [...w, k]);
  };
  return (
    <>
      <Kicker>Sua vez</Kicker>
      <Rich text={p.pergunta} className="est-ix-q" />
      <Options
        opcoes={p.opcoes}
        active={active}
        disabled={right}
        onPick={choose}
        state={(k) => (right && k === p.correta ? 'right' : wrong.includes(k) ? 'wrong shake' : right ? 'dim' : '')}
      />
      {!right && wrong.length > 0 && (
        <Feedback ok={false}>
          <b>Ainda não.</b> {p.dica || 'Releia a ideia anterior e tente outra.'}
        </Feedback>
      )}
      {right && (
        <Feedback ok>
          <b>{wrong.length ? 'Isso! Chegou lá.' : 'Certo de primeira!'}</b>
          {p.porque && <Rich text={p.porque} />}
        </Feedback>
      )}
    </>
  );
}

function Resolvido({ p, done, onDone, active }) {
  const [shown, setShown] = useState(done ? p.etapas.length : 0);
  const next = () => {
    if (shown >= p.etapas.length) return;
    const n = shown + 1;
    setShown(n);
    if (n === p.etapas.length) onDone(true);
  };
  useKeys({ Space: () => active && next() }, [active, shown]);
  return (
    <>
      <Kicker>Exemplo resolvido: pense em cada etapa antes de abrir</Kicker>
      <div className="est-ix-problem">
        <Rich text={p.enunciado} />
      </div>
      <ol className="est-ix-steps">
        {p.etapas.map((e, k) => (
          <li key={k} className={k < shown ? 'open' : k === shown ? 'next' : 'hidden'}>
            <span className="n">{k + 1}</span>
            <div>
              {e.pergunta && <p className="ask">{e.pergunta}</p>}
              {k < shown ? (
                <Rich text={e.faz} className="do" />
              ) : k === shown ? (
                <button className="est-bt p liso" onClick={next}>
                  <Eye size={13} /> Pensei. Mostrar <kbd>espaço</kbd>
                </button>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      {shown === p.etapas.length && p.resposta && (
        <Feedback ok>
          <b>Resposta:</b> {p.resposta}
        </Feedback>
      )}
    </>
  );
}

function Completar({ p, done, onDone, active }) {
  const [val, setVal] = useState(done ? p.resposta : '');
  const [tries, setTries] = useState(0);
  const [state, setState] = useState(done ? 'ok' : null); // ok | no | shown
  const input = useRef(null);
  useEffect(() => {
    if (active && !done) input.current?.focus({ preventScroll: true });
  }, [active, done]);
  const [a, b] = p.frase.split(/_{3,}/);
  const check = () => {
    if (!val.trim() || state === 'ok' || state === 'shown') return;
    const okSet = [p.resposta, ...(p.aceitas || [])].map(norm);
    const ok = okSet.includes(norm(val)) || okSet.some((x) => x && norm(val).replace(/[.%]/g, '') === x.replace(/[.%]/g, ''));
    if (ok) {
      setState('ok');
      input.current?.blur(); // o próximo Enter já avança
      onDone(tries === 0);
    } else {
      setTries((t) => t + 1);
      setState('no');
    }
  };
  const reveal = () => {
    setVal(p.resposta);
    setState('shown');
    input.current?.blur();
    onDone(false);
  };
  return (
    <>
      <Kicker>Complete</Kicker>
      <p className="est-ix-fill">
        {a}
        <input
          ref={input}
          className={`est-ix-blank ${state === 'ok' ? 'ok' : state === 'no' ? 'no shake' : state === 'shown' ? 'shown' : ''}`}
          value={val}
          size={Math.max(4, val.length + 1, Math.min(18, p.resposta.length + 2))}
          disabled={state === 'ok' || state === 'shown'}
          onChange={(e) => (setVal(e.target.value), state === 'no' && setState(null))}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), e.stopPropagation(), check())}
          placeholder="?"
        />
        {b}
      </p>
      {state !== 'ok' && state !== 'shown' && (
        <div className="est-ix-row">
          <button className="est-bt p" disabled={!val.trim()} onClick={check}>
            Verificar
          </button>
          {tries >= 2 && (
            <button className="est-bt p liso" onClick={reveal}>
              <Eye size={13} /> Ver resposta
            </button>
          )}
          {state === 'no' && <span className="est-mini ruim">Não é isso. Tente de novo.</span>}
        </div>
      )}
      {(state === 'ok' || state === 'shown') && (
        <Feedback ok={state === 'ok'}>
          <b>{state === 'ok' ? 'Isso!' : `Era “${p.resposta}”.`}</b>
          {p.porque && <Rich text={p.porque} />}
        </Feedback>
      )}
    </>
  );
}

function VF({ p, done, onDone }) {
  const [ans, setAns] = useState(() => (done ? p.itens.map((it) => it.v) : p.itens.map(() => null)));
  const firstOk = useRef(true);
  const reported = useRef(Boolean(done));
  const pick = (k, v) => {
    if (ans[k] != null) return;
    if (v !== p.itens[k].v) firstOk.current = false;
    setAns((cur) => (cur[k] != null ? cur : cur.map((x, j) => (j === k ? v : x))));
  };
  useEffect(() => {
    if (!reported.current && ans.every((x) => x != null)) {
      reported.current = true;
      onDone(firstOk.current);
    }
  }, [ans]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <Kicker>Verdadeiro ou falso?</Kicker>
      <ul className="est-ix-vf">
        {p.itens.map((it, k) => {
          const a = ans[k];
          const ok = a != null && a === it.v;
          return (
            <li key={k} className={a == null ? '' : ok ? 'ok' : 'no'}>
              <p>{it.texto}</p>
              <div className="btns">
                {[true, false].map((v) => (
                  <button key={String(v)} disabled={a != null} className={a === v ? (ok ? 'right' : 'wrong') : a != null && it.v === v ? 'right ghost' : ''} onClick={() => pick(k, v)}>
                    {v ? 'V' : 'F'}
                  </button>
                ))}
              </div>
              {a != null && it.porque && <small>{ok ? '✓ ' : '✗ '}{it.porque}</small>}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Ligar({ p, done, onDone }) {
  const right = useMemo(() => shuffled(p.pares.map((x) => x[1]), seedOf(p.pares[0][0])), [p]);
  const [matched, setMatched] = useState(() => (done ? p.pares.map((_, i) => i) : []));
  const [sel, setSel] = useState(null);
  const [bad, setBad] = useState(null);
  const misses = useRef(0);
  const tudo = matched.length === p.pares.length; // no fim, cada par fica na mesma linha
  const tryMatch = (ri) => {
    if (sel == null) return;
    if (right[ri].i === sel) {
      const n = [...matched, sel];
      setMatched(n);
      setSel(null);
      if (n.length === p.pares.length) onDone(misses.current === 0);
    } else {
      misses.current++;
      setBad(ri);
      setTimeout(() => setBad(null), 450);
    }
  };
  return (
    <>
      <Kicker>Ligue os pares</Kicker>
      {p.titulo && <h3 className="est-ix-title">{p.titulo}</h3>}
      <p className="est-nota" style={{ marginTop: 0 }}>Escolha um termo e depois no que ele significa.</p>
      <div className="est-ix-match">
        <div>
          {p.pares.map(([a], i) => (
            <button key={i} className={matched.includes(i) ? 'done' : sel === i ? 'sel' : ''} disabled={matched.includes(i)} onClick={() => setSel(sel === i ? null : i)}>
              {a}
            </button>
          ))}
        </div>
        <div>
          {(tudo ? [...right].sort((a, b) => a.i - b.i) : right).map((r, ri) => (
            <button key={ri} className={matched.includes(r.i) ? 'done' : bad === ri ? 'bad shake' : ''} disabled={matched.includes(r.i) || sel == null} onClick={() => tryMatch(ri)}>
              {r.v}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

function Ordenar({ p, done, onDone }) {
  const pool = useMemo(() => shuffled(p.itens, seedOf(p.itens.join())), [p]);
  const [placed, setPlaced] = useState(() => (done ? p.itens.map((_, i) => i) : []));
  const [bad, setBad] = useState(null);
  const misses = useRef(0);
  const place = (orig) => {
    if (orig === placed.length) {
      const n = [...placed, orig];
      setPlaced(n);
      if (n.length === p.itens.length) onDone(misses.current === 0);
    } else {
      misses.current++;
      setBad(orig);
      setTimeout(() => setBad(null), 450);
    }
  };
  return (
    <>
      <Kicker>Coloque em ordem</Kicker>
      {p.titulo && <h3 className="est-ix-title">{p.titulo}</h3>}
      <ol className="est-ix-order">
        {p.itens.map((it, k) => (
          <li key={k} className={k < placed.length ? 'on' : ''}>
            <span className="n">{k + 1}</span>
            {k < placed.length ? it : <span className="slot" />}
          </li>
        ))}
      </ol>
      {placed.length < p.itens.length && (
        <div className="est-ix-pool">
          {pool
            .filter((o) => !placed.includes(o.i))
            .map((o) => (
              <button key={o.i} className={bad === o.i ? 'bad shake' : ''} onClick={() => place(o.i)}>
                {o.v}
              </button>
            ))}
        </div>
      )}
      {placed.length === p.itens.length && <Feedback ok><b>{misses.current ? 'Ordem certa!' : 'Perfeito, de primeira!'}</b></Feedback>}
    </>
  );
}

function Fluxo({ p, onDone }) {
  const [lit, setLit] = useState(0);
  useEffect(() => {
    onDone(true);
    const t = setInterval(() => setLit((n) => (n >= p.itens.length ? n : n + 1)), 420);
    return () => clearInterval(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const n = p.itens.length;
  if (p.ciclo && n >= 3) {
    const R = 120;
    const W = 340;
    const pos = p.itens.map((_, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      return [W / 2 + R * Math.cos(a), W / 2 + R * Math.sin(a)];
    });
    return (
      <>
        <Kicker>Ciclo</Kicker>
        {p.titulo && <h3 className="est-ix-title">{p.titulo}</h3>}
        <div className="est-ix-cycle" style={{ width: W, height: W }}>
          <svg width={W} height={W} viewBox={`0 0 ${W} ${W}`}>
            <defs>
              <marker id="est-seta" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" fill="currentColor" />
              </marker>
            </defs>
            {pos.map((_, i) => {
              const a0 = -Math.PI / 2 + (i * 2 * Math.PI) / n + 0.32;
              const a1 = -Math.PI / 2 + ((i + 1) * 2 * Math.PI) / n - 0.32;
              const x0 = W / 2 + R * Math.cos(a0);
              const y0 = W / 2 + R * Math.sin(a0);
              const x1 = W / 2 + R * Math.cos(a1);
              const y1 = W / 2 + R * Math.sin(a1);
              return <path key={i} className={i < lit ? 'on' : ''} d={`M${x0},${y0} A${R},${R} 0 0 1 ${x1},${y1}`} markerEnd="url(#est-seta)" />;
            })}
          </svg>
          {pos.map(([x, y], i) => (
            <span key={i} className={`node ${i < lit ? 'on' : ''}`} style={{ left: x, top: y }}>
              {p.itens[i]}
            </span>
          ))}
        </div>
      </>
    );
  }
  return (
    <>
      <Kicker>Processo</Kicker>
      {p.titulo && <h3 className="est-ix-title">{p.titulo}</h3>}
      <div className="est-ix-flow">
        {p.itens.map((it, i) => (
          <React.Fragment key={i}>
            {i > 0 && <ArrowRight size={16} className={`arr ${i < lit ? 'on' : ''}`} />}
            <span className={`node ${i < lit ? 'on' : ''}`}>{it}</span>
          </React.Fragment>
        ))}
      </div>
    </>
  );
}

function Barras({ p, onDone }) {
  const [grow, setGrow] = useState(false);
  useEffect(() => {
    onDone(true);
    const t = setTimeout(() => setGrow(true), 80);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const maior = Math.max(...p.dados.map((d) => Math.abs(d.valor)), 1e-9);
  const max = p.unidade?.trim() === '%' && maior <= 100 ? 100 : maior; // porcentagem é parte de 100
  return (
    <>
      <Kicker>Comparando</Kicker>
      {p.titulo && <h3 className="est-ix-title">{p.titulo}</h3>}
      <ul className="est-ix-bars">
        {p.dados.map((d, i) => (
          <li key={i}>
            <span className="lbl">{d.rotulo}</span>
            <span className="track">
              <span className="bar" style={{ width: grow ? `${Math.max(1.5, (Math.abs(d.valor) / max) * 100)}%` : 0, transitionDelay: `${i * 90}ms` }} />
            </span>
            <span className="val">
              {fmt(d.valor)}
              {p.unidade ? `${p.unidade.trim() === '%' ? '' : ' '}${p.unidade}` : ''}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Grafico({ p, done, onDone }) {
  const fn = useMemo(() => {
    try {
      return compileExpr(p.expr);
    } catch {
      return null;
    }
  }, [p.expr]);
  const [vals, setVals] = useState(() => Object.fromEntries(p.params.map((q) => [q.nome, q.valor])));
  const [probe, setProbe] = useState(null);
  const touched = useRef(Boolean(done));
  // Sem controles não há o que mexer (e no toque não há mouse): libera na hora.
  useEffect(() => {
    if (!p.params.length || !fn) onDone(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const W = 520;
  const H = 300;
  const PAD = 28;
  const N = 240;

  // Janela vertical fixa (calculada nos extremos dos controles) para ver a curva mudar.
  const [ymin, ymax] = useMemo(() => {
    if (!fn) return [-10, 10];
    const combos = p.params.reduce((acc, q) => acc.flatMap((c) => [q.min, q.valor, q.max].map((v) => ({ ...c, [q.nome]: v }))), [{}]);
    const ys = [];
    for (const c of combos)
      for (let k = 0; k <= 60; k++) {
        const x = p.xmin + ((p.xmax - p.xmin) * k) / 60;
        try {
          const y = fn({ ...c, x });
          if (Number.isFinite(y)) ys.push(y);
        } catch {
          /* fora do domínio */
        }
      }
    if (!ys.length) return [-10, 10];
    ys.sort((a, b) => a - b);
    let lo = ys[Math.floor(ys.length * 0.03)];
    let hi = ys[Math.ceil(ys.length * 0.97) - 1];
    if (lo > 0 && lo < (hi - lo) * 0.6) lo = 0;
    if (hi < 0 && -hi < (hi - lo) * 0.6) hi = 0;
    if (hi - lo < 1e-6) [lo, hi] = [lo - 1, hi + 1];
    const pad = (hi - lo) * 0.12;
    return [lo - pad, hi + pad];
  }, [fn, p]);

  if (!fn) return <p className="est-nota">Não consegui desenhar este gráfico ({p.expr}).</p>;
  const sx = (x) => PAD + ((x - p.xmin) / (p.xmax - p.xmin)) * (W - 2 * PAD);
  const sy = (y) => H - PAD - ((y - ymin) / (ymax - ymin)) * (H - 2 * PAD);
  const at = (x) => {
    try {
      return fn({ ...vals, x });
    } catch {
      return NaN;
    }
  };
  let d = '';
  let pen = false;
  for (let k = 0; k <= N; k++) {
    const x = p.xmin + ((p.xmax - p.xmin) * k) / N;
    const y = at(x);
    if (!Number.isFinite(y) || y < ymin - (ymax - ymin) * 2 || y > ymax + (ymax - ymin) * 2) {
      pen = false;
      continue;
    }
    d += `${pen ? 'L' : 'M'}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`;
    pen = true;
  }
  const ticks = (lo, hi) => {
    const step = 10 ** Math.floor(Math.log10((hi - lo) / 4 || 1));
    const s = [1, 2, 5, 10].map((m) => m * step).find((st) => (hi - lo) / st <= 8) || step * 10;
    const out = [];
    for (let v = Math.ceil(lo / s) * s; v <= hi + 1e-9; v += s) out.push(Math.round(v * 1e6) / 1e6);
    return out;
  };
  const exprShown = p.params.reduce((e, q) => e.replace(new RegExp(`\\b${q.nome}\\b`, 'g'), `(${fmt(vals[q.nome])})`), p.expr);
  const move = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const x = p.xmin + ((px - PAD) / (W - 2 * PAD)) * (p.xmax - p.xmin);
    if (x < p.xmin || x > p.xmax) return setProbe(null);
    setProbe(x);
  };
  return (
    <>
      <Kicker>{p.params.length ? 'Mexa e veja' : 'Leia a curva'}</Kicker>
      {p.titulo && <h3 className="est-ix-title">{p.titulo}</h3>}
      {p.pergunta && <p className="est-ix-text">{p.pergunta}</p>}
      <div className="est-ix-plot">
        <svg viewBox={`0 0 ${W} ${H}`} onMouseMove={move} onMouseLeave={() => setProbe(null)}>
          {ticks(p.xmin, p.xmax).map((v) => (
            <g key={`x${v}`}>
              <line className="grid" x1={sx(v)} x2={sx(v)} y1={PAD} y2={H - PAD} />
              <text className="tick" x={sx(v)} y={H - PAD + 14} textAnchor="middle">{fmt(v)}</text>
            </g>
          ))}
          {ticks(ymin, ymax).map((v) => (
            <g key={`y${v}`}>
              <line className="grid" x1={PAD} x2={W - PAD} y1={sy(v)} y2={sy(v)} />
              <text className="tick" x={PAD - 5} y={sy(v) + 3} textAnchor="end">{fmt(v)}</text>
            </g>
          ))}
          {ymin < 0 && ymax > 0 && <line className="axis" x1={PAD} x2={W - PAD} y1={sy(0)} y2={sy(0)} />}
          {p.xmin < 0 && p.xmax > 0 && <line className="axis" x1={sx(0)} x2={sx(0)} y1={PAD} y2={H - PAD} />}
          <path className="curve" d={d} />
          {probe != null && Number.isFinite(at(probe)) && at(probe) >= ymin && at(probe) <= ymax && (
            <g>
              <line className="probe" x1={sx(probe)} x2={sx(probe)} y1={PAD} y2={H - PAD} />
              <circle className="dot" cx={sx(probe)} cy={sy(at(probe))} r="4.5" />
              <text className="probe-lbl" x={Math.min(sx(probe) + 8, W - 110)} y={Math.max(sy(at(probe)) - 10, PAD + 10)}>
                x={fmt(probe)} · y={fmt(at(probe))}
              </text>
            </g>
          )}
        </svg>
        <p className="est-ix-eq">
          y = <b>{bonita(p.expr)}</b> {p.params.length > 0 && <span>→ y = {bonita(exprShown)}</span>}
        </p>
      </div>
      {p.params.map((q) => (
        <label key={q.nome} className="est-ix-slider">
          <span className="nm">{q.nome}</span>
          <input
            type="range"
            min={q.min}
            max={q.max}
            step={stepOf(q.max - q.min)}
            value={vals[q.nome]}
            onChange={(e) => {
              setVals((v) => ({ ...v, [q.nome]: Number(e.target.value) }));
              if (!touched.current) {
                touched.current = true;
                onDone(true);
              }
            }}
          />
          <span className="v">{fmt(vals[q.nome])}</span>
          {q.rotulo && <small>{q.rotulo}</small>}
        </label>
      ))}
    </>
  );
}

function Explicar({ p, done, onDone, active, topicId, idx }) {
  const [txt, setTxt] = useState('');
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [gaveUp, setGaveUp] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (active && !done) box.current?.focus({ preventScroll: true });
  }, [active, done]);
  const send = async () => {
    if (txt.trim().length < 8 || busy) return;
    setBusy(true);
    setErr('');
    try {
      const r = await study(`/lesson/${topicId}/explain`, { idx, resposta: txt.trim() });
      setRes(r);
      onDone(r.veredito === 'certo');
    } catch (e) {
      setErr(e.message || 'Não consegui corrigir agora.');
    } finally {
      setBusy(false);
    }
  };
  const giveUp = () => {
    setGaveUp(true);
    onDone(false);
  };
  const label = { certo: 'Você já conseguiria ensinar isso.', quase: 'Quase.', errado: 'Ainda não. Vale reler.' };
  const shown = res || gaveUp || done;
  return (
    <>
      <Kicker>Explique com suas palavras</Kicker>
      <Rich text={p.pergunta} className="est-ix-q" />
      <p className="est-nota" style={{ marginTop: 4 }}>Escreva como se ensinasse um amigo, sem voltar nas telas. Se travar, é aí que está o buraco.</p>
      {!shown && (
        <>
          <textarea
            ref={box}
            className="est-campo"
            rows={4}
            value={txt}
            placeholder="Com as minhas palavras…"
            onChange={(e) => setTxt(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && (e.preventDefault(), send())}
          />
          <div className="est-ix-row">
            <button className="est-bt p" disabled={busy || txt.trim().length < 8} onClick={send}>
              {busy ? <LoaderCircle size={13} className="est-gira" /> : <Check size={13} />} {busy ? 'Corrigindo…' : 'Enviar'} <kbd>⌘ enter</kbd>
            </button>
            <button className="est-bt p liso" disabled={busy} onClick={giveUp}>
              Não sei explicar
            </button>
            {err && <span className="est-mini ruim">{err}</span>}
          </div>
        </>
      )}
      {res && (
        <>
          <blockquote className="est-ix-mine">{txt}</blockquote>
          <Feedback ok={res.veredito === 'certo' ? true : res.veredito === 'errado' ? false : undefined}>
            <b>{label[res.veredito]}</b>
            {res.comentario && <p>{res.comentario}</p>}
            {res.acertou?.length > 0 && <ul className="est-ix-list ok">{res.acertou.map((x, i) => <li key={i}>{x}</li>)}</ul>}
            {res.faltou?.length > 0 && <ul className="est-ix-list no">{res.faltou.map((x, i) => <li key={i}>{x}</li>)}</ul>}
            {res.modelo && (
              <div className="est-ix-model">
                <span>uma boa explicação</span>
                {res.modelo}
              </div>
            )}
          </Feedback>
        </>
      )}
      {!res && (gaveUp || done) && (
        <Feedback>
          <b>Uma boa explicação passa por:</b>
          <ul className="est-ix-list">{p.chave.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </Feedback>
      )}
    </>
  );
}

/** Ilustrações da aula, uma por vez (cada uma ~45 s na VPS), consultando a cada 5 s. */
export function useLessonImages(topicId, passos) {
  const [imgs, setImgs] = useState({});
  const [nonce, setNonce] = useState(0);
  const wanted = passos.map((p, i) => (p.imagem ? i : -1)).filter((i) => i >= 0).join(',');
  const retryRef = useRef(new Set());
  useEffect(() => {
    let alive = true;
    const list = wanted ? wanted.split(',').map(Number) : [];
    (async () => {
      for (const idx of list) {
        let tries = 0;
        while (alive && tries++ < 60) {
          let r;
          try {
            const retry = retryRef.current.has(idx);
            retryRef.current.delete(idx);
            r = await study(`/lesson/${topicId}/image`, { idx, retry });
          } catch (e) {
            r = { status: 'erro', erro: e.message };
          }
          if (!alive) return;
          setImgs((m) => ({ ...m, [idx]: r }));
          if (r.status !== 'gerando') break;
          await new Promise((res) => setTimeout(res, 5000));
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [topicId, wanted, nonce]);
  const retry = (idx) => {
    retryRef.current.add(idx);
    setImgs((m) => ({ ...m, [idx]: { status: 'gerando' } }));
    setNonce((n) => n + 1);
  };
  return [imgs, retry];
}

export const PASSOS = { explicar: Explicar, ideia: Ideia, prever: Prever, checar: Checar, resolvido: Resolvido, completar: Completar, vf: VF, ligar: Ligar, ordenar: Ordenar, fluxo: Fluxo, barras: Barras, grafico: Grafico };
export const PONTUA = new Set(['checar', 'completar', 'vf', 'ligar', 'ordenar', 'explicar']);

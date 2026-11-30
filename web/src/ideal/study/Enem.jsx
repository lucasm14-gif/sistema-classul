import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Clock, LoaderCircle, Sparkles, Flag, BookOpen, Send } from 'lucide-react';
import { Panel } from '../ui';
import {
  study, useCall, useKeys, Rich, LETTERS, AREA_LABEL, DISCIPLINES, YEARS, enemRef, drawQuestions, enemText, enemQuestion, useElapsed, mmss, dm
} from './kit';

// ENEM no PC: questões reais (2009–2023), simulado cronometrado, caderno de erros
// com repetição espaçada e redação corrigida pelo Hermes nas 5 competências.

const PACE_MS = 3 * 60 * 1000; // ritmo da prova: ~3 min por questão

/* ---------------------------------------------------------- uma questão real */

export function RealQuestion({ q, chosen, onChoose, reveal, number, explain, onExplain, explaining, locked }) {
  useKeys(Object.fromEntries(LETTERS.map((l) => [l.toLowerCase(), () => !locked && onChoose?.(l)])), [q?.year, q?.index, locked]);
  if (!q) return null;
  return (
    <div className="idl-q real">
      <div className="idl-q-head">
        {number != null && <span className="idl-chip">{number}</span>}
        <span className="idl-mono">
          ENEM {q.year} · questão {q.index} · {AREA_LABEL[q.discipline]}
          {q.language ? ` · ${q.language === 'ingles' ? 'inglês' : 'espanhol'}` : ''}
        </span>
      </div>
      {q.context && <Rich text={q.context} className="idl-q-context" />}
      {q.alternativesIntroduction && <Rich text={q.alternativesIntroduction} className="idl-q-ask" />}
      <ol className="idl-alts">
        {q.alternatives.map((a) => {
          const cls = reveal ? (a.letter === q.correctAlternative ? 'right' : a.letter === chosen ? 'wrong' : 'dim') : a.letter === chosen ? 'picked' : '';
          return (
            <li key={a.letter}>
              <button className={cls} disabled={locked} onClick={() => onChoose?.(a.letter)}>
                <b>{a.letter}</b>
                <span>
                  {a.text && <Rich text={a.text} />}
                  {a.file && <img src={a.file} alt={`alternativa ${a.letter}`} className="idl-q-img alt" loading="lazy" />}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {reveal && onExplain && !explain && (
        <button className="idl-btn" disabled={explaining} onClick={onExplain}>
          {explaining ? <LoaderCircle size={13} className="idl-spin" /> : <Sparkles size={13} />} {explaining ? 'O Hermes está resolvendo…' : 'Resolver com o Hermes'}
        </button>
      )}
      {explain && <Explanation e={explain} />}
    </div>
  );
}

function Explanation({ e }) {
  return (
    <div className="idl-q-explain">
      {e.conceito && <p className="idl-kicker">{e.conceito}</p>}
      <Rich text={e.explicacao} />
      {e.erro && (
        <div className="idl-q-trap">
          <b>A armadilha:</b> <Rich text={e.erro} />
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------- treino */

export function Practice({ state, onLocked, onChanged, onOpenTopic, presetDiscipline }) {
  const [disc, setDisc] = useState(presetDiscipline ? [presetDiscipline] : DISCIPLINES);
  const [years, setYears] = useState(YEARS.slice(0, 8));
  const [list, setList] = useState(null);
  const [i, setI] = useState(0);
  const [chosen, setChosen] = useState(null);
  const [revealed, setRevealed] = useState(false);
  const [explains, setExplains] = useState({});
  const [score, setScore] = useState({ n: 0, ok: 0 });
  const { busy, error, run } = useCall(onLocked);
  const ex = useCall(onLocked);
  const timer = useElapsed(Boolean(list) && !revealed);
  const seen = useRef(new Set());

  const start = () =>
    run(async () => {
      const qs = await drawQuestions({ n: 20, disciplines: disc, years, exclude: seen.current });
      if (!qs.length) throw new Error('Nenhuma questão encontrada com esses filtros.');
      setList(qs);
      setI(0);
      setChosen(null);
      setRevealed(false);
      setScore({ n: 0, ok: 0 });
      timer.reset();
    });
  const q = list?.[i];
  const confirm = () =>
    run(async () => {
      if (!chosen || revealed) return;
      const ok = chosen === q.correctAlternative;
      setRevealed(true);
      seen.current.add(enemRef(q));
      setScore((s) => ({ n: s.n + 1, ok: s.ok + (ok ? 1 : 0) }));
      await study('/attempt', { ref: enemRef(q), discipline: q.discipline, year: q.year, index: q.index, chosen, correct: q.correctAlternative, ok, ms: timer.since() });
      onChanged?.();
    });
  const next = () => {
    if (i + 1 >= list.length) return start();
    setI(i + 1);
    setChosen(null);
    setRevealed(false);
    timer.reset();
  };
  const explain = () =>
    ex.run(async () => {
      const t = enemText(q);
      const out = await study('/explain', { ref: enemRef(q), area: AREA_LABEL[q.discipline], ...t, correta: q.correctAlternative, escolha: chosen });
      setExplains((e) => ({ ...e, [enemRef(q)]: out }));
    });
  useKeys({ Enter: () => (revealed ? next() : confirm()) }, [revealed, chosen, i, list]);

  if (!list) {
    return (
      <Panel title="Questões reais do ENEM" className="idl-setup">
        <p className="idl-note" style={{ marginTop: 0 }}>
          Provas oficiais de 2009 a 2023, misturadas entre anos e assuntos (intercalar treina reconhecer o tipo de questão, como na prova).
          Errou? Vai para o caderno de erros e volta em 1 dia.
        </p>
        <Filters disc={disc} setDisc={setDisc} years={years} setYears={setYears} />
        <button className="idl-btn primary" disabled={busy || !disc.length || !years.length} onClick={start}>
          {busy ? <LoaderCircle size={14} className="idl-spin" /> : <ArrowRight size={14} />} Começar 20 questões
        </button>
        {error && <p className="idl-error">{error}</p>}
      </Panel>
    );
  }
  const e = explains[q ? enemRef(q) : ''];
  return (
    <div className="idl-practice">
      <div className="idl-lesson-top">
        <button className="idl-btn" onClick={() => setList(null)}>
          <ArrowLeft size={14} /> Filtros
        </button>
        <span className="idl-mono">
          {i + 1}/{list.length} · {score.ok}/{score.n} certas
        </span>
        <span className={`idl-mono ${timer.ms > PACE_MS && !revealed ? 'bad' : ''}`}>
          <Clock size={11} /> {mmss(timer.ms)} <small>(meta 3:00)</small>
        </span>
      </div>
      <Panel>
        <RealQuestion
          q={q}
          chosen={chosen}
          onChoose={(l) => !revealed && setChosen(l)}
          reveal={revealed}
          locked={revealed}
          explain={e}
          explaining={ex.busy}
          onExplain={explain}
        />
        {e?.tema_id && state?.curriculum && (
          <button className="idl-link" onClick={() => onOpenTopic(e.tema_id)}>
            <BookOpen size={11} /> rever a aula: {state.curriculum.topics.find((t) => t.id === e.tema_id)?.title}
          </button>
        )}
        <div className="idl-review-actions">
          {!revealed ? (
            <button className="idl-btn primary" disabled={!chosen || busy} onClick={confirm}>
              <Check size={14} /> Responder <kbd>enter</kbd>
            </button>
          ) : (
            <button className="idl-btn primary" onClick={next}>
              Próxima <kbd>enter</kbd>
            </button>
          )}
        </div>
        {(error || ex.error) && <p className="idl-error">{error || ex.error}</p>}
      </Panel>
    </div>
  );
}

function Filters({ disc, setDisc, years, setYears }) {
  const toggle = (arr, set, v) => set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  return (
    <div className="idl-filters">
      <div>
        <span className="idl-kicker">ÁREAS</span>
        <div className="idl-pills">
          {DISCIPLINES.map((d) => (
            <button key={d} className={disc.includes(d) ? 'on' : ''} onClick={() => toggle(disc, setDisc, d)}>
              {AREA_LABEL[d]}
            </button>
          ))}
        </div>
      </div>
      <div>
        <span className="idl-kicker">PROVAS</span>
        <div className="idl-pills">
          {YEARS.map((y) => (
            <button key={y} className={years.includes(y) ? 'on' : ''} onClick={() => toggle(years, setYears, y)}>
              {y}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------- simulado */

const SIZES = [
  [10, 'Rápido', '10 questões · 30 min'],
  [45, 'Uma área', '45 questões · 2h15'],
  [90, 'Um dia de prova', '90 questões · 4h30']
];

export function Simulado({ onLocked, onChanged }) {
  const [disc, setDisc] = useState(DISCIPLINES);
  const [years, setYears] = useState(YEARS.slice(0, 6));
  const [size, setSize] = useState(10);
  const [qs, setQs] = useState(null);
  const [answers, setAnswers] = useState({});
  const [i, setI] = useState(0);
  const [finished, setFinished] = useState(false);
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(Date.now());
  const spent = useRef({});
  const qStart = useRef(Date.now());
  const id = useRef('');
  const { busy, error, run } = useCall(onLocked);

  useEffect(() => {
    if (!qs || finished) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [qs, finished]);

  const track = () => {
    const q = qs?.[i];
    if (!q) return;
    const k = enemRef(q);
    spent.current[k] = (spent.current[k] || 0) + (Date.now() - qStart.current);
    qStart.current = Date.now();
  };
  const go = (n) => {
    track();
    setI(Math.max(0, Math.min(qs.length - 1, n)));
  };
  const start = () =>
    run(async () => {
      const list = await drawQuestions({ n: size, disciplines: disc, years });
      if (!list.length) throw new Error('Nenhuma questão encontrada com esses filtros.');
      id.current = `s${Date.now().toString(36)}`;
      spent.current = {};
      setQs(list);
      setAnswers({});
      setI(0);
      setFinished(false);
      setDeadline(Date.now() + list.length * PACE_MS);
      qStart.current = Date.now();
    });
  const finish = () =>
    run(async () => {
      track();
      setFinished(true);
      const send = (q) => {
        const chosen = answers[enemRef(q)] || '';
        return study('/attempt', {
          ref: enemRef(q), discipline: q.discipline, year: q.year, index: q.index, chosen, correct: q.correctAlternative,
          ok: chosen === q.correctAlternative, ms: spent.current[enemRef(q)] || 0, mode: 'simulado', simulado: id.current
        });
      };
      for (let k = 0; k < qs.length; k += 8) await Promise.all(qs.slice(k, k + 8).map(send));
      onChanged?.();
    });
  useEffect(() => {
    if (qs && !finished && deadline && now >= deadline) finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);
  useKeys({ ArrowRight: () => qs && !finished && go(i + 1), ArrowLeft: () => qs && !finished && go(i - 1) }, [qs, i, finished]);

  const result = useMemo(() => {
    if (!finished || !qs) return null;
    const by = {};
    for (const q of qs) {
      const a = (by[q.discipline] ||= { n: 0, ok: 0, ms: 0 });
      a.n++;
      if (answers[enemRef(q)] === q.correctAlternative) a.ok++;
      a.ms += spent.current[enemRef(q)] || 0;
    }
    return by;
  }, [finished, qs, answers]);

  if (!qs) {
    return (
      <Panel title="Simulado" className="idl-setup">
        <p className="idl-note" style={{ marginTop: 0 }}>
          Questões reais, cronômetro no ritmo da prova (3 min por questão) e sem ver a resposta até o fim — o mais perto do dia do ENEM.
          Faça um por semana; os erros vão para o caderno.
        </p>
        <div className="idl-sizes">
          {SIZES.map(([n, label, sub]) => (
            <button key={n} className={size === n ? 'on' : ''} onClick={() => setSize(n)}>
              <b>{label}</b>
              <small>{sub}</small>
            </button>
          ))}
        </div>
        <Filters disc={disc} setDisc={setDisc} years={years} setYears={setYears} />
        <button className="idl-btn primary" disabled={busy || !disc.length || !years.length} onClick={start}>
          {busy ? <LoaderCircle size={14} className="idl-spin" /> : <Flag size={14} />} Começar simulado
        </button>
        {error && <p className="idl-error">{error}</p>}
      </Panel>
    );
  }

  if (finished && result) {
    const total = qs.length;
    const ok = qs.filter((q) => answers[enemRef(q)] === q.correctAlternative).length;
    const wrong = qs.filter((q) => answers[enemRef(q)] !== q.correctAlternative);
    return (
      <div className="idl-study">
        <Panel title="Resultado do simulado" right={<button className="idl-btn" onClick={() => setQs(null)}>Novo simulado</button>}>
          <div className="idl-sim-result">
            <div>
              <div className="idl-big">
                {ok}<small>/{total}</small>
              </div>
              <span className="idl-mono">{Math.round((ok / total) * 100)}% de acerto</span>
            </div>
            {Object.entries(result).map(([d, a]) => (
              <div key={d}>
                <span className="idl-kicker">{AREA_LABEL[d].toUpperCase()}</span>
                <div className="idl-big sm">{a.ok}/{a.n}</div>
                <div className="idl-meter"><i style={{ width: `${(a.ok / a.n) * 100}%` }} /></div>
                <span className="idl-mono">{mmss(a.ms / a.n)} por questão</span>
              </div>
            ))}
          </div>
          {busy && <p className="idl-wait"><LoaderCircle size={14} className="idl-spin" /> salvando…</p>}
        </Panel>
        {wrong.length > 0 && (
          <Panel title={`Para rever (${wrong.length})`}>
            <p className="idl-note" style={{ marginTop: 0 }}>Já estão no caderno de erros. Veja a resposta certa de cada uma:</p>
            {wrong.map((q, k) => (
              <details key={enemRef(q)} className="idl-sim-wrong">
                <summary>
                  {k + 1}. ENEM {q.year} · Q{q.index} · {AREA_LABEL[q.discipline]} — você: {answers[enemRef(q)] || 'em branco'}, certa: {q.correctAlternative}
                </summary>
                <RealQuestion q={q} chosen={answers[enemRef(q)]} reveal locked />
              </details>
            ))}
          </Panel>
        )}
      </div>
    );
  }

  const q = qs[i];
  const left = deadline - now;
  const answered = Object.keys(answers).length;
  return (
    <div className="idl-practice">
      <div className="idl-lesson-top">
        <span className="idl-mono">
          {i + 1}/{qs.length} · {answered} respondidas
        </span>
        <span className={`idl-mono ${left < 10 * 60000 ? 'bad' : ''}`}>
          <Clock size={11} /> {mmss(left)} restantes
        </span>
        <button className="idl-btn primary" disabled={busy} onClick={() => (answered < qs.length ? window.confirm(`Faltam ${qs.length - answered} questões. Entregar assim mesmo?`) : true) && finish()}>
          <Flag size={14} /> Entregar
        </button>
      </div>
      <div className="idl-sim-map">
        {qs.map((x, k) => (
          <button key={k} className={`${k === i ? 'on' : ''} ${answers[enemRef(x)] ? 'done' : ''}`} onClick={() => go(k)}>
            {k + 1}
          </button>
        ))}
      </div>
      <Panel>
        <RealQuestion q={q} chosen={answers[enemRef(q)]} onChoose={(l) => setAnswers((a) => ({ ...a, [enemRef(q)]: l }))} number={i + 1} />
        <div className="idl-review-actions">
          <button className="idl-btn" disabled={i === 0} onClick={() => go(i - 1)}>
            <ArrowLeft size={14} /> Anterior
          </button>
          <button className="idl-btn primary" disabled={i === qs.length - 1} onClick={() => go(i + 1)}>
            Próxima <ArrowRight size={14} />
          </button>
        </div>
      </Panel>
    </div>
  );
}

/* ---------------------------------------------------------- caderno de erros */

export function Errors({ state, onLocked, onChanged, onOpenTopic }) {
  const [cards, setCards] = useState(null);
  const [cur, setCur] = useState(null); // { card, q }
  const [chosen, setChosen] = useState(null);
  const [revealed, setRevealed] = useState(false);
  const { busy, error, run } = useCall(onLocked);
  const timer = useElapsed();

  const load = () => run(async () => setCards(await study('/errors')));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const due = (cards || []).filter((c) => new Date(c.due) <= new Date());

  const open = (card) =>
    run(async () => {
      const d = card.data;
      let q = null;
      if (d.fonte === 'enem') {
        const [, year, index, lang] = card.ref.split(':');
        q = await enemQuestion(Number(year), Number(index), lang);
      } else {
        q = {
          ia: true,
          year: '',
          index: '',
          context: d.enunciado,
          alternatives: d.alternativas.map((t, k) => ({ letter: LETTERS[k], text: t })),
          correctAlternative: LETTERS[d.correta]
        };
      }
      setCur({ card, q });
      setChosen(null);
      setRevealed(false);
      timer.reset();
    });
  const confirm = () =>
    run(async () => {
      if (!chosen || revealed) return;
      setRevealed(true);
      const ok = chosen === cur.q.correctAlternative;
      // Acertou de novo depois de um tempo → intervalo cresce; errou → volta logo.
      await study('/review', { id: cur.card.id, grade: ok ? 3 : 1, ms: timer.since() });
      onChanged?.();
    });
  const nextDue = () => {
    const rest = due.filter((c) => c.id !== cur.card.id);
    setCur(null);
    load();
    if (rest[0]) open(rest[0]);
  };
  useKeys({ Enter: () => cur && (revealed ? nextDue() : confirm()) }, [cur, chosen, revealed]);

  if (cur) {
    const d = cur.card.data;
    const ia = cur.q?.ia;
    return (
      <div className="idl-practice">
        <div className="idl-lesson-top">
          <button className="idl-btn" onClick={() => (setCur(null), load())}>
            <ArrowLeft size={14} /> Caderno
          </button>
          <span className="idl-mono">{d.area} · errou {cur.card.lapses + 1}× · {cur.card.reps} revisões</span>
        </div>
        <Panel>
          {ia ? (
            <div className="idl-q real">
              <div className="idl-q-head">
                <span className="idl-mono">questão da aula · {d.tema}</span>
              </div>
              <Rich text={d.enunciado} />
              <ol className="idl-alts">
                {cur.q.alternatives.map((a) => {
                  const cls = revealed ? (a.letter === cur.q.correctAlternative ? 'right' : a.letter === chosen ? 'wrong' : 'dim') : a.letter === chosen ? 'picked' : '';
                  return (
                    <li key={a.letter}>
                      <button className={cls} disabled={revealed} onClick={() => setChosen(a.letter)}>
                        <b>{a.letter}</b> <span>{a.text}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
              {revealed && d.explicacao && <div className="idl-q-explain"><Rich text={d.explicacao} /></div>}
            </div>
          ) : cur.q ? (
            <RealQuestion
              q={cur.q}
              chosen={chosen}
              onChoose={(l) => !revealed && setChosen(l)}
              reveal={revealed}
              locked={revealed}
              explain={revealed && d.explicacao ? { explicacao: d.explicacao } : null}
            />
          ) : (
            <p className="idl-empty">Não consegui carregar esta questão.</p>
          )}
          {revealed && cur.card.topic_id && (
            <button className="idl-link" onClick={() => onOpenTopic(cur.card.topic_id)}>
              <BookOpen size={11} /> rever a aula: {state?.curriculum?.topics.find((t) => t.id === cur.card.topic_id)?.title}
            </button>
          )}
          <div className="idl-review-actions">
            {!revealed ? (
              <button className="idl-btn primary" disabled={!chosen || busy} onClick={confirm}>
                <Check size={14} /> Responder <kbd>enter</kbd>
              </button>
            ) : (
              <button className="idl-btn primary" onClick={nextDue}>
                {due.length > 1 ? 'Próximo erro' : 'Terminar'} <kbd>enter</kbd>
              </button>
            )}
          </div>
          {error && <p className="idl-error">{error}</p>}
        </Panel>
      </div>
    );
  }

  return (
    <Panel title="Caderno de erros" right={<span className="idl-mono">{due.length} para hoje · {cards?.length || 0} no total</span>}>
      <p className="idl-note" style={{ marginTop: 0 }}>
        Toda questão que você erra volta para ser refeita: 1 dia depois, depois em intervalos maiores a cada acerto. É o jeito de o erro não se repetir na prova.
      </p>
      {due.length > 0 && (
        <button className="idl-btn primary" disabled={busy} onClick={() => open(due[0])}>
          {busy ? <LoaderCircle size={14} className="idl-spin" /> : <ArrowRight size={14} />} Refazer os {due.length} de hoje
        </button>
      )}
      {cards && !cards.length && <p className="idl-empty">Nenhum erro ainda. Eles aparecem aqui quando você erra uma questão.</p>}
      <ul className="idl-list idl-err-list">
        {(cards || []).map((c) => (
          <li key={c.id}>
            <div>
              <p>{c.data.fonte === 'enem' ? `ENEM ${c.data.ano} · questão ${c.data.indice}` : c.data.enunciado?.slice(0, 90)}</p>
              <small>
                {c.data.area} · {new Date(c.due) <= new Date() ? 'hoje' : `volta ${dm(c.due)}`}
                {c.topic_id ? ` · ${state?.curriculum?.topics.find((t) => t.id === c.topic_id)?.title || ''}` : ''}
              </small>
            </div>
            <button className="idl-link" onClick={() => open(c)}>refazer</button>
          </li>
        ))}
      </ul>
      {error && <p className="idl-error">{error}</p>}
    </Panel>
  );
}

/* ---------------------------------------------------------- redação */

const LINE_CHARS = 72; // ~ uma linha da folha de redação

export function Essay({ state, onLocked, onChanged }) {
  const themes = state?.curriculum?.essayThemes || [];
  const [tema, setTema] = useState(themes[0]?.tema || '');
  const [custom, setCustom] = useState('');
  const [texto, setTexto] = useState(() => {
    try {
      return localStorage.getItem('idl-essay-draft') || '';
    } catch {
      return '';
    }
  });
  const [result, setResult] = useState(null);
  const { busy, error, run } = useCall(onLocked);
  const timer = useElapsed();
  useEffect(() => {
    try {
      localStorage.setItem('idl-essay-draft', texto);
    } catch {
      /* sem rascunho */
    }
  }, [texto]);
  const lines = texto.split('\n').reduce((n, p) => n + Math.max(1, Math.ceil(p.length / LINE_CHARS)), 0);
  const words = texto.trim() ? texto.trim().split(/\s+/).length : 0;
  const finalTema = tema === '__custom' ? custom.trim() : tema;

  const send = () =>
    run(async () => {
      const r = await study('/essay', { tema: finalTema, texto, ms: timer.since() });
      setResult(r);
      onChanged?.();
    });
  const openOld = (id) => run(async () => setResult(await study(`/essay/${id}`)));

  if (result) {
    const f = result.feedback;
    return (
      <div className="idl-study">
        <Panel title={`Correção · ${result.tema}`} right={<button className="idl-btn" onClick={() => setResult(null)}>Nova redação</button>}>
          <div className="idl-essay-total">
            <div className="idl-big">{f.total}<small>/1000</small></div>
            <div className="idl-essay-comps">
              {f.competencias.map((c) => (
                <div key={c.n}>
                  <span className="idl-kicker">C{c.n}</span>
                  <div className="idl-meter"><i className={c.nota >= 160 ? 'good' : ''} style={{ width: `${(c.nota / 200) * 100}%` }} /></div>
                  <b>{c.nota}</b>
                </div>
              ))}
            </div>
          </div>
          {f.competencias.map((c) => (
            <section key={c.n} className="idl-study-sec">
              <h4><span>C{c.n}</span> {['Norma culta', 'Tema e repertório', 'Argumentação', 'Coesão', 'Proposta de intervenção'][c.n - 1]} · {c.nota}</h4>
              <Rich text={c.comentario} />
            </section>
          ))}
          {f.melhorar?.length > 0 && (
            <section className="idl-study-sec">
              <h4>Para a próxima</h4>
              <ul className="idl-study-tips">{f.melhorar.map((m, i) => <li key={i}>{m}</li>)}</ul>
            </section>
          )}
          {f.reescrita && (
            <section className="idl-study-sec">
              <h4>Sua introdução, versão nota 1000</h4>
              <Rich text={f.reescrita} />
            </section>
          )}
        </Panel>
        <Panel title="O que você escreveu">
          <Rich text={result.texto} />
        </Panel>
      </div>
    );
  }

  return (
    <div className="idl-essay">
      <Panel title="Redação" right={<span className="idl-mono"><Clock size={11} /> {mmss(timer.ms)} <small>(na prova: ~1h)</small></span>}>
        <label className="idl-field">
          <span>Tema</span>
          <select className="idl-input" value={tema} onChange={(e) => setTema(e.target.value)}>
            {themes.map((t) => (
              <option key={t.ano} value={t.tema}>
                ENEM {t.ano} — {t.tema}
              </option>
            ))}
            <option value="__custom">Outro tema…</option>
          </select>
        </label>
        {tema === '__custom' && <input className="idl-input" placeholder="Escreva o tema" value={custom} onChange={(e) => setCustom(e.target.value)} />}
        <textarea
          className="idl-input idl-essay-text"
          placeholder="Escreva aqui como na folha: introdução, dois parágrafos de desenvolvimento e conclusão com proposta de intervenção (agente, ação, meio, finalidade e detalhamento)."
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <div className="idl-essay-bar">
          <span className={`idl-mono ${lines > 30 ? 'bad' : lines >= 20 ? 'good' : ''}`}>
            ~{lines}/30 linhas · {words} palavras
          </span>
          <button className="idl-btn primary" disabled={busy || words < 60 || !finalTema} onClick={send}>
            {busy ? <LoaderCircle size={14} className="idl-spin" /> : <Send size={14} />} {busy ? 'O Hermes está corrigindo… (até 1 min)' : 'Corrigir'}
          </button>
        </div>
        {error && <p className="idl-error">{error}</p>}
      </Panel>
      <Panel title="Redações anteriores">
        {!state?.essays?.length && <p className="idl-empty">Nenhuma ainda. Uma por semana (na sexta) já faz muita diferença.</p>}
        <ul className="idl-list">
          {(state?.essays || []).map((e) => (
            <li key={e.id}>
              <div>
                <p>{e.tema}</p>
                <small>{dm(e.created_at)}</small>
              </div>
              <button className="idl-link" onClick={() => openOld(e.id)}>
                {e.nota}
              </button>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

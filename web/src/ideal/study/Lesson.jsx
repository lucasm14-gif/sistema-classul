import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, LoaderCircle, Send, RefreshCw, PenLine, Sparkles, Focus, Minimize2, MessageCircleQuestion, X } from 'lucide-react';
import { Panel } from '../ui';
import { study, useCall, useKeys, Rich, Say, LETTERS, useElapsed, dm } from './kit';
import { WordPad } from './Chinese';
import InteractiveLesson from './Interactive';

// Uma aula: teoria escrita pelo Hermes, palavras (no chinês), questões de fixação
// com correção na hora e dúvidas. Concluir transforma as palavras em cartões.

function Waiting({ what }) {
  const t = useElapsed();
  return (
    <p className="idl-wait">
      <LoaderCircle size={15} className="idl-spin" /> O Hermes está escrevendo {what}… {Math.round(t.ms / 1000)} s <small>(leva uns 20–40 s)</small>
    </p>
  );
}

function Question({ q, i, onAnswer, active, busy }) {
  const answered = q.escolha != null;
  useKeys(
    Object.fromEntries(LETTERS.slice(0, q.alternativas.length).map((l, k) => [l.toLowerCase(), () => active && !answered && !busy && onAnswer(i, k)])),
    [active, answered, busy]
  );
  return (
    <div className={`idl-q ${active ? 'active' : ''}`}>
      <div className="idl-q-head">
        <span className="idl-chip">{i + 1}</span>
        {answered && (q.escolha === q.correta ? <span className="idl-mono good">acertou</span> : <span className="idl-mono bad">errou</span>)}
      </div>
      <Rich text={q.enunciado} />
      <ol className="idl-alts">
        {q.alternativas.map((a, k) => {
          const cls = answered ? (k === q.correta ? 'right' : k === q.escolha ? 'wrong' : 'dim') : '';
          return (
            <li key={k}>
              <button className={cls} disabled={answered || busy} onClick={() => onAnswer(i, k)}>
                <b>{LETTERS[k]}</b> <span>{a}</span>
              </button>
            </li>
          );
        })}
      </ol>
      {answered && q.explicacao && (
        <div className="idl-q-explain">
          <Rich text={q.explicacao} />
        </div>
      )}
    </div>
  );
}

export default function Lesson({ topicId, onLocked, onBack, onChanged }) {
  const [data, setData] = useState(null);
  const [gen, setGen] = useState({ aula: false, aula2: false, questoes: false });
  const [genError, setGenError] = useState('');
  const [question, setQuestion] = useState('');
  const [writing, setWriting] = useState(null);
  // Modo foco: só a aula na tela (sem menu, números e painéis); as questões aparecem
  // depois que a aula acaba e as dúvidas ficam num botão. Fica lembrado.
  const [focus, setFocus] = useState(() => {
    try {
      return localStorage.getItem('idl-study-focus') === '1';
    } catch {
      return false;
    }
  });
  const [lessonDone, setLessonDone] = useState(false);
  const [doubtOpen, setDoubtOpen] = useState(false);
  const toggleFocus = (v) => {
    setFocus(v);
    setDoubtOpen(false);
    try {
      localStorage.setItem('idl-study-focus', v ? '1' : '0');
    } catch {
      /* sem armazenamento */
    }
  };
  useKeys({ Escape: () => (doubtOpen ? setDoubtOpen(false) : focus && toggleFocus(false)) }, [doubtOpen, focus]);
  const { busy, error, run } = useCall(onLocked);
  const timer = useElapsed();
  const qStart = useRef(Date.now());
  const asked = useRef(false);

  const load = useCallback(() => run(async () => setData(await study(`/lesson/${topicId}`))), [run, topicId]);
  useEffect(() => {
    load();
  }, [load]);

  const generate = useCallback(
    async (what) => {
      setGen((g) => ({ ...g, [what]: true }));
      setGenError('');
      try {
        const d = await study(`/lesson/${topicId}/generate`, { what });
        setData(d);
        return d;
      } catch (err) {
        if (!onLocked(err)) setGenError(err.message);
        return null;
      } finally {
        setGen((g) => ({ ...g, [what]: false }));
      }
    },
    [topicId, onLocked]
  );

  // Primeira vez no tema. Chinês: aula e questões juntas (~20–30 s cada). ENEM: a aula
  // interativa vem em duas metades (~25 s + ~35 s) e as questões depois, uma chamada
  // por vez para o Hermes não recusar (429); o aluno já começa pela primeira metade.
  useEffect(() => {
    if (!data || asked.current) return;
    asked.current = true;
    if (data.topic.track !== 'enem') {
      if (!data.lesson) generate('aula');
      if (!data.quiz) generate('questoes');
      return;
    }
    (async () => {
      let d = data;
      if (!d.lesson) d = await generate('aula');
      if (d?.lesson?.pendente) d = (await generate('aula2')) || d;
      if (d && !d.quiz) await generate('questoes');
    })();
  }, [data, generate]);
  const regenerate = async () => {
    try {
      localStorage.removeItem(`idl-ix-${topicId}`);
    } catch {
      /* sem armazenamento */
    }
    const d = await generate('aula');
    if (d?.lesson?.pendente) await generate('aula2');
  };

  const answer = (index, choice) =>
    run(async () => {
      const ms = Date.now() - qStart.current;
      qStart.current = Date.now();
      setData(await study(`/lesson/${topicId}/answer`, { index, choice, ms }));
      onChanged?.();
    });
  const ask = () =>
    run(async () => {
      const p = question.trim();
      if (!p) return;
      setData(await study(`/lesson/${topicId}/ask`, { pergunta: p }));
      setQuestion('');
    });
  const complete = () =>
    run(async () => {
      setData(await study(`/lesson/${topicId}/complete`, { ms: timer.since() }));
      onChanged?.();
    });

  if (!data) return <Panel title="Aula">{error ? <p className="idl-error">{error}</p> : <Waiting what="nada ainda" />}</Panel>;
  const { topic, lesson, quiz, chat = [] } = data;
  const qs = quiz?.questoes || [];
  const interactive = lesson?.versao === 2 && Array.isArray(lesson.passos);
  const firstOpen = qs.findIndex((q) => q.escolha == null);
  const allAnswered = qs.length > 0 && firstOpen === -1;
  const right = qs.filter((q) => q.escolha === q.correta).length;

  return (
    <div className={`idl-lesson ${focus ? 'focus' : ''}`}>
      <div className="idl-lesson-top">
        {!focus && (
          <button className="idl-btn" onClick={onBack}>
            <ArrowLeft size={14} /> Voltar
          </button>
        )}
        <button className={`idl-btn ${focus ? '' : 'ghost'}`} onClick={() => toggleFocus(!focus)} title={focus ? 'Sair do modo foco (Esc)' : 'Mostrar só a aula'}>
          {focus ? <Minimize2 size={14} /> : <Focus size={14} />} {focus ? 'Sair do foco' : 'Modo foco'}
        </button>
        <span className="idl-mono">
          {topic.track === 'chines' ? 'Chinês' : 'ENEM'} · {topic.area} · {Math.round(timer.ms / 60000)} min nesta aula
        </span>
        {data.completed_at ? (
          <span className="idl-study-done">Concluída {dm(data.completed_at)}</span>
        ) : (
          <button className="idl-btn primary" disabled={!lesson || busy} onClick={complete}>
            <Check size={14} /> Concluir aula
          </button>
        )}
      </div>

      <div className="idl-lesson-cols">
        <Panel className="idl-study-lesson">
          <h2>{lesson?.titulo || topic.title}</h2>
          {lesson?.resumo && <p className="idl-study-sum">{lesson.resumo}</p>}
          {gen.aula && <Waiting what={lesson ? 'uma aula nova' : 'a aula'} />}
          {!lesson && !gen.aula && (
            <button className="idl-btn" onClick={() => generate('aula')}>
              <Sparkles size={13} /> Pedir a aula
            </button>
          )}
          {interactive && !gen.aula && (
            <InteractiveLesson
              key={lesson.titulo + lesson.passos.length}
              topicId={topicId}
              lesson={lesson}
              completed={data.completed_at}
              pending={lesson.pendente}
              busy={busy}
              onComplete={complete}
              onRegenerate={regenerate}
              onFinished={setLessonDone}
            />
          )}
          {interactive && lesson.pendente && !gen.aula2 && genError && (
            <button className="idl-btn" onClick={() => generate('aula2')}>
              <RefreshCw size={13} /> Tentar a segunda metade de novo
            </button>
          )}
          {!interactive && topic.track === 'enem' && lesson && !gen.aula && (
            <div className="idl-ix-upgrade">
              <span>Esta aula é só texto.</span>
              <button className="idl-btn sm primary" onClick={regenerate}>
                <Sparkles size={13} /> Refazer como aula interativa
              </button>
            </div>
          )}
          {!interactive && lesson?.secoes?.map((s, i) => (
            <section key={i} className="idl-study-sec">
              <h4>
                <span>{String(i + 1).padStart(2, '0')}</span> {s.titulo}
              </h4>
              <Rich text={s.texto} />
            </section>
          ))}
          {lesson?.vocab?.length > 0 && (
            <section className="idl-study-sec">
              <h4>Palavras novas</h4>
              <ul className="idl-vocab">
                {lesson.vocab.map((w) => (
                  <li key={w.hanzi}>
                    <span className="idl-vocab-hz">{w.hanzi}</span>
                    <span className="idl-pinyin">{w.pinyin}</span>
                    <span>{w.pt}</span>
                    <Say text={w.hanzi} />
                    <button className="idl-icon sm" title="Escrever" onClick={() => setWriting(writing === w.hanzi ? null : w.hanzi)}>
                      <PenLine size={12} />
                    </button>
                    {writing === w.hanzi && (
                      <div className="idl-vocab-pad">
                        <WordPad word={w.hanzi} size={120} onDone={() => setTimeout(() => setWriting(null), 900)} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              <p className="idl-note">Ao concluir a aula, estas palavras entram na revisão espaçada.</p>
            </section>
          )}
          {!interactive && lesson?.dicas?.length > 0 && (
            <section className="idl-study-sec">
              <h4>Pegadinhas</h4>
              <ul className="idl-study-tips">{lesson.dicas.map((d, i) => <li key={i}>{d}</li>)}</ul>
            </section>
          )}
        </Panel>

        <div className="idl-lesson-side">
          {(!focus || !interactive || lessonDone || data.completed_at) && (
          <Panel
            className={focus ? 'idl-focus-quiz' : ''}
            title="Questões"
            right={qs.length ? <span className="idl-mono">{right}/{qs.filter((q) => q.escolha != null).length} · {data.correct}/{data.answered} no total</span> : null}
          >
            <p className="idl-note" style={{ marginTop: 0 }}>Tente responder sem olhar a aula: puxar da memória é o que fixa. Teclas A–E.</p>
            {gen.questoes && <Waiting what="as questões" />}
            {qs.map((q, i) => (
              <Question key={`${i}-${q.enunciado.slice(0, 20)}`} q={q} i={i} active={i === firstOpen} busy={busy} onAnswer={answer} />
            ))}
            {allAnswered && !gen.questoes && (
              <button className="idl-btn" onClick={() => generate('questoes')}>
                <RefreshCw size={13} /> Mais questões
              </button>
            )}
            {!qs.length && !gen.questoes && (
              <button className="idl-btn" onClick={() => generate('questoes')}>
                <Sparkles size={13} /> Pedir questões
              </button>
            )}
          </Panel>
          )}

          {focus && !doubtOpen && (
            <button className="idl-doubt-fab" onClick={() => setDoubtOpen(true)} title="Tirar uma dúvida com o Hermes">
              <MessageCircleQuestion size={18} /> Dúvida{chat.length ? ` · ${chat.length}` : ''}
            </button>
          )}
          <Panel
            title="Dúvidas"
            className={focus ? `idl-doubt-drawer ${doubtOpen ? 'open' : ''}` : ''}
            right={
              focus ? (
                <button className="idl-icon sm" onClick={() => setDoubtOpen(false)} title="Fechar (Esc)">
                  <X size={12} />
                </button>
              ) : null
            }
          >
            {chat.map((c, i) => (
              <div key={i} className="idl-study-qa">
                <span className="q">{c.p}</span>
                <Rich text={c.r} />
              </div>
            ))}
            <div className="idl-ask">
              <textarea
                className="idl-input"
                rows={2}
                placeholder="Pergunte qualquer coisa sobre a aula…"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), ask())}
              />
              <button className="idl-btn primary" disabled={busy || !question.trim()} onClick={ask}>
                {busy ? <LoaderCircle size={14} className="idl-spin" /> : <Send size={14} />}
              </button>
            </div>
          </Panel>
        </div>
      </div>
      {(error || genError) && <p className="idl-error">{error || genError}</p>}
    </div>
  );
}

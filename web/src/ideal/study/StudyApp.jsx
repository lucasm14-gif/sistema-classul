import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Sun, Languages, GraduationCap, ListChecks, Flag, NotebookPen, PenLine, CheckCircle2, Circle, CircleDashed, ArrowRight, Ear, Layers, RefreshCw, FlaskConical } from 'lucide-react';
import { Panel } from '../ui';
import { study, useCall, AREA_LABEL } from './kit';
import { Review, Tones, Writing, useVocab, Loading } from './Chinese';
import { Practice, Simulado, Errors, Essay } from './Enem';
import Lesson from './Lesson';

// Estudos do Ideal no PC. "Hoje" monta o plano do dia; cada aba é uma ferramenta.
// Tudo fica no sistema (o iPhone vê o mesmo progresso e revisa os cartões).

const TABS = [
  ['hoje', 'Hoje', Sun],
  ['chines', 'Chinês', Languages],
  ['enem', 'ENEM', GraduationCap],
  ['questoes', 'Questões', ListChecks],
  ['simulado', 'Simulado', Flag],
  ['erros', 'Erros', NotebookPen],
  ['redacao', 'Redação', PenLine],
  ['metodo', 'Método', FlaskConical]
];

const daysTo = (iso) => Math.max(0, Math.ceil((new Date(`${iso}T12:00:00-03:00`) - new Date()) / 86400000));
const WEEK = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

function Step({ done, partial, title, sub, action, onClick }) {
  const Icon = done ? CheckCircle2 : partial ? CircleDashed : Circle;
  return (
    <li className={`idl-step ${done ? 'done' : ''}`}>
      <Icon size={16} className={done ? 'good' : ''} />
      <div>
        <p>{title}</p>
        {sub && <small>{sub}</small>}
      </div>
      {onClick && (
        <button className={`idl-btn ${done ? '' : 'primary'}`} onClick={onClick}>
          {action} <ArrowRight size={13} />
        </button>
      )}
    </li>
  );
}

function Heatmap({ days }) {
  const map = Object.fromEntries((days || []).map((d) => [d.day, d]));
  const cells = [];
  const today = new Date();
  for (let k = 83; k >= 0; k--) {
    const d = new Date(today.getTime() - k * 86400000);
    const key = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d);
    const min = (map[key]?.ms || 0) / 60000;
    const lvl = min <= 0 ? 0 : min < 15 ? 1 : min < 45 ? 2 : min < 90 ? 3 : 4;
    cells.push(<i key={key} className={`l${lvl}`} title={`${key}: ${Math.round(min)} min`} />);
  }
  return <div className="idl-heat">{cells}</div>;
}

function Today({ s, go, openLesson }) {
  const p = s.plan;
  const c = p.chines;
  const e = p.enem;
  const enemTitle = e.weekend ? 'Fim de semana: simulado' : e.area === 'Redação' ? 'Sexta: redação' : `${WEEK[p.weekday]}: ${e.area}`;
  return (
    <div className="idl-study">
      <div className="idl-study-stats">
        <Panel title="Sequência">
          <div className="idl-big">{s.stats.streak}<small> dias</small></div>
          <span className="idl-mono">{s.stats.todayMinutes} min hoje</span>
        </Panel>
        <Panel title="ENEM 2027">
          <div className="idl-big">{daysTo(s.curriculum.enemDate)}<small> dias</small></div>
          <span className="idl-mono">{s.lessons.filter((l) => l.track === 'enem' && l.completed_at).length}/{s.curriculum.topics.filter((t) => t.track === 'enem').length} temas</span>
        </Panel>
        <Panel title="Palavras em chinês">
          <div className="idl-big">{s.cards.vocab.total}</div>
          <span className="idl-mono">{s.cards.vocab.mature} firmes (21+ dias)</span>
        </Panel>
        <Panel title="Caderno de erros">
          <div className="idl-big">{s.cards.erro.due}<small> hoje</small></div>
          <span className="idl-mono">{s.cards.erro.total} no total</span>
        </Panel>
      </div>

      <div className="idl-plan">
        <Panel title="Chinês · manhã, 30 min" right={<span className="idl-mono">revisar → aula → tons</span>}>
          <ol className="idl-steps">
            <Step
              done={c.reviewsDue === 0 && c.reviewsDone > 0}
              partial={c.reviewsDone > 0}
              title={c.reviewsDue ? `Revisar ${c.reviewsDue} cartões` : c.reviewsDone ? `Revisão feita (${c.reviewsDone})` : 'Nenhum cartão para hoje'}
              sub="Primeiro a revisão: é ela que segura o que você já aprendeu."
              action="Revisar"
              onClick={c.reviewsDue ? () => go('chines', 'review') : null}
            />
            <Step
              done={c.lessonDoneToday}
              title={c.lesson ? `Aula: ${c.lesson.title}` : 'Trilha do HSK 1 concluída'}
              sub={c.lesson?.area}
              action={c.lessonDoneToday ? 'Mais uma' : 'Abrir'}
              onClick={c.lesson ? () => openLesson(c.lesson.id) : null}
            />
            <Step done={c.tonesDone > 0} title="Treino de tons (5 min)" sub="Ouvir e marcar o tom de 12 palavras." action="Treinar" onClick={() => go('chines', 'tones')} />
          </ol>
        </Panel>

        <Panel title={`ENEM · noite, 90 min`} right={<span className="idl-mono">{enemTitle}</span>}>
          <ol className="idl-steps">
            <Step
              done={e.errorsDue === 0 && e.errorsDone > 0}
              partial={e.errorsDone > 0}
              title={e.errorsDue ? `Refazer ${e.errorsDue} questões erradas` : e.errorsDone ? 'Erros de hoje refeitos' : 'Nenhum erro para refazer hoje'}
              sub="Caderno de erros com repetição espaçada."
              action="Refazer"
              onClick={e.errorsDue ? () => go('erros') : null}
            />
            {e.lesson && (
              <Step
                done={e.lessonDoneToday}
                title={`Aula: ${e.lesson.title}`}
                sub={`${e.lesson.area} · teoria + exemplo resolvido + questões`}
                action={e.lessonDoneToday ? 'Mais uma' : 'Abrir'}
                onClick={() => openLesson(e.lesson.id)}
              />
            )}
            {e.area === 'Redação' && !e.weekend ? (
              <Step done={e.essayToday} title="Escrever uma redação com tema real" sub="Corrigida nas 5 competências." action="Escrever" onClick={() => go('redacao')} />
            ) : e.weekend ? (
              <Step done={e.questionsDone >= 10} title="Simulado de fim de semana" sub="Questões reais, cronômetro de prova, resultado por área." action="Começar" onClick={() => go('simulado')} />
            ) : (
              <Step
                done={e.questionsDone >= e.questionsGoal}
                partial={e.questionsDone > 0}
                title={`${e.questionsGoal} questões reais de ${e.area}`}
                sub={`${e.questionsDone} feitas hoje · provas de 2009 a 2023`}
                action="Treinar"
                onClick={() => go('questoes', e.discipline)}
              />
            )}
          </ol>
        </Panel>
      </div>

      <div className="idl-plan">
        <Panel title="Últimas 12 semanas" right={<span className="idl-mono">minutos por dia</span>}>
          <Heatmap days={s.stats.days} />
        </Panel>
        <Panel title="Acerto por área (ENEM)">
          {!s.stats.byArea.length && <p className="idl-empty">Aparece depois das primeiras questões.</p>}
          <ul className="idl-area-bars">
            {s.stats.byArea.map((a) => {
              const pc = a.answered ? a.correct / a.answered : 0;
              return (
                <li key={a.area}>
                  <span>{a.area}</span>
                  <div className="idl-meter"><i className={pc >= 0.7 ? 'good' : ''} style={{ width: `${pc * 100}%` }} /></div>
                  <b>{Math.round(pc * 100)}%</b>
                  <small>{a.answered}</small>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
    </div>
  );
}

function TrackList({ s, track, openLesson }) {
  const done = new Set(s.lessons.filter((l) => l.completed_at).map((l) => l.topic_id));
  const started = new Set(s.lessons.filter((l) => l.has_lesson).map((l) => l.topic_id));
  const topics = s.curriculum.topics.filter((t) => t.track === track);
  const areas = [...new Set(topics.map((t) => t.area))];
  const next = topics.find((t) => !done.has(t.id));
  return (
    <div className="idl-track">
      {areas.map((a) => {
        const ts = topics.filter((t) => t.area === a);
        const n = ts.filter((t) => done.has(t.id)).length;
        return (
          <Panel key={a} title={a} right={<span className="idl-mono">{n}/{ts.length}</span>}>
            <div className="idl-meter" style={{ marginBottom: 10 }}><i className={n === ts.length ? 'good' : ''} style={{ width: `${(n / ts.length) * 100}%` }} /></div>
            <ol className="idl-topics">
              {ts.map((t) => (
                <li key={t.id}>
                  <button className={t.id === next?.id ? 'next' : ''} onClick={() => openLesson(t.id)}>
                    {done.has(t.id) ? <CheckCircle2 size={14} className="good" /> : started.has(t.id) ? <CircleDashed size={14} /> : <Circle size={14} />}
                    <span>{t.title}</span>
                    {t.id === next?.id && <small>próximo</small>}
                  </button>
                </li>
              ))}
            </ol>
          </Panel>
        );
      })}
    </div>
  );
}

function ChineseTab({ s, sub, go, openLesson, onLocked, reload }) {
  const vocab = useVocab(onLocked, [sub]);
  if (sub === 'review') return <Review due={s.due} onLocked={onLocked} onExit={() => (reload(), go('chines'))} onChanged={() => {}} />;
  if (sub === 'tones') return vocab ? <Tones vocab={vocab} onLocked={onLocked} onExit={() => (reload(), go('chines'))} /> : <Loading />;
  if (sub === 'write') return vocab ? <Writing vocab={vocab} onExit={() => go('chines')} /> : <Loading />;
  return (
    <div className="idl-study">
      <div className="idl-tools">
        <button onClick={() => go('chines', 'review')}>
          <Layers size={18} />
          <b>Revisar</b>
          <small>{s.cards.vocab.due} cartões hoje · ler, ouvir e escrever</small>
        </button>
        <button onClick={() => go('chines', 'tones')}>
          <Ear size={18} />
          <b>Tons</b>
          <small>ouvir e marcar o tom</small>
        </button>
        <button onClick={() => go('chines', 'write')}>
          <PenLine size={18} />
          <b>Escrita</b>
          <small>traço a traço, na ordem certa</small>
        </button>
      </div>
      <TrackList s={s} track="chines" openLesson={openLesson} />
    </div>
  );
}

function EnemTab({ s, openLesson }) {
  return (
    <div className="idl-study">
      <Panel>
        <p className="idl-note" style={{ marginTop: 0 }}>
          Semana: seg Matemática · ter Natureza · qua Humanas · qui Linguagens · sex Redação · fim de semana simulado.
          Cada aula: ideia central, exemplo resolvido, um exemplo para você terminar, e questões. Prova prevista para{' '}
          {new Date(`${s.curriculum.enemDate}T12:00:00-03:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })}.
        </p>
      </Panel>
      <TrackList s={s} track="enem" openLesson={openLesson} />
    </div>
  );
}

function Method() {
  const items = [
    ['Repetição espaçada', 'Revisar pouco antes de esquecer fixa muito mais do que revisar tudo de uma vez. Os cartões e o caderno de erros usam o FSRS, o algoritmo atual do Anki, mirando 90% de retenção.', 'Cepeda et al., 2006 (revisão de 317 experimentos)'],
    ['Prática de recuperação', 'Responder antes de reler: tentar lembrar é o que grava. Por isso toda aula termina em questões e o cartão só vira depois de você tentar.', 'Roediger & Karpicke, 2006'],
    ['Intercalar assuntos', 'No treino e no simulado as questões vêm misturadas entre anos e temas. Errar mais no treino e acertar mais na prova é o efeito esperado.', 'Rohrer & Taylor, 2007'],
    ['Exemplo resolvido, depois você', 'Para quem está começando, ver um exemplo resolvido e então terminar um parecido ensina mais rápido que resolver do zero.', 'Sweller; Renkl, 2002'],
    ['Questões reais e ritmo de prova', 'Treinar com provas oficiais e cronômetro de 3 min por questão acostuma ao estilo do INEP e ao tempo do dia da prova.', 'Dunlosky et al., 2013 (testes práticos: utilidade alta)'],
    ['Ouvir, ler e escrever', 'No chinês cada palavra aparece por caminhos diferentes (ler o caractere, ouvir o som, escrever de memória), e os tons são treinados pelo ouvido.', 'Paivio (dupla codificação); prática de produção']
  ];
  return (
    <div className="idl-method">
      {items.map(([t, d, src]) => (
        <Panel key={t} title={t}>
          <p>{d}</p>
          <small className="idl-mono">{src}</small>
        </Panel>
      ))}
    </div>
  );
}

export default function StudyApp({ onLocked }) {
  const [s, setS] = useState(null);
  const [tab, setTab] = useState('hoje');
  const [sub, setSub] = useState(null);
  const [lesson, setLesson] = useState(null);
  const { busy, error, run } = useCall(onLocked);
  const reload = useCallback(() => run(async () => setS(await study('/state'))), [run]);
  useEffect(() => {
    reload();
  }, [reload]);
  const go = (t, sb = null) => {
    setLesson(null);
    setTab(t);
    setSub(sb);
    window.scrollTo?.(0, 0);
  };
  const openLesson = (id) => {
    setLesson(id);
    document.querySelector('.idl')?.scrollTo?.(0, 0);
  };
  const back = () => {
    setLesson(null);
    reload();
  };

  const body = useMemo(() => {
    if (!s) return null;
    if (lesson) return <Lesson key={lesson} topicId={lesson} onLocked={onLocked} onBack={back} onChanged={() => {}} />;
    switch (tab) {
      case 'chines':
        return <ChineseTab s={s} sub={sub} go={go} openLesson={openLesson} onLocked={onLocked} reload={reload} />;
      case 'enem':
        return <EnemTab s={s} openLesson={openLesson} />;
      case 'questoes':
        return <Practice key={sub || 'all'} state={s} presetDiscipline={sub} onLocked={onLocked} onChanged={() => {}} onOpenTopic={openLesson} />;
      case 'simulado':
        return <Simulado onLocked={onLocked} onChanged={reload} />;
      case 'erros':
        return <Errors state={s} onLocked={onLocked} onChanged={() => {}} onOpenTopic={openLesson} />;
      case 'redacao':
        return <Essay state={s} onLocked={onLocked} onChanged={reload} />;
      case 'metodo':
        return <Method />;
      default:
        return <Today s={s} go={go} openLesson={openLesson} />;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, tab, sub, lesson]);

  return (
    <div className="idl-studyapp">
      <nav className="idl-subnav">
        {TABS.map(([id, label, Icon]) => (
          <button key={id} className={tab === id && !lesson ? 'on' : ''} onClick={() => (go(id), id === 'hoje' && reload())}>
            <Icon size={13} /> {label}
            {id === 'erros' && s?.cards.erro.due > 0 && <i>{s.cards.erro.due}</i>}
            {id === 'chines' && s?.cards.vocab.due > 0 && <i>{s.cards.vocab.due}</i>}
          </button>
        ))}
        <button className="idl-icon" title="Atualizar" onClick={reload}>
          <RefreshCw size={14} className={busy ? 'idl-spin' : ''} />
        </button>
      </nav>
      {error && <p className="idl-error">{error}</p>}
      {!s && !error && <Loading />}
      {body}
    </div>
  );
}

export { AREA_LABEL };

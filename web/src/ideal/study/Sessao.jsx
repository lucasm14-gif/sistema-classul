import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { study, useKeys, DISCIPLINA_DE, DISCIPLINES, mmss, prepararAula } from './kit';
import { corDe, Etapas, Palco, tocar } from './base';
import { exercicioDe, exerciciosNovos, Fila, Preparando } from './Exercicios';
import { palavrasNovas, comoCartao } from './Chines';
import { historias } from './dados/historias';
import Aula from './Aula';
import Tons from './Tons';
import { Conversa, Historia } from './Historias';
import { Questoes, ResultadoSimulado, Simulado } from './Enem';

// A sessão do dia: um botão, e o app conduz. Primeiro o que está para ser esquecido,
// depois o novo, por fim a prática. Pode parar em qualquer ponto: o que falta continua lá.

const vence = (s, kind) => s.due.filter((c) => c.kind === kind);

/** Etapas de hoje de uma trilha, com quantidade e minutos estimados. */
export function etapasDe(s, trilha) {
  if (trilha === 'chines') {
    const p = s.plan.chines;
    const rev = vence(s, 'vocab').filter((c) => c.reps > 0).length;
    const apresentar = vence(s, 'vocab').filter((c) => !c.reps).length;
    const cota = Math.max(0, s.prefs.novasPorDia - p.newToday);
    const novas = Math.min(12, Math.max(apresentar, cota));
    const lidas = s.cards.vocab.total;
    const hist = historias.filter((h) => h.pacote * 12 <= lidas);
    const L = [];
    if (rev || p.reviewsDone) L.push({ id: 'revisar', nome: 'Revisar palavras', qtd: rev, un: rev === 1 ? 'palavra' : 'palavras', min: Math.ceil(rev * 0.2), feito: !rev });
    if (novas || p.newToday) L.push({ id: 'novas', nome: 'Palavras novas', qtd: novas, un: novas === 1 ? 'palavra' : 'palavras', min: Math.ceil(novas * 0.9), feito: !novas });
    if (p.lesson || p.lessonDoneToday) L.push({ id: 'aula', nome: p.lessonDoneToday ? 'Aula' : p.lesson.title, topicId: p.lesson?.id, un: 'aula', min: 12, feito: p.lessonDoneToday });
    L.push({ id: 'tons', nome: 'Treino de tons', un: 'ouvir e falar', min: 4, feito: p.tonesDone > 0 });
    if (hist.length) L.push({ id: 'historia', nome: 'Uma história', historia: hist[new Date().getDate() % hist.length].id, un: 'ler e ouvir', min: 5, feito: p.storyToday });
    return L;
  }
  const p = s.plan.enem;
  const L = [];
  if (p.errorsDue || p.errorsDone) L.push({ id: 'erros', nome: 'Refazer erros', qtd: Math.min(12, p.errorsDue), un: p.errorsDue === 1 ? 'questão' : 'questões', min: Math.min(12, p.errorsDue) * 2, feito: !p.errorsDue });
  if (p.cardsDue || p.cardsDone) L.push({ id: 'conceitos', nome: 'Cartas de memória', qtd: Math.min(40, p.cardsDue), un: p.cardsDue === 1 ? 'carta' : 'cartas', min: Math.ceil(Math.min(40, p.cardsDue) * 0.25), feito: !p.cardsDue });
  if (p.lesson || p.lessonDoneToday) L.push({ id: 'aula', nome: p.lessonDoneToday ? 'Aula' : p.lesson.title, topicId: p.lesson?.id, un: 'aula', min: 18, feito: p.lessonDoneToday });
  const faltam = Math.max(0, p.questionsGoal - p.questionsDone);
  if (p.weekend) L.push({ id: 'simulado', nome: 'Simulado rápido', qtd: 10, un: 'questões', min: 30, feito: p.questionsDone >= 10 });
  else if (p.questionsGoal) L.push({ id: 'questoes', nome: `Questões de ${p.area}`, qtd: faltam, un: faltam === 1 ? 'questão' : 'questões', min: faltam * 3, feito: !faltam });
  if (p.area === 'Redação') L.push({ id: 'redacao', nome: 'Escrever uma redação', un: '30 linhas', min: 60, feito: p.essayToday });
  return L;
}
export const minutosDe = (L) => L.filter((e) => !e.feito).reduce((n, e) => n + e.min, 0);
export const nomeDaTrilha = (t, s) => (t === 'chines' ? 'Chinês' : s.plan.enem.weekend ? 'ENEM' : s.plan.enem.area);

/* ------------------------------------------------ uma atividade qualquer */

/** Apresenta palavras novas: as que já estão na fila e, até a cota do dia, as próximas do curso. */
function Novas({ cards, s, cota, onLocked, ...r }) {
  const [lista, setLista] = useState(cards || null);
  const [falha, setFalha] = useState('');
  const buscar = async () => {
    setFalha('');
    try {
      const fila = vence(s, 'vocab').filter((c) => !c.reps).slice(0, 12);
      const faltam = cota - fila.length;
      let novos = [];
      if (faltam > 0) {
        const vocab = await study('/vocab');
        const prox = palavrasNovas(vocab).slice(0, faltam);
        if (prox.length) novos = await study('/cards', { cards: prox.map(comoCartao) });
      }
      const tudo = [...fila, ...novos];
      if (!tudo.length) return r.onFim?.({ tipo: 'novas', certas: 0, total: 0, ms: 0 });
      return setLista(tudo);
    } catch (e) {
      if (!onLocked?.(e)) setFalha(e.message);
      return undefined;
    }
  };
  useEffect(() => {
    if (!cards) buscar();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!lista) {
    return (
      <Palco cor="cinabrio" progresso={0} onSair={r.onSair}>
        {falha ? <div className="est-prep"><p>{falha}</p><button className="est-bt" onClick={buscar}>Tentar de novo</button></div> : <Preparando>Separando as palavras de hoje…</Preparando>}
      </Palco>
    );
  }
  return <Fila {...r} onLocked={onLocked} inicial={exerciciosNovos(lista)} onFim={(x) => r.onFim?.({ ...x, tipo: 'novas', novas: lista.length, total: x.certas + x.erradas })} />;
}

function Revisar({ cards, tipo, cor, ...r }) {
  const inicial = useMemo(() => cards.map(exercicioDe), []); // eslint-disable-line react-hooks/exhaustive-deps
  return <Fila {...r} cor={cor} inicial={inicial} onFim={(x) => r.onFim?.({ ...x, tipo, total: x.certas + x.erradas })} />;
}

function Escrita({ cards, onFim, ...r }) {
  const inicial = useMemo(() => cards.map((card) => ({ tipo: 'escrever', card, w: { ...card.data }, livre: true })), [cards]);
  return <Fila {...r} inicial={inicial} onFim={(x) => {
    study('/activity', { kind: 'escrita', ms: x.ms }).catch(() => {});
    onFim?.({ ...x, tipo: 'escrever', total: x.certas + x.erradas });
  }} />;
}

/** Abre a atividade pedida em tela cheia. */
export function Atividade({ a, s, onLocked, onSair, onFim, trocar }) {
  const c = { onLocked, onSair, onFim };
  switch (a.tipo) {
    case 'sessao':
      return <Sessao trilha={a.trilha} s={s} {...c} trocar={trocar} />;
    case 'aula':
      return <Aula key={a.topicId} topicId={a.topicId} {...c} />;
    case 'revisar': {
      const cards = a.cards || vence(s, a.kind).filter((x) => a.kind !== 'vocab' || x.reps > 0).slice(0, 60);
      return <Revisar cards={cards} tipo={a.kind === 'conceito' ? 'conceitos' : 'revisar'} cor={a.kind === 'conceito' ? 'azul' : 'cinabrio'} {...c} />;
    }
    case 'novas':
      return <Novas cards={a.cards} s={s} cota={a.cota ?? Math.max(0, s.prefs.novasPorDia - s.plan.chines.newToday)} {...c} />;
    case 'escrever':
      return <Escrita cards={a.cards} {...c} />;
    case 'tons':
      return <Tons modo={a.modo} stats={s.memoria?.tons} {...c} />;
    case 'historia':
      return <Historia h={historias.find((h) => h.id === a.id)} {...c} />;
    case 'conversa':
      return <Conversa cena={a.cena} {...c} />;
    case 'erros':
      return <Questoes erros n={a.n || 12} s={s} onAbrirTema={(id) => trocar({ tipo: 'aula', topicId: id })} {...c} />;
    case 'questoes':
      return <Questoes n={a.n} disciplinas={a.disciplinas} anos={a.anos} s={s} onAbrirTema={(id) => trocar({ tipo: 'aula', topicId: id })} {...c} />;
    case 'simulado':
      return <Simulado tipo={a.simulado} disciplina={a.disciplina} ano={a.ano} continuar={a.continuar} {...c} />;
    default:
      return null;
  }
}

const paraAtividade = (e, s) => ({
  revisar: { tipo: 'revisar', kind: 'vocab' },
  conceitos: { tipo: 'revisar', kind: 'conceito', cards: vence(s, 'conceito').slice(0, 40) },
  novas: { tipo: 'novas', cota: e.qtd },
  aula: { tipo: 'aula', topicId: e.topicId },
  tons: { tipo: 'tons', modo: 'misto' },
  historia: { tipo: 'historia', id: e.historia },
  erros: { tipo: 'erros', n: e.qtd },
  questoes: { tipo: 'questoes', n: e.qtd, disciplinas: [DISCIPLINA_DE[s.plan.enem.area]].filter(Boolean).concat(DISCIPLINA_DE[s.plan.enem.area] ? [] : DISCIPLINES) },
  simulado: { tipo: 'simulado', simulado: 'rapido' },
  redacao: { tipo: 'pagina', pagina: 'redacao' }
}[e.id]);

/* ------------------------------------------------ a sessão */

function Sessao({ trilha, s, onLocked, onSair, onFim, trocar }) {
  const etapas = useMemo(() => etapasDe(s, trilha).filter((e) => !e.feito), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [i, setI] = useState(0);
  const [entre, setEntre] = useState(true);
  const feitas = useRef([]);
  const ini = useRef(Date.now());
  const cor = trilha === 'chines' ? 'cinabrio' : corDe(s.plan.enem.weekend ? '' : s.plan.enem.area);
  const e = etapas[i];

  // Enquanto você revisa, o Hermes já escreve a aula de hoje: quando chegar nela, está pronta.
  useEffect(() => {
    const aula = etapas.find((x) => x.id === 'aula');
    if (aula?.topicId) prepararAula(aula.topicId).catch(() => {});
  }, [etapas]);

  const seguir = (r) => {
    if (r) feitas.current.push({ ...r, nome: e.nome });
    if (i + 1 >= etapas.length) {
      if (!feitas.current.length) return onSair?.();
      return onFim?.({ tipo: 'sessao', trilha, etapas: feitas.current, ms: Date.now() - ini.current });
    }
    setI(i + 1);
    return setEntre(true);
  };
  const comecar = () => (e.id === 'redacao' ? trocar({ tipo: 'pagina', pagina: 'redacao' }) : setEntre(false));
  // Sair no meio depois de já ter feito alguma etapa mostra o resumo do que foi feito.
  const parar = () => (feitas.current.length ? onFim?.({ tipo: 'sessao', trilha, etapas: feitas.current, ms: Date.now() - ini.current, parcial: true }) : onSair?.());
  useKeys({ Enter: () => entre && e && comecar(), Space: () => entre && e && comecar() }, [entre, i]);

  if (!e) {
    return (
      <Palco cor={cor} progresso={1} onSair={onSair}>
        <div className="est-prep"><p>Nada pendente aqui hoje.</p><button className="est-bt" onClick={onSair}>Voltar</button></div>
      </Palco>
    );
  }
  return (
    <Etapas.Provider value={{ nomes: etapas.map((x) => x.nome), i }}>
      {entre ? (
        <Palco cor={cor} progresso={0} onSair={parar}>
          <div className="est-entre" key={i}>
            {feitas.current.at(-1) && <p className="est-entre-ok"><Check size={18} /> {feitas.current.at(-1).tipo === 'novas' ? '' : `${feitas.current.at(-1).nome}: `}{frase(feitas.current.at(-1))}</p>}
            <h1>{e.nome}</h1>
            <p className="est-capa-sub">{COMO[e.id]}</p>
            <div className="est-linha">
              <button className="est-bt" onClick={comecar}>{i === 0 ? 'Começar' : 'Seguir'} <ArrowRight size={18} /> <kbd>enter</kbd></button>
              <button className="est-link" onClick={() => seguir(null)}>Pular por hoje</button>
            </div>
            <ol className="est-entre-lista">{etapas.map((x, k) => <li key={x.id} className={k < i ? 'feita' : k === i ? 'agora' : ''}>{x.nome}<span>{x.qtd ? `${x.qtd} ${x.un}` : x.un}, {x.min} min</span></li>)}</ol>
          </div>
        </Palco>
      ) : (
        <Atividade a={paraAtividade(e, s)} s={s} onLocked={onLocked} onSair={parar} onFim={seguir} trocar={trocar} />
      )}
    </Etapas.Provider>
  );
}

const COMO = {
  revisar: 'As palavras que você está a ponto de esquecer. É a hora em que revisar mais fixa.',
  novas: 'Conheça, reconheça pelo som e no fim lembre sozinho.',
  aula: 'Uma ideia por tela, com perguntas no meio e questões no final.',
  tons: 'Em chinês o tom muda a palavra. Ouça a forma e depois faça com a sua voz.',
  historia: 'Um texto curto em que você já conhece quase tudo.',
  erros: 'As questões que você errou, no dia certo de tentar outra vez.',
  conceitos: 'Responda em voz alta ou de cabeça antes de virar a carta.',
  questoes: 'Questões oficiais. Antes de ver a resposta, diga o quanto você confia nela.',
  simulado: 'Dez questões no ritmo da prova, sem ver a resposta até o fim.',
  redacao: 'A folha de 30 linhas, com relógio e roteiro ao lado.'
};

/* ------------------------------------------------ resumo do que acabou */

export function frase(r) {
  const pl = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  switch (r.tipo) {
    case 'novas': return r.novas ? pl(r.novas, 'palavra nova', 'palavras novas') : 'nenhuma palavra nova';
    case 'revisar': return `${r.certas} de ${r.total} na memória`;
    case 'conceitos': return `${r.certas} de ${r.total} ${r.total === 1 ? 'lembrada' : 'lembradas'}`;
    case 'historia': return 'história lida';
    case 'conversa': return pl(r.total, 'fala sua', 'falas suas');
    case 'escrever': return pl(r.certas, 'palavra escrita', 'palavras escritas');
    default: return `${r.certas} de ${r.total} ${r.total === 1 ? 'certa' : 'certas'}`;
  }
}

const TITULO = { novas: 'Palavras novas na memória', revisar: 'Revisão em dia', conceitos: 'Cartas em dia', tons: 'Treino de tons feito', historia: 'História lida', conversa: 'Conversa encerrada', escrever: 'Escrita feita', erros: 'Erros refeitos', questoes: 'Treino feito', simulado: 'Prova entregue' };

export function Resumo({ r, s, fechar, abrir }) {
  useEffect(() => {
    tocar('fim');
  }, []);
  useKeys({ Enter: fechar }, []);
  const cor = r.trilha === 'chines' || ['novas', 'revisar', 'tons', 'historia', 'conversa', 'escrever'].includes(r.tipo) ? 'cinabrio' : r.trilha === 'enem' ? corDe(s.plan.enem.area) : corDe(r.itens?.[0]?.area);
  const etapas = r.etapas || [];
  const certas = r.etapas ? etapas.reduce((n, e) => n + (e.certas || 0), 0) : r.certas;
  const total = r.etapas ? etapas.reduce((n, e) => n + (e.total || 0), 0) : r.total;
  const outra = r.tipo === 'sessao' && (r.trilha === 'chines' ? 'enem' : 'chines');
  const falta = outra && etapasDe(s, outra).some((e) => !e.feito);
  const inseguras = (r.itens || []).filter((x) => x.ok && x.certeza === 'duvida').length;
  const chutes = (r.itens || []).filter((x) => x.ok && x.certeza === 'chute').length;
  const confiante = (r.itens || []).filter((x) => !x.ok && x.certeza === 'certeza').length;
  return (
    <Palco cor={cor} progresso={1} onSair={fechar} largo={r.tipo === 'simulado'}>
      <div className="est-fim">
        <h1>{r.tipo === 'sessao' ? (r.parcial ? 'Bom trecho' : `${nomeDaTrilha(r.trilha, s)} feito por hoje`) : TITULO[r.tipo] || 'Feito'}</h1>
        <div className="est-fim-nums">
          {total > 0 && <div><b>{certas}<small>/{total}</small></b><span>{{ novas: 'acertos no treino', conversa: 'falas sem correção' }[r.tipo] || 'acertos'}</span></div>}
          <div><b>{mmss(r.ms)}</b><span>de estudo</span></div>
          {s.stats.streak > 1 && <div><b>{s.stats.streak}</b><span>dias seguidos</span></div>}
        </div>
        {etapas.length > 0 && <ul className="est-lista fina">{etapas.map((e, i) => <li key={i}><span><Check size={15} /> {e.nome}</span><b>{frase(e)}</b></li>)}</ul>}
        {r.palavras?.length > 0 && <p className="est-kai est-fim-palavras">{r.palavras.slice(0, 14).join('　')}</p>}
        {r.tipo === 'simulado' && <ResultadoSimulado r={r} />}
        {(inseguras > 0 || chutes > 0 || confiante > 0) && (
          <ul className="est-marcas">
            {confiante > 0 && <li>{confiante === 1 ? 'Em 1 questão' : `Em ${confiante} questões`} você tinha certeza e errou. São as mais importantes de rever.</li>}
            {inseguras > 0 && <li>{inseguras === 1 ? 'Em 1' : `Em ${inseguras}`} você acertou com dúvida: já sabe mais do que pensa.</li>}
            {chutes > 0 && <li>{chutes === 1 ? '1 acerto foi no chute e volta' : `${chutes} acertos foram no chute e voltam`} amanhã.</li>}
          </ul>
        )}
        <div className="est-linha">
          {falta && !r.parcial ? <><button className="est-bt" onClick={() => abrir({ tipo: 'sessao', trilha: outra })}>Agora {nomeDaTrilha(outra, s)} <ArrowRight size={17} /></button><button className="est-bt liso" onClick={fechar}>Parar por aqui</button></> : <button className="est-bt" onClick={fechar}>Voltar ao início <kbd>enter</kbd></button>}
        </div>
      </div>
    </Palco>
  );
}

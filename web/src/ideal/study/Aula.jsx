import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, LoaderCircle, MessageCircleQuestion, PlayCircle, Send, X } from 'lucide-react';
import { study, useCall, useKeys, useElapsed, useGuardado, Rich, LETTERS, gerar, prepararAula, dm } from './kit';
import { Bolhas, corDe, Palco, Retorno, tocar } from './base';
import { PASSOS, PONTUA, useLessonImages } from './Passos';
import { Apresentar, fraseBoa } from './Exercicios';
import { dicionario } from './dados/hsk1';

// A aula em telas: uma ideia por vez, do chute inicial às questões. O que chega primeiro
// do Hermes já dá para fazer; o resto entra enquanto você estuda. Fica salvo onde parou.

const segundos = (ms) => Math.round(ms / 1000);

function Espera({ o, dica }) {
  const t = useElapsed();
  return (
    <div className="est-prep">
      <span className="est-pincel" aria-hidden="true"><i /><i /><i /></span>
      <p>O Hermes está escrevendo {o}. <span className="est-mini">{segundos(t.ms)} s</span></p>
      <p className="est-nota">{dica || 'Costuma levar de 20 a 40 segundos, só na primeira vez que o tema é aberto.'}</p>
    </div>
  );
}

/** As telas da aula, na ordem. Metade pendente e questões viram telas de espera. */
function montar(d) {
  const l = d?.lesson;
  if (!l) return [];
  const t = [{ tipo: 'capa' }];
  if (l.versao === 2 && Array.isArray(l.passos)) {
    l.passos.forEach((p, i) => PASSOS[p.tipo] && t.push({ tipo: 'passo', p, i }));
    if (l.pendente) return [...t, { tipo: 'espera', what: 'aula2', o: 'a segunda metade: exemplo resolvido, prática e desafio' }];
  } else {
    (l.secoes || []).forEach((s) => t.push({ tipo: 'secao', s }));
    (l.vocab || []).forEach((w) => t.push({ tipo: 'palavra', w: dicionario.get(w.hanzi) || w }));
  }
  if (l.dicas?.length || l.videos?.length) t.push({ tipo: 'dicas' });
  const qs = d.quiz?.questoes || [];
  if (qs.length) qs.forEach((q, i) => t.push({ tipo: 'questao', q, i, de: qs.length }));
  else t.push({ tipo: 'espera', what: 'questoes', o: 'as questões' });
  t.push({ tipo: 'fim' });
  return t;
}

export default function Aula({ topicId, onLocked, onSair, onFim }) {
  const [d, setD] = useState(null);
  const [falha, setFalha] = useState('');
  const [pos, setPos] = useGuardado(`idl-aula-${topicId}`, { at: 0, res: {} });
  const [livre, setLivre] = useState({}); // passo liberado agora
  const [marcada, setMarcada] = useState({}); // escolha nas questões, antes de salvar
  const [duvidas, setDuvidas] = useState(false);
  const { error, run } = useCall(onLocked);
  const tempo = useElapsed();
  const inicioQ = useRef(Date.now());
  const vivo = useRef(true);

  const preparar = useCallback(async () => {
    setFalha('');
    try {
      await prepararAula(topicId, (x) => vivo.current && setD(x));
    } catch (e) {
      if (vivo.current && !onLocked?.(e)) setFalha(e.message);
    }
  }, [topicId, onLocked]);
  useEffect(() => {
    vivo.current = true;
    preparar();
    return () => {
      vivo.current = false;
    };
  }, [preparar]);

  const telas = useMemo(() => montar(d), [d]);
  const passos = d?.lesson?.passos || [];
  const [imgs, denovoImg] = useLessonImages(topicId, passos);
  const at = Math.min(pos.at, Math.max(0, telas.length - 1));
  const tela = telas[at];
  const revendo = Boolean(d?.completed_at) && !pos.refazer;
  const cor = corDe(d?.topic);

  const escolhaDe = (t) => (t?.tipo === 'questao' ? (t.q.escolha ?? marcada[t.i] ?? null) : null);
  const pronta = (t) => {
    if (!t) return false;
    if (t.tipo === 'passo') return revendo || livre[t.i] || pos.res[t.i] != null;
    if (t.tipo === 'questao') return escolhaDe(t) != null;
    return t.tipo !== 'espera';
  };
  const ir = (n) => {
    setPos((p) => ({ ...p, at: Math.max(0, Math.min(telas.length - 1, n)) }));
    inicioQ.current = Date.now();
    document.querySelector('.est-palco-corpo')?.scrollTo?.(0, 0);
  };
  const avancar = () => pronta(tela) && at < telas.length - 1 && ir(at + 1);
  const temRetorno = tela?.tipo === 'questao' && escolhaDe(tela) != null;
  useKeys({ Enter: () => !temRetorno && avancar(), ArrowLeft: () => ir(at - 1), ArrowRight: avancar }, [at, telas, livre, pos, marcada]);

  const feito = (i) => (primeira) => {
    const p = passos[i];
    if (pos.res[i] == null && PONTUA.has(p?.tipo) && !revendo) tocar(primeira ? 'certo' : 'errado');
    setLivre((r) => (r[i] ? r : { ...r, [i]: true }));
    setPos((x) => (x.res[i] != null ? x : { ...x, res: { ...x.res, [i]: primeira } }));
  };
  const responder = (t, k) => {
    if (escolhaDe(t) != null) return;
    setMarcada((m) => ({ ...m, [t.i]: k }));
    tocar(k === t.q.correta ? 'certo' : 'errado');
    const ms = Date.now() - inicioQ.current;
    run(async () => {
      try {
        setD(await study(`/lesson/${topicId}/answer`, { index: t.i, choice: k, ms }));
      } catch (e) {
        setMarcada(({ [t.i]: _, ...m }) => m); // não salvou: dá para responder de novo
        throw e;
      }
    });
  };
  const maisQuestoes = () => run(async () => {
    const primeira = telas.findIndex((t) => t.tipo === 'questao');
    const x = await gerar(topicId, 'questoes');
    setMarcada({});
    setD(x);
    ir(primeira);
  });

  // Chegou ao fim: a aula conta como feita e o que ela ensinou entra na memória.
  const concluindo = useRef(false);
  const concluir = useCallback(() => run(async () => {
    if (concluindo.current) return;
    concluindo.current = true;
    try {
      setD(await study(`/lesson/${topicId}/complete`, { ms: tempo.since() }));
      tocar('fim');
    } finally {
      concluindo.current = false;
    }
  }), [run, topicId]); // eslint-disable-line react-hooks/exhaustive-deps
  const noFim = tela?.tipo === 'fim';
  useEffect(() => {
    if (noFim && d && !d.completed_at) concluir();
  }, [noFim, Boolean(d?.completed_at)]); // eslint-disable-line react-hooks/exhaustive-deps

  const refazer = () => {
    setPos({ at: 0, res: {}, refazer: true });
    setLivre({});
  };

  if (!telas.length) {
    return (
      <Palco cor={cor} progresso={0.02} onSair={onSair}>
        {falha || error ? <Falhou msg={falha || error} denovo={preparar} /> : <Espera o={d ? 'esta aula' : 'a aula'} />}
      </Palco>
    );
  }

  const pontuadas = Object.entries(pos.res).filter(([i]) => PONTUA.has(passos[i]?.tipo));
  const esc = escolhaDe(tela);
  const acertou = tela.tipo === 'questao' && esc === tela.q.correta;
  let pe;
  if (temRetorno) {
    pe = <Retorno ok={acertou} titulo={acertou ? 'Certo' : `A certa é a ${LETTERS[tela.q.correta]}`} onSeguir={avancar}><p>{acertou ? 'Puxar da memória é o que fixa.' : 'Ela foi para o caderno de erros e volta amanhã.'}</p></Retorno>;
  } else if (!noFim && tela.tipo !== 'espera') {
    const falta = { explicar: 'Explique para seguir', resolvido: 'Abra todas as etapas', grafico: 'Mexa no gráfico' }[tela.p?.tipo] || 'Responda para seguir';
    pe = (
      <div className="est-acoes larga">
        <button className="est-icone" disabled={!at} onClick={() => ir(at - 1)} aria-label="Tela anterior"><ArrowLeft size={20} /></button>
        <span className="est-mini">{pronta(tela) ? '' : falta}</span>
        <button className="est-bt" disabled={!pronta(tela)} onClick={avancar}>{at === 0 ? (revendo ? 'Rever' : pos.at ? 'Continuar' : 'Começar') : 'Continuar'} <kbd>enter</kbd></button>
      </div>
    );
  }

  const C = tela.tipo === 'passo' ? PASSOS[tela.p.tipo] : null;
  return (
    <Palco
      cor={cor}
      progresso={at / (telas.length - 1)}
      onSair={onSair}
      confirmarSaida={at > 0 && !noFim && 'A aula fica salva neste ponto. É só abrir de novo para continuar.'}
      pe={pe}
      estado={temRetorno ? (acertou ? 'certo' : 'errado') : ''}
      direita={
        <button className={`est-icone ${duvidas ? 'on' : ''}`} onClick={() => setDuvidas((v) => !v)} title="Tirar uma dúvida" aria-label="Tirar uma dúvida"><MessageCircleQuestion size={21} /></button>
      }
    >
      {error && <p className="est-aviso" role="alert">{error}</p>}
      <div key={`${topicId}${at}${tela.tipo}`} className={`est-ex est-tela t-${tela.tipo} ${tela.p ? `p-${tela.p.tipo}` : ''}`}>
        {tela.tipo === 'capa' && (
          <div className="est-capa">
            <p className="est-pede">{d.topic.track === 'chines' ? 'Chinês' : d.topic.area}</p>
            <h1>{d.lesson.titulo || d.topic.title}</h1>
            {d.lesson.resumo && <p className="est-capa-sub">{d.lesson.resumo}</p>}
            {d.lesson.gancho && <blockquote>{d.lesson.gancho}</blockquote>}
            {revendo && <p className="est-nota">Aula feita em {dm(d.completed_at)}. <button className="est-link" onClick={refazer}>Refazer do começo</button></p>}
          </div>
        )}
        {C && <C p={tela.p} done={revendo || pos.res[tela.i] != null} active onDone={feito(tela.i)} topicId={topicId} idx={tela.i} img={imgs[tela.i]} onRetryImg={() => denovoImg(tela.i)} />}
        {tela.tipo === 'secao' && (
          <article className="est-secao">
            <h2>{tela.s.titulo}</h2>
            <Rich text={tela.s.texto} />
          </article>
        )}
        {tela.tipo === 'palavra' && <Apresentar ex={{ w: tela.w, f: fraseBoa(tela.w) }} />}
        {tela.tipo === 'dicas' && (
          <article className="est-secao">
            {d.lesson.dicas?.length > 0 && (
              <>
                <h2>{d.topic.track === 'chines' ? 'Onde brasileiro escorrega' : 'Pegadinhas do ENEM'}</h2>
                <ul className="est-marcas">{d.lesson.dicas.map((x, i) => <li key={i}>{x}</li>)}</ul>
              </>
            )}
            {d.lesson.videos?.length > 0 && (
              <div className="est-videos">
                <h3>Quer ver em vídeo?</h3>
                {d.lesson.videos.map((v, i) => (
                  <a key={i} href={`https://www.youtube.com/results?search_query=${encodeURIComponent(v.busca)}`} target="_blank" rel="noreferrer">
                    <PlayCircle size={18} /> <span><b>{v.canal || 'YouTube'}</b> {v.busca}</span>
                  </a>
                ))}
              </div>
            )}
          </article>
        )}
        {tela.tipo === 'questao' && <QuestaoAula t={tela} escolha={esc} responder={(k) => responder(tela, k)} />}
        {tela.tipo === 'espera' && (falha ? <Falhou msg={falha} denovo={preparar} /> : <Espera o={tela.o} dica="Já já aparece aqui. Se quiser, volte uma tela e releia." />)}
        {noFim && (
          <Fim d={d} pontuadas={pontuadas} error={error} concluir={concluir} refazer={refazer} mais={maisQuestoes} seguir={() => onFim?.({ tipo: 'aula', titulo: d.topic.title, certas: d.correct, total: d.answered, ms: tempo.since() })} />
        )}
      </div>
      {duvidas && <Duvidas d={d} setD={setD} topicId={topicId} onLocked={onLocked} fechar={() => setDuvidas(false)} />}
    </Palco>
  );
}

function Falhou({ msg, denovo }) {
  return (
    <div className="est-prep">
      <p>{msg}</p>
      <button className="est-bt" onClick={denovo}>Tentar de novo</button>
    </div>
  );
}

function QuestaoAula({ t, escolha, responder }) {
  const { q } = t;
  useKeys(Object.fromEntries(q.alternativas.flatMap((_, k) => [[LETTERS[k].toLowerCase(), () => responder(k)], [String(k + 1), () => responder(k)]])), [t, escolha]);
  return (
    <div className="est-questao">
      <div className="est-questao-r">
        <p className="est-pede">Questão {t.i + 1} de {t.de}, sem olhar a aula</p>
        <Rich text={q.enunciado} className="est-enunciado" />
        <Alternativas textos={q.alternativas} certa={escolha != null ? q.correta : null} escolha={escolha} onEscolher={responder} />
        {escolha != null && q.explicacao && <div className="est-explica"><Rich text={q.explicacao} /></div>}
      </div>
    </div>
  );
}

/** Alternativas A–E com a bolha do cartão-resposta. `certa` só depois de responder. */
export function Alternativas({ textos, imagens = [], certa, escolha, onEscolher }) {
  const aberta = certa == null;
  return (
    <ol className="est-alts">
      {textos.map((x, k) => {
        const cls = aberta ? (k === escolha ? 'picked' : '') : k === certa ? 'right' : k === escolha ? 'wrong' : 'dim';
        return (
          <li key={k}>
            <button className={cls} disabled={!aberta} aria-pressed={k === escolha} onClick={() => onEscolher(k)}>
              <b>{LETTERS[k]}</b>
              <span>
                {x && <Rich text={x} />}
                {imagens[k] && <img src={imagens[k]} alt={`Alternativa ${LETTERS[k]}`} loading="lazy" className="est-q-img" />}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function Fim({ d, pontuadas, error, concluir, refazer, mais, seguir }) {
  const [pedindo, setPedindo] = useState(false);
  const qs = d.quiz?.questoes || [];
  const certas = qs.filter((q) => q.escolha === q.correta).length;
  const primeira = pontuadas.filter(([, v]) => v).length;
  const ch = d.topic.track === 'chines';
  const cartas = ch ? d.lesson.vocab?.length || 0 : null;
  useKeys({ Enter: () => d.completed_at && seguir() }, [d]);
  return (
    <div className="est-fim">
      <h1>{certas >= qs.length * 0.7 ? 'Aula feita' : 'Aula feita, com pontos para voltar'}</h1>
      <div className="est-fim-nums">
        <div>
          <b>{certas}<small>/{qs.length}</small></b>
          <span>questões certas</span>
          <Bolhas itens={qs.map((q) => (q.escolha == null ? '' : q.escolha === q.correta ? 1 : 0))} rotulo={`${certas} de ${qs.length} certas`} />
        </div>
        {pontuadas.length > 0 && (
          <div>
            <b>{primeira}<small>/{pontuadas.length}</small></b>
            <span>passos de primeira</span>
          </div>
        )}
      </div>
      <p>{ch ? `${cartas} ${cartas === 1 ? 'palavra entrou' : 'palavras entraram'} na sua memória e já aparecem na próxima sessão.` : 'Os pontos principais viraram cartas de memória. A primeira revisão é amanhã.'}</p>
      {error && !d.completed_at && <p className="est-aviso">{error} <button className="est-link" onClick={concluir}>Tentar de novo</button></p>}
      <div className="est-linha">
        <button className="est-bt" disabled={!d.completed_at} onClick={seguir}>{d.completed_at ? 'Continuar' : 'Salvando…'} <kbd>enter</kbd></button>
        <button className="est-bt liso" disabled={pedindo} onClick={async () => (setPedindo(true), await mais(), setPedindo(false))}>{pedindo && <LoaderCircle size={15} className="est-gira" />} {pedindo ? 'Escrevendo…' : 'Mais questões'}</button>
        <button className="est-link" onClick={refazer}>Refazer a aula</button>
      </div>
    </div>
  );
}

function Duvidas({ d, setD, topicId, onLocked, fechar }) {
  const [txt, setTxt] = useState('');
  const { busy, error, run } = useCall(onLocked);
  const fim = useRef(null);
  useEffect(() => {
    fim.current?.scrollIntoView({ block: 'end' });
  }, [d.chat?.length, busy]);
  const perguntar = () => run(async () => {
    const pergunta = txt.trim();
    if (!pergunta || busy) return;
    setD(await study(`/lesson/${topicId}/ask`, { pergunta }));
    setTxt('');
  });
  return (
    <aside className="est-duvidas" aria-label="Dúvidas">
      <header>
        <h3>Dúvidas da aula</h3>
        <button className="est-icone" onClick={fechar} aria-label="Fechar"><X size={18} /></button>
      </header>
      <div className="est-duvidas-corpo">
        {!d.chat?.length && !busy && <p className="est-nota">Pergunte do seu jeito. O Hermes responde sabendo em que aula você está.</p>}
        {(d.chat || []).map((c, i) => (
          <div key={i}>
            <p className="eu">{c.p}</p>
            <Rich text={c.r} />
          </div>
        ))}
        {busy && <p className="est-nota"><LoaderCircle size={14} className="est-gira" /> Pensando na resposta…</p>}
        {error && <p className="est-aviso">{error}</p>}
        <span ref={fim} />
      </div>
      <form onSubmit={(e) => (e.preventDefault(), perguntar())}>
        <textarea className="est-campo" rows={2} autoFocus value={txt} placeholder="Não entendi por que…" onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) (e.preventDefault(), perguntar());
          if (e.key === 'Escape') (e.stopPropagation(), fechar());
        }} />
        <button className="est-bt" disabled={busy || !txt.trim()} aria-label="Perguntar"><Send size={16} /></button>
      </form>
    </aside>
  );
}

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Flag, LoaderCircle, Sparkles } from 'lucide-react';
import { study, useCall, useKeys, useElapsed, useGuardado, Rich, LETTERS, AREA_LABEL, DISCIPLINA_DE, DISCIPLINES, YEARS, enemRef, enemExam, drawQuestions, sortearAnos, enemText, enemQuestion, mmss, dm } from './kit';
import { AvisoFalhas, Bolhas, corDe, Dialogo, Palco, Retorno, tocar, useSalvar } from './base';
import { Alternativas } from './Aula';
import { Rota } from './Chines';

// ENEM com as provas oficiais (2009–2023). Antes de ver a resposta você diz o quanto tem
// certeza: acertar no chute também volta. Errou, marca o motivo; o caderno devolve a
// questão nos dias certos.

const PACE_MS = 3 * 60 * 1000; // ritmo da prova: ~3 min por questão
const CERTEZAS = [['certeza', 'Tenho certeza'], ['duvida', 'Fiquei em dúvida'], ['chute', 'Chutei']];
export const MOTIVOS = { conteudo: 'Não sabia o conteúdo', leitura: 'Li errado', conta: 'Errei a conta ou a marcação', tempo: 'Fui com pressa' };
const areaDaQuestao = (q) => (q.ia ? q.area : AREA_LABEL[q.discipline]);

/* ------------------------------------------------ uma questão */

export function Questao({ q, escolha, onEscolher, revelar, explicacao }) {
  const travada = Boolean(revelar);
  useKeys(Object.fromEntries(LETTERS.map((l) => [l.toLowerCase(), () => !travada && onEscolher?.(l)])), [q, travada]);
  const longa = (q.context || '').length > 420 || /!\[/.test(q.context || ''); // com figura, ela fica ao lado das alternativas
  return (
    <div className={`est-questao ${longa ? 'dupla' : ''}`}>
      {longa && <div className="est-texto"><Rich text={q.context} /></div>}
      <div className="est-questao-r">
        <p className="est-pede">{q.ia ? `Questão da aula: ${q.tema || q.area}` : `ENEM ${q.year}, questão ${q.index}. ${areaDaQuestao(q)}${q.language ? `, ${q.language === 'ingles' ? 'inglês' : 'espanhol'}` : ''}`}</p>
        {!longa && q.context && <div className="est-texto curta"><Rich text={q.context} /></div>}
        {q.alternativesIntroduction && <Rich text={q.alternativesIntroduction} className="est-enunciado" />}
        <Alternativas
          textos={q.alternatives.map((a) => a.text)}
          imagens={q.alternatives.map((a) => a.file)}
          escolha={escolha ? LETTERS.indexOf(escolha) : null}
          certa={revelar ? LETTERS.indexOf(q.correctAlternative) : null}
          onEscolher={(k) => onEscolher?.(LETTERS[k])}
        />
        {explicacao}
      </div>
    </div>
  );
}

function Explicacao({ e }) {
  return (
    <div className="est-explica">
      {e.conceito && <h3>{e.conceito}</h3>}
      <Rich text={e.explicacao} />
      {e.erro && <div className="armadilha"><b>A armadilha</b><Rich text={e.erro} /></div>}
    </div>
  );
}

/** Carta de erro → questão pronta para refazer. */
async function questaoDoCartao(card) {
  const d = card.data;
  if (d.fonte === 'enem') {
    const [, ano, indice, lingua] = card.ref.split(':');
    return enemQuestion(Number(ano), Number(indice), lingua);
  }
  return { ia: true, area: d.area, tema: d.tema, alternativesIntroduction: d.enunciado, alternatives: d.alternativas.map((t, k) => ({ letter: LETTERS[k], text: t })), correctAlternative: LETTERS[d.correta], explicacao: d.explicacao };
}

const VISTAS = 'idl-vistas';
const lerVistas = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(VISTAS) || '[]'));
  } catch {
    return new Set();
  }
};
const guardarVista = (ref) => {
  try {
    localStorage.setItem(VISTAS, JSON.stringify([...lerVistas().add(ref)].slice(-900)));
  } catch {
    /* sem armazenamento */
  }
};

/* ------------------------------------------------ treino e refazer erros */

/** `erros`: refaz o caderno. Sem isso, sorteia `n` questões das disciplinas pedidas. */
export function Questoes({ n = 10, disciplinas = DISCIPLINES, anos = YEARS, erros, s, onLocked, onSair, onFim, onAbrirTema }) {
  const [lista, setLista] = useState(null); // [{ q, card? }]
  const [falha, setFalha] = useState('');
  const [i, setI] = useState(0);
  const [esc, setEsc] = useState(null);
  const [certeza, setCerteza] = useState(null); // preenchido = respondida
  const [motivo, setMotivo] = useState(null);
  const [explic, setExplic] = useState({});
  const ex = useCall(onLocked);
  const { salvar, falhas, tentar } = useSalvar(onLocked);
  const tempo = useElapsed(Boolean(lista) && !certeza);
  const placar = useRef({ ini: Date.now(), itens: [] });
  const pendente = useRef(Promise.resolve());

  const carregar = useCallback(async () => {
    setFalha('');
    try {
      let itens;
      if (erros) {
        const cards = (await study('/errors')).filter((c) => c.vence).slice(0, n);
        itens = (await Promise.all(cards.map(async (card) => ({ card, q: await questaoDoCartao(card).catch(() => null) })))).filter((x) => x.q);
        if (!itens.length) throw new Error(cards.length ? 'As provas oficiais não carregaram agora. Tente de novo em instantes.' : 'Nenhum erro para refazer agora.');
      } else {
        const vistas = lerVistas();
        const qs = await drawQuestions({ n, disciplines: disciplinas, years: anos, exclude: vistas });
        if (!qs.length) throw new Error('As provas oficiais não carregaram. Confira a internet e tente de novo.');
        itens = qs.map((q) => ({ q }));
      }
      setLista(itens);
      tempo.reset();
    } catch (e) {
      if (!onLocked?.(e)) setFalha(e.message);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    carregar();
  }, [carregar]);

  const item = lista?.[i];
  const q = item?.q;
  const ref = item?.card?.ref || (q && enemRef(q));
  const ok = certeza && esc === q.correctAlternative;

  const responder = (c) => {
    if (!esc || certeza) return;
    const ms = tempo.since();
    const acertou = esc === q.correctAlternative;
    setCerteza(c);
    tocar(acertou ? 'certo' : 'errado');
    placar.current.itens.push({ ok: acertou, ms, certeza: c, area: areaDaQuestao(q) });
    pendente.current = salvar(async () => {
      if (item.card) return study('/review', { id: item.card.id, grade: !acertou ? 1 : c === 'chute' ? 1 : c === 'duvida' ? 2 : 3, ms });
      guardarVista(ref);
      return study('/attempt', { ref, discipline: q.discipline, year: q.year, index: q.index, chosen: esc, correct: q.correctAlternative, ok: acertou, ms, certeza: c });
    });
  };
  const porque = (m) => {
    setMotivo(m);
    // o cartão do erro só existe depois que a resposta foi salva
    pendente.current.then(() => salvar(() => study('/errors/reason', { ref, motivo: m })));
  };
  const seguir = () => {
    setEsc(null);
    setCerteza(null);
    setMotivo(null);
    document.querySelector('.est-palco-corpo')?.scrollTo?.(0, 0);
    if (i + 1 < lista.length) {
      setI(i + 1);
      return tempo.reset();
    }
    tocar('fim');
    const its = placar.current.itens;
    return onFim?.({ tipo: erros ? 'erros' : 'questoes', certas: its.filter((x) => x.ok).length, total: its.length, ms: Date.now() - placar.current.ini, itens: its });
  };
  const explicar = () => ex.run(async () => {
    const out = q.ia ? { explicacao: q.explicacao || 'Esta questão veio sem explicação.' } : await study('/explain', { ref, area: AREA_LABEL[q.discipline], ...enemText(q), correta: q.correctAlternative, escolha: esc });
    setExplic((m) => ({ ...m, [ref]: out }));
    setTimeout(() => document.querySelector('.est-explica')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60);
  });
  useKeys({ 1: () => responder('certeza'), 2: () => responder('duvida'), 3: () => responder('chute'), h: () => certeza && !explic[ref] && explicar() }, [esc, certeza, i, lista, explic]);

  const cor = corDe(q ? areaDaQuestao(q) : disciplinas.length === 1 ? AREA_LABEL[disciplinas[0]] : '');
  if (!lista) {
    return (
      <Palco cor={cor} progresso={0} onSair={onSair}>
        <div className="est-prep">
          {falha ? <><p>{falha}</p><button className="est-bt" onClick={carregar}>Tentar de novo</button></> : <><span className="est-pincel" aria-hidden="true"><i /><i /><i /></span><p>{erros ? 'Separando os erros de hoje…' : 'Abrindo as provas oficiais…'}</p></>}
        </div>
      </Palco>
    );
  }
  const e = explic[ref];
  const tema = e?.tema_id && s?.curriculum?.topics.find((t) => t.id === e.tema_id);
  return (
    <Palco
      cor={cor}
      largo
      progresso={i / lista.length}
      onSair={onSair}
      confirmarSaida={i > 0 || Boolean(certeza)}
      estado={certeza ? (ok ? (certeza === 'chute' ? 'quase' : 'certo') : 'errado') : ''}
      direita={<span className={`est-conta ${tempo.ms > PACE_MS && !certeza ? 'ruim' : ''}`} title="Na prova são cerca de 3 minutos por questão">{mmss(tempo.ms)}</span>}
      pe={certeza ? (
        <Retorno
          ok={ok ? (certeza === 'chute' ? undefined : true) : false}
          titulo={ok ? (certeza === 'chute' ? 'Certo, mas no chute' : 'Certo') : `A certa é a ${q.correctAlternative}`}
          onSeguir={seguir}
          extra={!e && <button className="est-bt liso" disabled={ex.busy} onClick={explicar}>{ex.busy ? <LoaderCircle size={16} className="est-gira" /> : <Sparkles size={16} />} {ex.busy ? 'Resolvendo…' : 'Explicar'} <kbd>H</kbd></button>}
        >
          {ok ? <p>{certeza === 'chute' ? 'Ela volta amanhã, para você acertar sabendo.' : certeza === 'duvida' ? 'Confie mais: seu raciocínio estava certo.' : 'E você sabia que sabia.'}</p> : (
            <div className="est-motivos" role="group" aria-label="Por que errou?">
              <span>Por que errou?</span>
              {Object.entries(MOTIVOS).map(([m, r]) => <button key={m} aria-pressed={motivo === m} onClick={() => porque(m)}>{r}</button>)}
            </div>
          )}
        </Retorno>
      ) : (
        <div className="est-certeza">
          <span>{esc ? 'Quanto você confia nessa resposta?' : <>Escolha uma alternativa <kbd>A a E</kbd></>}</span>
          <div>{CERTEZAS.map(([c, r], k) => <button key={c} className="est-bt liso" disabled={!esc} onClick={() => responder(c)}>{r} <kbd>{k + 1}</kbd></button>)}</div>
        </div>
      )}
    >
      <AvisoFalhas falhas={falhas} tentar={tentar} />
      <div key={ref} className="est-ex">
        <Questao q={q} escolha={esc} onEscolher={setEsc} revelar={Boolean(certeza)} explicacao={
          <>
            {ex.error && <p className="est-aviso" role="alert">{ex.error}</p>}
            {e && <Explicacao e={e} />}
            {tema && onAbrirTema && <button className="est-link" onClick={() => onAbrirTema(tema.id)}><BookOpen size={15} /> Ver a aula: {tema.title}</button>}
          </>
        } />
      </div>
    </Palco>
  );
}

/* ------------------------------------------------ simulado */

const TIPOS = {
  rapido: { nome: 'Rápido', sub: '10 questões, 30 min', n: 10, min: 30, disc: DISCIPLINES },
  dia1: { nome: '1º dia', sub: 'Linguagens e Humanas: 90 questões, 4h30', n: 90, min: 270, disc: ['linguagens', 'ciencias-humanas'] },
  dia2: { nome: '2º dia', sub: 'Natureza e Matemática: 90 questões, 5h', n: 90, min: 300, disc: ['ciencias-natureza', 'matematica'] },
  area: { nome: 'Uma área', sub: '45 questões, 2h15', n: 45, min: 135 }
};
const SIM = 'idl-simulado';
export const simuladoAberto = () => {
  try {
    const x = JSON.parse(localStorage.getItem(SIM) || 'null');
    return x?.refs?.length ? x : null;
  } catch {
    return null;
  }
};
const gravarSim = (x) => {
  try {
    if (x) localStorage.setItem(SIM, JSON.stringify(x));
    else localStorage.removeItem(SIM);
  } catch {
    /* sem armazenamento: segue sem salvar */
  }
};
const hms = (ms) => {
  const m = Math.max(0, Math.ceil(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}` : mmss(ms);
};

export function Simulado({ tipo = 'rapido', disciplina, ano, continuar, onLocked, onSair, onFim }) {
  const [qs, setQs] = useState(null);
  const [falha, setFalha] = useState('');
  const [resp, setResp] = useState({});
  const [marcadas, setMarcadas] = useState({}); // para rever antes de entregar
  const [i, setI] = useState(0);
  const [resta, setResta] = useState(0);
  const [entregar, setEntregar] = useState(false);
  const [mapa, setMapa] = useState(false);
  const [enviando, setEnviando] = useState('');
  const { salvar, falhas, tentar } = useSalvar(onLocked);
  const r = useRef({ id: '', gasto: {}, tick: Date.now(), total: 0, ordem: [], entregue: false });

  const carregar = useCallback(async () => {
    setFalha('');
    try {
      const salvo = continuar && simuladoAberto();
      if (salvo) {
        // Volta as mesmas questões, na mesma ordem, com o relógio de onde parou.
        const anos = [...new Set(salvo.refs.map((x) => Number(x.split(':')[1])))];
        await Promise.all(anos.map((a) => enemExam(a)));
        const l = (await Promise.all(salvo.refs.map((x) => {
          const [, a, k, lingua] = x.split(':');
          return enemQuestion(Number(a), Number(k), lingua);
        }))).filter(Boolean);
        Object.assign(r.current, { id: salvo.id, gasto: salvo.gasto || {}, total: salvo.total, ordem: salvo.ordem || [] });
        setResp(salvo.resp || {});
        setMarcadas(salvo.marcadas || {});
        setI(Math.min(salvo.i || 0, l.length - 1));
        setResta(salvo.resta);
        setQs(l);
      } else {
        const t = TIPOS[tipo] || TIPOS.rapido;
        const disc = tipo === 'area' ? [disciplina] : t.disc;
        let l;
        if (ano) l = (await enemExam(ano)).filter((q) => disc.includes(q.discipline)).sort((a, b) => a.index - b.index).slice(0, t.n);
        else {
          // mesma quantidade por área, em blocos, como no caderno
          const anosSorteados = sortearAnos(YEARS, 4); // os mesmos para todas as áreas: menos provas para baixar
          l = (await Promise.all(disc.map((d) => drawQuestions({ n: Math.ceil(t.n / disc.length), disciplines: [d], years: anosSorteados, exclude: lerVistas() })))).flat().slice(0, t.n);
        }
        if (!l.length) throw new Error('As provas oficiais não carregaram. Confira a internet e tente de novo.');
        const total = Math.round((t.min * 60000 * l.length) / t.n);
        Object.assign(r.current, { id: `s${Date.now().toString(36)}`, gasto: {}, total, ordem: [] });
        setResta(total);
        setQs(l);
      }
      r.current.tick = Date.now();
    } catch (e) {
      setFalha(e.message);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    carregar();
  }, [carregar]);

  // O relógio só anda com o simulado aberto; se fechar, continua de onde parou.
  useEffect(() => {
    if (!qs || enviando) return undefined;
    const t = setInterval(() => {
      const passou = Math.min(90000, Date.now() - r.current.tick); // computador que dormiu não come a prova
      r.current.tick = Date.now();
      const k = enemRef(qs[i]);
      r.current.gasto[k] = (r.current.gasto[k] || 0) + passou;
      setResta((x) => Math.max(0, x - passou));
    }, 1000);
    return () => clearInterval(t);
  }, [qs, i, enviando]);
  useEffect(() => {
    if (qs && !r.current.entregue) gravarSim({ id: r.current.id, refs: qs.map(enemRef), resp, marcadas, i, resta, total: r.current.total, gasto: r.current.gasto, ordem: r.current.ordem, tipo });
  }, [qs, resp, marcadas, i, resta]); // eslint-disable-line react-hooks/exhaustive-deps

  const feitas = qs ? qs.filter((q) => resp[enemRef(q)]).length : 0;
  const finalizar = async () => {
    if (r.current.entregue) return;
    r.current.entregue = true;
    setEntregar(false);
    setEnviando('Corrigindo…');
    const itens = qs.map((q) => {
      const ref = enemRef(q);
      return { q, ref, escolha: resp[ref] || '', ok: resp[ref] === q.correctAlternative, ms: r.current.gasto[ref] || 0, area: AREA_LABEL[q.discipline] };
    });
    for (let k = 0; k < itens.length; k += 6) {
      setEnviando(`Corrigindo ${Math.min(k + 6, itens.length)} de ${itens.length}…`);
      await Promise.all(itens.slice(k, k + 6).map((x) => salvar(() => study('/attempt', { ref: x.ref, discipline: x.q.discipline, year: x.q.year, index: x.q.index, chosen: x.escolha, correct: x.q.correctAlternative, ok: x.ok, ms: x.ms, mode: 'simulado', simulado: r.current.id }))));
      itens.slice(k, k + 6).forEach((x) => guardarVista(x.ref));
    }
    gravarSim(null);
    tocar('fim');
    onFim?.({ tipo: 'simulado', certas: itens.filter((x) => x.ok).length, total: itens.length, ms: r.current.total - resta, itens });
  };
  const tempoFim = qs && resta <= 0;
  useEffect(() => {
    if (tempoFim) finalizar();
  }, [tempoFim]); // eslint-disable-line react-hooks/exhaustive-deps
  const ir = (n) => {
    setI(Math.max(0, Math.min(qs.length - 1, n)));
    setMapa(false);
    document.querySelector('.est-palco-corpo')?.scrollTo?.(0, 0);
  };
  useKeys({ ArrowRight: () => qs && ir(i + 1), ArrowLeft: () => qs && ir(i - 1), Enter: () => qs && !entregar && ir(i + 1), m: () => setMapa((v) => !v) }, [qs, i, entregar]);

  if (!qs || enviando) {
    return (
      <Palco cor="cinza" progresso={enviando ? 1 : 0} onSair={onSair}>
        <AvisoFalhas falhas={falhas} tentar={tentar} />
        <div className="est-prep">{falha ? <><p>{falha}</p><button className="est-bt" onClick={carregar}>Tentar de novo</button></> : <><span className="est-pincel" aria-hidden="true"><i /><i /><i /></span><p>{enviando || 'Montando a prova…'}</p></>}</div>
      </Palco>
    );
  }
  const q = qs[i];
  const ref = enemRef(q);
  return (
    <Palco
      cor={corDe(AREA_LABEL[q.discipline])}
      largo
      progresso={feitas / qs.length}
      onSair={onSair}
      confirmarSaida="O simulado fica guardado neste navegador, com o relógio parado. Dá para continuar depois."
      direita={<><button className="est-bt liso p" onClick={() => setMapa((v) => !v)} aria-expanded={mapa}>{i + 1}/{qs.length}</button><span className={`est-conta ${resta < 10 * 60000 ? 'ruim' : ''}`}>{hms(resta)}</span></>}
      pe={
        <div className="est-acoes larga">
          <button className="est-bt liso" disabled={!i} onClick={() => ir(i - 1)} aria-label="Anterior"><ArrowLeft size={18} /></button>
          <button className="est-link" aria-pressed={Boolean(marcadas[ref])} onClick={() => setMarcadas((m) => ({ ...m, [ref]: !m[ref] }))}><Flag size={15} fill={marcadas[ref] ? 'currentColor' : 'none'} /> {marcadas[ref] ? 'Marcada para rever' : 'Rever depois'}</button>
          {i + 1 < qs.length ? <button className="est-bt" onClick={() => ir(i + 1)}>Próxima <ArrowRight size={18} /></button> : <button className="est-bt" onClick={() => setEntregar(true)}>Entregar</button>}
        </div>
      }
    >
      {mapa && (
        <div className="est-cartao">
          <div className="est-cartao-topo"><h3>Cartão-resposta</h3><button className="est-bt p" onClick={() => setEntregar(true)}>Entregar a prova</button></div>
          <div className="est-cartao-grade">{qs.map((x, k) => { const c = enemRef(x); return <button key={c} className={`${k === i ? 'aqui' : ''} ${resp[c] ? 'feita' : ''} ${marcadas[c] ? 'rever' : ''}`} onClick={() => ir(k)} aria-label={`Questão ${k + 1}${resp[c] ? `, marcada ${resp[c]}` : ', em branco'}`}><small>{k + 1}</small><b>{resp[c] || ''}</b></button>; })}</div>
        </div>
      )}
      <div key={ref} className="est-ex"><Questao q={q} escolha={resp[ref]} onEscolher={(l) => setResp((x) => ({ ...x, [ref]: l }))} /></div>
      {entregar && (
        <Dialogo titulo="Entregar a prova?" onFechar={() => setEntregar(false)} acoes={<><button className="est-bt liso" onClick={() => setEntregar(false)}>Voltar para a prova</button><button className="est-bt" autoFocus onClick={finalizar}>Entregar</button></>}>
          {feitas < qs.length ? `${qs.length - feitas === 1 ? 'Falta 1 questão' : `Faltam ${qs.length - feitas} questões`} em branco. Na prova, em branco e errada valem o mesmo: vale chutar.` : `Todas respondidas, com ${hms(resta)} de sobra.`}
        </Dialogo>
      )}
    </Palco>
  );
}

/** Resultado: por área, ritmo no começo e no fim, e o que rever. */
export function ResultadoSimulado({ r }) {
  const areas = {};
  for (const x of r.itens) {
    const a = (areas[x.area] ||= { n: 0, ok: 0, ms: 0 });
    a.n++;
    a.ms += x.ms;
    if (x.ok) a.ok++;
  }
  const terco = Math.max(1, Math.floor(r.itens.length / 3));
  const taxa = (l) => Math.round((l.filter((x) => x.ok).length / l.length) * 100);
  const [ini, fim] = [taxa(r.itens.slice(0, terco)), taxa(r.itens.slice(-terco))];
  const lentas = r.itens.filter((x) => x.ms > 5 * 60000).length;
  const brancas = r.itens.filter((x) => !x.escolha).length;
  const erradas = r.itens.filter((x) => !x.ok);
  return (
    <>
      <ul className="est-areas">
        {Object.entries(areas).map(([a, x]) => (
          <li key={a} className={`cad-${corDe(a)}`}><b>{a}</b><span className="barra"><i style={{ width: `${(x.ok / x.n) * 100}%` }} /></span><span>{x.ok}/{x.n}</span><small>{mmss(x.ms / x.n)} por questão</small></li>
        ))}
      </ul>
      <ul className="est-marcas">
        {r.itens.length >= 30 && <li>{ini - fim >= 15 ? `Você acertou ${ini}% no primeiro terço e ${fim}% no último: o cansaço pesou. Treine provas longas.` : fim - ini >= 15 ? `Você melhorou ao longo da prova: ${ini}% no começo, ${fim}% no fim.` : `Ritmo estável: ${ini}% no começo e ${fim}% no fim.`}</li>}
        {lentas > 0 && <li>{lentas === 1 ? '1 questão passou' : `${lentas} questões passaram`} de 5 minutos. Na prova, pule e volte depois.</li>}
        {brancas > 0 && <li>{brancas === 1 ? '1 ficou' : `${brancas} ficaram`} em branco.</li>}
        {erradas.length > 0 && <li>{erradas.length === 1 ? 'O erro já está' : `Os ${erradas.length} erros já estão`} no caderno e {erradas.length === 1 ? 'volta' : 'voltam'} amanhã.</li>}
      </ul>
      {erradas.length > 0 && (
        <div className="est-erradas">
          {erradas.map((x) => <details key={x.ref}><summary>ENEM {x.q.year}, questão {x.q.index} <span className="est-mini">{x.area} · você {x.escolha || 'em branco'}, certa {x.q.correctAlternative}</span></summary><Questao q={x.q} escolha={x.escolha} revelar /></details>)}
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------ página do ENEM */

export default function Enem({ s, abrir }) {
  const hoje = s.plan.enem;
  const [area, setArea] = useState(hoje.area && hoje.area !== 'Redação' ? hoje.area : 'Matemática');
  const [anos, setAnos] = useGuardado('idl-anos', 'todos');
  const [prova, setProva] = useState('');
  const aberto = simuladoAberto();
  const dias = Math.max(0, Math.ceil((new Date(`${s.curriculum.enemDate}T12:00:00-03:00`) - Date.now()) / 86400000));
  const acc = useMemo(() => Object.fromEntries((s.stats.byArea || []).map((a) => [a.area, a])), [s]);
  const areas = ['Matemática', 'Natureza', 'Humanas', 'Linguagens', 'Redação'];
  const listaAnos = anos === 'recentes' ? YEARS.slice(0, 6) : YEARS;
  const temas = s.curriculum.topics.filter((t) => t.track === 'enem');
  const dadas = temas.filter((t) => s.dominio?.[t.id] >= 1).length;
  const feitas = (a) => temas.filter((t) => t.area === a && s.dominio?.[t.id] >= 1).length;
  const iniciar = (tipo) => abrir({ tipo: 'simulado', simulado: tipo, disciplina: DISCIPLINA_DE[area] || 'matematica', ano: prova ? Number(prova) : undefined });
  return (
    <div className={`est-pagina cad-${corDe(area)}`}>
      <section className="est-cartaz enem">
        <div className="est-cartaz-txt">
          <h1>ENEM</h1>
          <p className="est-cartaz-num"><b>{dias}</b> dias até {new Date(`${s.curriculum.enemDate}T12:00:00-03:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
          <div className="est-linha">
            <button className="est-bt" onClick={() => abrir({ tipo: 'sessao', trilha: 'enem' })}>Começar a sessão <ArrowRight size={17} /></button>
            {hoje.errorsDue > 0 && <button className="est-bt liso" onClick={() => abrir({ tipo: 'erros' })}>Refazer erros ({hoje.errorsDue})</button>}
          </div>
        </div>
        <figure>
          <Bolhas className="gigante" itens={Array.from({ length: 45 }, (_, k) => (k < Math.round((dadas / temas.length) * 45) ? 2 : ''))} rotulo={`${dadas} de ${temas.length} aulas feitas`} />
          <figcaption>{dadas} de {temas.length} aulas feitas</figcaption>
        </figure>
      </section>

      <div className="est-cadernos" role="tablist" aria-label="Matérias">
        {areas.map((a) => (
          <button key={a} role="tab" aria-selected={a === area} className={`cad-${corDe(a)}`} onClick={() => setArea(a)}>
            <b>{a}</b>
            <span>{feitas(a)}/{temas.filter((t) => t.area === a).length} aulas</span>
          </button>
        ))}
      </div>

      <div className="est-colunas larga">
        <section>
          <h2>{area}</h2>
          <Rota s={s} track="enem" area={area} abrir={abrir} />
        </section>
        <div>
          {area !== 'Redação' ? (
            <section>
              <h2>Treinar {area}</h2>
              <p className="est-nota">{acc[area]?.answered ? `Você acertou ${Math.round((acc[area].correct / acc[area].answered) * 100)}% das ${acc[area].answered} questões dos últimos 4 meses.` : 'Questões oficiais, sorteadas entre as provas.'}</p>
              <div className="est-linha">
                {[5, 10, 20].map((n) => <button key={n} className={`est-bt ${n === 10 ? '' : 'liso'}`} onClick={() => abrir({ tipo: 'questoes', n, disciplinas: [DISCIPLINA_DE[area]], anos: listaAnos })}>{n} questões</button>)}
              </div>
              <div className="est-seg claro meio"><button aria-pressed={anos === 'todos'} onClick={() => setAnos('todos')}>2009 a 2023</button><button aria-pressed={anos === 'recentes'} onClick={() => setAnos('recentes')}>Só as recentes</button></div>
            </section>
          ) : (
            <section><h2>Escrever</h2><p className="est-nota">A folha de 30 linhas, com correção nas 5 competências.</p><button className="est-bt" onClick={() => abrir({ tipo: 'pagina', pagina: 'redacao' })}>Abrir a folha <ArrowRight size={17} /></button></section>
          )}
          <section>
            <h2>Todas misturadas</h2>
            <p className="est-nota">Alternar matérias treina reconhecer o tipo de questão, como na prova.</p>
            <button className="est-bt liso" onClick={() => abrir({ tipo: 'questoes', n: 12, disciplinas: DISCIPLINES, anos: listaAnos })}>12 questões misturadas</button>
          </section>
          <section>
            <h2>Simulado</h2>
            {aberto && <button className="est-retomar" onClick={() => abrir({ tipo: 'simulado', continuar: true })}><b>Continuar o simulado</b><small>{Object.values(aberto.resp || {}).filter(Boolean).length} de {aberto.refs.length} respondidas, faltam {hms(aberto.resta)}</small></button>}
            <label className="est-campo-linha">Prova <select className="est-campo" value={prova} onChange={(e) => setProva(e.target.value)}><option value="">Misturar os anos</option>{YEARS.map((y) => <option key={y} value={y}>ENEM {y}, na ordem do caderno</option>)}</select></label>
            <ul className="est-lista">
              {Object.entries(TIPOS).filter(([id]) => id !== 'area' || area !== 'Redação').map(([id, t]) => <li key={id}><button onClick={() => iniciar(id)}><span><b>{id === 'area' ? `Só ${area}` : t.nome}</b><small>{t.sub}</small></span><ArrowRight size={16} /></button></li>)}
            </ul>
          </section>
          {s.simulados?.length > 0 && (
            <section>
              <h2>Simulados feitos</h2>
              <ul className="est-lista fina">{[...s.simulados].reverse().slice(0, 6).map((x) => <li key={x.id}><span>{dm(x.created_at)}</span><span className="barra"><i style={{ width: `${(x.ok / x.n) * 100}%` }} /></span><b>{x.ok}/{x.n}</b></li>)}</ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

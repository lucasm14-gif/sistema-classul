import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, LoaderCircle, Pause, Play } from 'lucide-react';
import { study, useCall, useGuardado, Rich, mmss, dm } from './kit';
import { tocar } from './base';

// Redação: a folha de 30 linhas, um roteiro que acende enquanto você escreve e a correção
// do Hermes nas 5 competências. O rascunho e o relógio ficam no navegador.

const LINHA = 72; // letras por linha da folha oficial, em média
const COMP = ['Norma culta', 'Tema e repertório', 'Argumentação', 'Coesão', 'Proposta de intervenção'];
const semAcento = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const CONECTIVOS = /\b(entretanto|contudo|todavia|porem|no entanto|alem disso|ademais|outrossim|portanto|logo|dessa forma|desse modo|diante disso|visto que|uma vez que|ja que|por conseguinte|nesse sentido|em primeiro lugar|sob essa perspectiva|assim|embora|ainda que)\b/g;
const AGENTES = /\b(governo|ministerio|estado|escolas?|midia|congresso|prefeituras?|ongs?|poder publico|familias?|secretarias?|sociedade civil)\b/;
const VERBOS = /\b(deve|devem|cabe|precisa|precisam|necessario que|urge)\b/;
const MEIO = /\b(por meio de|por meio da|por meio do|mediante|atraves de|atraves da|atraves do|por intermedio)\b/;
const FIM = /\b(a fim de|para que|com o objetivo de|com o intuito de|com a finalidade|de modo a|visando)\b/;

/** O que já dá para ver no texto sem corrigir: serve de lembrete, não de nota. */
export function roteiro(texto) {
  const pars = texto.split(/\n+/).map((x) => x.trim()).filter(Boolean);
  const t = semAcento(texto);
  const fim = semAcento(pars.at(-1) || '');
  const linhas = texto.split('\n').reduce((n, p) => n + Math.max(1, Math.ceil(p.length / LINHA)), 0);
  const con = new Set(t.match(CONECTIVOS) || []);
  const conclui = pars.length >= 3;
  return {
    linhas: texto.trim() ? linhas : 0,
    palavras: texto.trim() ? texto.trim().split(/\s+/).length : 0,
    itens: [
      ['4 parágrafos: introdução, dois argumentos e conclusão', pars.length >= 4],
      ['Pelo menos 4 conectivos diferentes', con.size >= 4],
      ['Quem age (governo, escola, mídia…)', conclui && AGENTES.test(fim) && VERBOS.test(fim)],
      ['Por meio de quê', conclui && MEIO.test(fim)],
      ['Com que objetivo', conclui && FIM.test(fim)],
      ['Entre 22 e 30 linhas', linhas >= 22 && linhas <= 30]
    ]
  };
}

export default function Redacao({ s, onLocked, recarregar }) {
  const temas = s.curriculum.essayThemes || [];
  const [tema, setTema] = useGuardado('idl-essay-tema', temas[0]?.tema || '');
  const [outro, setOutro] = useGuardado('idl-essay-outro', '');
  const [texto, setTexto] = useState(() => {
    try {
      return localStorage.getItem('idl-essay-draft') || '';
    } catch {
      return '';
    }
  });
  const [gasto, setGasto] = useGuardado('idl-essay-ms', 0);
  const [correndo, setCorrendo] = useState(false);
  const [res, setRes] = useState(null);
  const { busy, error, run } = useCall(onLocked);
  const folha = useRef(null);
  const ultima = useRef(0);
  useEffect(() => {
    try {
      localStorage.setItem('idl-essay-draft', texto);
    } catch {
      /* sem rascunho */
    }
  }, [texto]);
  // O relógio anda enquanto você escreve e para sozinho depois de 3 minutos sem digitar.
  useEffect(() => {
    if (!correndo) return undefined;
    let t0 = Date.now();
    const t = setInterval(() => {
      const passou = Date.now() - t0;
      t0 = Date.now();
      if (Date.now() - ultima.current > 180000) return setCorrendo(false);
      return setGasto((g) => g + passou);
    }, 1000);
    return () => clearInterval(t);
  }, [correndo, setGasto]);
  // A folha cresce com o texto, linha por linha.
  useEffect(() => {
    const el = folha.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [texto, res]);
  const r = useMemo(() => roteiro(texto), [texto]);
  const final = tema === '__outro' ? outro.trim() : tema;
  const corrigir = () => run(async () => {
    const x = await study('/essay', { tema: final, texto, ms: gasto });
    setRes(x);
    setCorrendo(false);
    tocar('fim');
    recarregar?.();
  });
  const nova = () => {
    setRes(null);
    setTexto('');
    setGasto(0);
  };
  const notas = [...(s.essays || [])].reverse();

  if (res) return <Correcao res={res} voltar={() => setRes(null)} nova={nova} />;
  return (
    <div className="est-pagina cad-cinza">
      <div className="est-redacao">
        <div>
          <label className="est-tema">
            <span>Tema</span>
            <select className="est-campo" value={tema} onChange={(e) => setTema(e.target.value)}>
              {temas.map((t) => <option key={t.ano} value={t.tema}>{t.ano}: {t.tema}</option>)}
              <option value="__outro">Outro tema</option>
            </select>
          </label>
          {tema === '__outro' ? <input className="est-campo" placeholder="Escreva o tema" value={outro} onChange={(e) => setOutro(e.target.value)} /> : <h1 className="est-tema-titulo">{tema}</h1>}
          <div className="est-folha">
            <ol aria-hidden="true">{Array.from({ length: Math.max(30, r.linhas) }, (_, i) => <li key={i} className={i >= 30 ? 'passou' : ''}>{i + 1}</li>)}</ol>
            <textarea ref={folha} value={texto} spellCheck lang="pt-BR" aria-label="Sua redação" placeholder="Comece pela introdução: contexto, tema e a sua tese." onChange={(e) => {
              ultima.current = Date.now();
              if (!correndo) setCorrendo(true);
              setTexto(e.target.value);
            }} />
          </div>
        </div>
        <aside>
          <div className="est-relogio">
            <b>{mmss(gasto)}</b>
            <button className="est-icone" onClick={() => ((ultima.current = Date.now()), setCorrendo((v) => !v))} aria-label={correndo ? 'Pausar' : 'Continuar'}>{correndo ? <Pause size={18} /> : <Play size={18} />}</button>
            <span>na prova, reserve uma hora</span>
          </div>
          <p className="est-linhas"><b className={r.linhas > 30 ? 'ruim' : ''}>{r.linhas}</b> de 30 linhas, {r.palavras} palavras</p>
          <ul className="est-roteiro">{r.itens.map(([x, ok]) => <li key={x} className={ok ? 'ok' : ''}><i>{ok && <Check size={13} />}</i>{x}</li>)}</ul>
          <button className="est-bt" disabled={busy || r.palavras < 60 || !final} onClick={corrigir}>{busy && <LoaderCircle size={16} className="est-gira" />} {busy ? 'Corrigindo, até 1 minuto…' : 'Corrigir'}</button>
          {r.palavras < 60 && <p className="est-nota">A correção abre com 60 palavras.</p>}
          {error && <p className="est-aviso" role="alert">{error}</p>}
          {notas.length > 0 && (
            <section>
              <h2>Suas notas</h2>
              {notas.length > 1 && <Evolucao notas={notas} />}
              <ul className="est-lista fina">{[...notas].reverse().slice(0, 8).map((e) => <li key={e.id}><button onClick={() => run(async () => setRes(await study(`/essay/${e.id}`)))}><span><small>{dm(e.created_at)}</small>{e.tema}</span><b>{e.nota}</b></button></li>)}</ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

function Evolucao({ notas }) {
  const W = 260;
  const H = 76;
  const x = (i) => 8 + (i / (notas.length - 1)) * (W - 16);
  const y = (n) => H - 8 - (n / 1000) * (H - 16);
  return (
    <svg className="est-evolucao" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Notas: ${notas.map((n) => n.nota).join(', ')}`}>
      <line x1="0" x2={W} y1={y(1000)} y2={y(1000)} /><line x1="0" x2={W} y1={y(500)} y2={y(500)} />
      <polyline points={notas.map((n, i) => `${x(i)},${y(n.nota)}`).join(' ')} />
      {notas.map((n, i) => <circle key={n.id} cx={x(i)} cy={y(n.nota)} r="4"><title>{`${dm(n.created_at)}: ${n.nota}`}</title></circle>)}
    </svg>
  );
}

function Correcao({ res, voltar, nova }) {
  const f = res.feedback;
  return (
    <div className="est-pagina cad-cinza">
      <div className="est-correcao-topo">
        <div><p className="est-pede">{res.tema}</p><h1 className="est-nota-grande">{f.total}<small> de 1000</small></h1></div>
        <div className="est-linha"><button className="est-bt liso" onClick={voltar}>Voltar para a folha</button><button className="est-bt" onClick={nova}>Nova redação</button></div>
      </div>
      <ol className="est-comps">
        {f.competencias.map((c) => (
          <li key={c.n}>
            <header><b>{COMP[c.n - 1]}</b><span>{c.nota}</span></header>
            <span className="est-degraus" aria-hidden="true">{[40, 80, 120, 160, 200].map((v) => <i key={v} className={c.nota >= v ? 'on' : ''} />)}</span>
            <Rich text={c.comentario} />
          </li>
        ))}
      </ol>
      <div className="est-colunas">
        {f.melhorar?.length > 0 && <section><h2>Para a próxima</h2><ul className="est-marcas">{f.melhorar.map((m, i) => <li key={i}>{m}</li>)}</ul></section>}
        {f.reescrita && <section><h2>A sua introdução, no nível 1000</h2><div className="est-texto"><Rich text={f.reescrita} /></div></section>}
      </div>
      <section><h2>O que você escreveu</h2><div className="est-texto"><Rich text={res.texto} /></div></section>
    </div>
  );
}

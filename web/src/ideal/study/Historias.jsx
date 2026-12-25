import React, { useEffect, useRef, useState } from 'react';
import { LoaderCircle, Mic, Send } from 'lucide-react';
import { study, speak, useCall, useGuardado, useKeys, Say, hasChineseVoice } from './kit';
import { AvisoFalhas, Palco, Retorno, tocar, useSalvar } from './base';
import { Frase } from './Exercicios';
import { ditos, reconhecer, semelhanca, temReconhecimento } from './voz';

// Ler, ouvir, falar: histórias curtas que dá para entender quase inteiras, e conversa
// com o Hermes num papel (garçom, taxista, colega), corrigindo com jeito.

/* ------------------------------------------------ histórias */

export function Historia({ h, onSair, onFim, onLocked }) {
  const [n, setN] = useState(1); // falas à mostra
  const [fase, setFase] = useState('ler');
  const [q, setQ] = useState(0);
  const [esc, setEsc] = useState(null);
  const [certas, setCertas] = useState(0);
  const [ver, setVer] = useGuardado('idl-leitura', { pinyin: true, pt: false });
  const [voz, setVoz] = useState({}); // linha → { ouvindo } | { marcas, nota } | { erro }
  const { salvar, falhas, tentar } = useSalvar(onLocked);
  const ini = useRef(Date.now());
  const ult = useRef(null);
  const linhas = h.linhas.slice(0, n);
  const total = h.linhas.length + h.perguntas.length;
  const perg = h.perguntas[q];

  useEffect(() => {
    if (fase !== 'ler') return;
    ult.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    const t = setTimeout(() => speak(h.linhas[n - 1].zh), 350);
    return () => clearTimeout(t);
  }, [n, fase]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (fase !== 'perguntas') return undefined;
    const t = setTimeout(() => document.querySelector('.est-historia > .est-ex')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
    return () => clearTimeout(t);
  }, [fase, q]);

  const seguir = () => (n < h.linhas.length ? setN(n + 1) : setFase('perguntas'));
  const responder = (k) => {
    if (esc != null) return;
    setEsc(k);
    const ok = k === perg.correta;
    tocar(ok ? 'certo' : 'errado');
    if (ok) setCertas((c) => c + 1);
  };
  const proxima = async () => {
    setEsc(null);
    if (q + 1 < h.perguntas.length) return setQ(q + 1);
    const ms = Date.now() - ini.current;
    tocar('fim');
    await salvar(() => study('/activity', { kind: 'historia', ref: h.id, ms, ok: certas === h.perguntas.length }));
    return onFim?.({ tipo: 'historia', titulo: h.titulo, certas, total: h.perguntas.length, ms });
  };
  const falar = async (i) => {
    setVoz((v) => ({ ...v, [i]: { ouvindo: true } }));
    window.speechSynthesis?.cancel();
    try {
      const dito = await reconhecer(h.linhas[i].zh);
      const nota = semelhanca(h.linhas[i].zh, dito);
      if (nota >= 0.8) tocar('certo');
      setVoz((v) => ({ ...v, [i]: { marcas: ditos(h.linhas[i].zh, dito), nota } }));
    } catch (e) {
      setVoz((v) => ({ ...v, [i]: { erro: e.message } }));
    }
  };
  useKeys({ Enter: () => fase === 'ler' && seguir(), Space: () => fase === 'ler' && seguir(), p: () => setVer((v) => ({ ...v, pinyin: !v.pinyin })), t: () => setVer((v) => ({ ...v, pt: !v.pt })), ...(fase === 'perguntas' ? { 1: () => responder(0), 2: () => responder(1), 3: () => responder(2) } : {}) }, [n, fase, q, esc]);

  return (
    <Palco
      cor="cinabrio"
      progresso={(fase === 'ler' ? n - 1 : h.linhas.length + q) / total}
      onSair={onSair}
      estado={esc != null ? (esc === perg.correta ? 'certo' : 'errado') : ''}
      direita={fase === 'ler' && (
        <div className="est-chaves">
          <button aria-pressed={ver.pinyin} onClick={() => setVer((v) => ({ ...v, pinyin: !v.pinyin }))}>pinyin</button>
          <button aria-pressed={ver.pt} onClick={() => setVer((v) => ({ ...v, pt: !v.pt }))}>tradução</button>
        </div>
      )}
      pe={fase === 'ler' ? (
        <div className="est-acoes larga"><span className="est-mini">Toque numa palavra para ver o que é</span><span /><button className="est-bt" onClick={seguir}>{n < h.linhas.length ? 'Próxima fala' : 'Ver se entendi'} <kbd>espaço</kbd></button></div>
      ) : esc != null && (
        <Retorno ok={esc === perg.correta} titulo={esc === perg.correta ? 'Certo' : `Era: ${perg.opcoes[perg.correta]}`} onSeguir={proxima} />
      )}
    >
      <AvisoFalhas falhas={falhas} tentar={tentar} />
      <div className="est-historia">
        <h1>{h.titulo}</h1>
        {linhas.map((l, i) => (
          <div key={i} ref={i === n - 1 ? ult : null} className={`est-fala ${i === n - 1 && fase === 'ler' ? 'nova' : ''}`}>
            {l.quem && <span className="est-kai quem">{l.quem}</span>}
            <Frase f={l} pinyin={ver.pinyin} traducao={ver.pt} marcas={voz[i]?.marcas} />
            {temReconhecimento() && fase === 'ler' && (
              <div className="est-linha">
                <button className={`est-link ${voz[i]?.ouvindo ? 'on' : ''}`} disabled={voz[i]?.ouvindo} onClick={() => falar(i)}><Mic size={14} /> {voz[i]?.ouvindo ? 'Ouvindo…' : 'ler em voz alta'}</button>
                {voz[i]?.nota != null && <span className="est-mini">{Math.round(voz[i].nota * 100)}% entendido</span>}
                {voz[i]?.erro && <span className="est-mini ruim">{voz[i].erro}</span>}
              </div>
            )}
          </div>
        ))}
        {!hasChineseVoice() && fase === 'ler' && n === 1 && <p className="est-nota">Este navegador não tem voz em chinês; a leitura funciona igual.</p>}
        {fase === 'perguntas' && (
          <div className="est-ex" key={q}>
            <p className="est-pede">Pergunta {q + 1} de {h.perguntas.length}</p>
            <h2>{perg.pergunta}</h2>
            <div className="est-opcoes">
              {perg.opcoes.map((o, k) => (
                <button key={k} disabled={esc != null} className={esc == null ? '' : k === perg.correta ? 'certa' : k === esc ? 'errada' : 'fora'} onClick={() => responder(k)}><kbd>{k + 1}</kbd><span>{o}</span></button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Palco>
  );
}

/* ------------------------------------------------ conversa com o Hermes */

export function Conversa({ cena, onSair, onFim, onLocked }) {
  const [falas, setFalas] = useState([]); // { quem, zh, pinyin, pt, correcao }
  const [sug, setSug] = useState([]);
  const [txt, setTxt] = useState('');
  const [ouvindo, setOuvindo] = useState(false);
  const [avisoVoz, setAvisoVoz] = useState('');
  const [ver, setVer] = useGuardado('idl-leitura', { pinyin: true, pt: false });
  const { busy, error, run } = useCall(onLocked);
  const { salvar } = useSalvar(onLocked);
  const ini = useRef(Date.now());
  const fim = useRef(null);
  const campo = useRef(null);
  const minhas = falas.filter((f) => f.quem === 'eu').length;
  useEffect(() => {
    fim.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); // com chaves: no Chrome novo isto devolve uma promessa
  }, [falas, busy]);

  const mandar = (fala) => run(async () => {
    const antes = falas;
    if (fala) setFalas([...antes, { quem: 'eu', zh: fala }]);
    setTxt('');
    setSug([]);
    try {
      const r = await study('/talk', { papel: cena.papel, objetivo: cena.objetivo, historico: antes.map(({ quem, zh }) => ({ quem, zh })), fala });
      setFalas([...antes, ...(fala ? [{ quem: 'eu', zh: fala, correcao: r.correcao }] : []), { quem: 'ele', zh: r.zh, pinyin: r.pinyin, pt: r.pt }]);
      setSug(r.sugestoes || []);
      speak(r.zh);
    } catch (e) {
      setFalas(antes);
      if (fala) setTxt(fala); // não perde o que escreveu
      throw e;
    } finally {
      setTimeout(() => campo.current?.focus({ preventScroll: true }), 50);
    }
  });
  const comecou = useRef(false);
  useEffect(() => {
    if (comecou.current) return;
    comecou.current = true;
    mandar('');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const ouvir = async () => {
    setOuvindo(true);
    setAvisoVoz('');
    try {
      setTxt(await reconhecer(''));
    } catch (e) {
      setAvisoVoz(e.message);
    } finally {
      setOuvindo(false);
    }
  };
  const terminar = async () => {
    const ms = Date.now() - ini.current;
    if (minhas < 1) return onSair?.();
    await salvar(() => study('/activity', { kind: 'conversa', ref: cena.id, ms }));
    const certas = falas.filter((f) => f.correcao?.certo).length;
    return onFim?.({ tipo: 'conversa', titulo: cena.titulo, certas, total: minhas, ms });
  };
  return (
    <Palco cor="cinabrio" progresso={Math.min(1, minhas / 6)} onSair={terminar} direita={
      <div className="est-chaves">
        <button aria-pressed={ver.pinyin} onClick={() => setVer((v) => ({ ...v, pinyin: !v.pinyin }))}>pinyin</button>
        <button aria-pressed={ver.pt} onClick={() => setVer((v) => ({ ...v, pt: !v.pt }))}>tradução</button>
      </div>
    } pe={
      <form className="est-conversa-pe" onSubmit={(e) => (e.preventDefault(), txt.trim() && !busy && mandar(txt.trim()))}>
        {sug.length > 0 && (
          <div className="est-sugestoes">
            {sug.map((s, i) => <button key={i} type="button" onClick={() => (setTxt(s.zh), speak(s.zh), campo.current?.focus())}><span className="est-kai">{s.zh}</span><small>{ver.pinyin ? s.pinyin : s.pt}</small></button>)}
          </div>
        )}
        <div className="est-linha">
          {temReconhecimento() && <button type="button" className={`est-icone ${ouvindo ? 'on' : ''}`} onClick={ouvir} disabled={ouvindo || busy} aria-label="Falar em chinês" title="Falar em chinês"><Mic size={20} /></button>}
          <input ref={campo} className="est-campo" value={txt} onChange={(e) => setTxt(e.target.value)} placeholder={ouvindo ? 'Fale em chinês…' : 'Em chinês, pinyin ou português'} aria-label="Sua fala" />
          <button className="est-bt" disabled={busy || !txt.trim()} aria-label="Enviar"><Send size={18} /></button>
          {minhas >= 3 && <button type="button" className="est-bt liso" onClick={terminar}>Encerrar</button>}
        </div>
        {avisoVoz && <p className="est-mini ruim">{avisoVoz}</p>}
      </form>
    }>
      <div className="est-conversa">
        <header>
          <h1>{cena.titulo}</h1>
          <p>Seu objetivo: {cena.objetivo}.</p>
        </header>
        {falas.map((f, i) => (
          <div key={i} className={`est-turno ${f.quem}`}>
            <p className="est-kai zh">{f.zh} {f.quem === 'ele' && <Say text={f.zh} size={16} />}</p>
            {ver.pinyin && f.pinyin && <p className="est-pinyin">{f.pinyin}</p>}
            {ver.pt && f.pt && <p className="pt">{f.pt}</p>}
            {f.correcao && (
              <div className={`est-correcao ${f.correcao.certo ? 'ok' : ''}`}>
                <b>{f.correcao.certo ? 'Natural' : 'Mais natural'}</b>
                {(!f.correcao.certo || f.correcao.zh !== f.zh) && <p><span className="est-kai">{f.correcao.zh}</span> <span className="est-pinyin">{f.correcao.pinyin}</span> <Say text={f.correcao.zh} size={15} /></p>}
                {f.correcao.nota && <p className="est-nota">{f.correcao.nota}</p>}
              </div>
            )}
          </div>
        ))}
        {busy && <p className="est-turno ele espera"><LoaderCircle size={16} className="est-gira" /> escrevendo…</p>}
        {error && <p className="est-aviso" role="alert">{error} {!falas.length && <button className="est-link" onClick={() => mandar('')}>Tentar de novo</button>}</p>}
        <span ref={fim} />
      </div>
    </Palco>
  );
}

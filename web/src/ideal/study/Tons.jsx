import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Mic, Play, Square } from 'lucide-react';
import { study, speak, silabas, TONE_NAMES, useKeys, hasChineseVoice, Say } from './kit';
import { AvisoFalhas, CurvaTom, Palco, Retorno, tocar, useSalvar } from './base';
import { palavras } from './dados/hsk1';
import { aprenderVoz, contorno, gravar, julgarTom, lerVoz, temMicrofone, trechoDeVoz } from './voz';

// Laboratório de tons. Ouvir: qual desenho corresponde ao som. Pares: as 15 combinações
// que confundem. Falar: a sua voz vira uma curva por cima do modelo, na hora.

const sorte = (a) => a[Math.floor(Math.random() * a.length)];
const mexer = (a) => [...a].map((v) => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
const tonsDe = (w) => silabas(w.pinyin).map((s) => s.tone);

// Fora: 不 e 一 (mudam de tom) e dois terceiros seguidos (o primeiro vira segundo).
const LIMPAS = palavras
  .map((w) => ({ ...w, tons: tonsDe(w) }))
  .filter((w) => !/[不一]/.test(w.hanzi) && !w.tons.some((t, i) => t === 3 && w.tons[i + 1] === 3));
const UMA = LIMPAS.filter((w) => w.tons.length === 1 && w.tons[0] < 5);
const DUAS = LIMPAS.filter((w) => w.tons.length === 2);

/** Mais dos tons em que a pessoa erra, com um pouco de todos. */
function sortear(lista, n, tonsStats) {
  const peso = (w) => Math.max(...w.tons.map((t) => {
    const s = tonsStats?.[t];
    return 1 + (s?.n >= 4 ? (1 - s.ok / s.n) * 3 : 0.5);
  }));
  const out = [];
  const resto = [...lista];
  while (out.length < n && resto.length) {
    let r = Math.random() * resto.reduce((s, w) => s + peso(w), 0);
    const i = Math.max(0, resto.findIndex((w) => (r -= peso(w)) <= 0));
    out.push(resto.splice(i, 1)[0]);
  }
  return out;
}

function opcoesDe(w) {
  if (w.tons.length === 1) return [1, 2, 3, 4].map((t) => [t]);
  const vistas = new Set([w.tons.join()]);
  const out = [w.tons];
  // erradas próximas: muda um tom por vez
  const viz = mexer([1, 2, 3, 4].flatMap((t) => [[t, w.tons[1]], [w.tons[0], t]]).concat([[w.tons[1] === 5 ? 1 : w.tons[1], w.tons[0]]]));
  for (const v of viz) {
    if (vistas.has(v.join()) || (v[0] === 3 && v[1] === 3)) continue;
    vistas.add(v.join());
    out.push(v);
    if (out.length === 4) break;
  }
  return mexer(out);
}

export default function Tons({ modo = 'misto', stats, onLocked, onSair, onFim }) {
  const voz = hasChineseVoice();
  const mic = temMicrofone();
  const rodada = useMemo(() => {
    const pares = (n) => sortear(DUAS, n, stats).map((w) => ({ tipo: 'ouvir', w, op: opcoesDe(w) }));
    const uma = (n) => sortear(UMA, n, stats).map((w) => ({ tipo: 'ouvir', w, op: opcoesDe(w) }));
    const falar = (n) => {
      const por = mexer([1, 2, 3, 4]);
      return Array.from({ length: n }, (_, i) => ({ tipo: 'falar', w: sorte(UMA.filter((w) => w.tons[0] === por[i % 4])) }));
    };
    if (modo === 'falar') return falar(8);
    if (modo === 'pares') return pares(12);
    if (modo === 'ouvir') return [...uma(6), ...pares(6)];
    return voz ? [...uma(4), ...pares(4), ...(mic ? falar(2) : pares(2))] : falar(4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo]);
  const [i, setI] = useState(0);
  const [r, setR] = useState(null); // { ok, titulo, tom }
  const placar = useRef({ ini: Date.now(), ok: 0, n: 0, tons: {} });
  const { salvar, falhas, tentar } = useSalvar(onLocked);
  const ex = rodada[i];

  const marcar = (tons, certos) => tons.forEach((t, k) => {
    const x = (placar.current.tons[t] ||= { n: 0, ok: 0 });
    x.n++;
    if (certos[k]) x.ok++;
  });
  const responder = (res) => {
    if (r) return;
    placar.current.n++;
    if (res.ok) placar.current.ok++;
    tocar(res.ok ? 'certo' : 'errado');
    setR(res);
  };
  const seguir = async () => {
    setR(null);
    if (i + 1 < rodada.length) return setI(i + 1);
    const p = placar.current;
    tocar('fim');
    const ms = Date.now() - p.ini;
    if (p.n) await salvar(() => study('/tones', { total: p.n, correct: p.ok, ms, tons: p.tons }));
    onFim?.({ tipo: 'tons', certas: p.ok, total: p.n, ms, tons: p.tons });
  };
  if (!ex) {
    return (
      <Palco cor="cinabrio" progresso={0} onSair={onSair}>
        <div className="est-prep"><p>Este navegador não tem voz em chinês nem microfone, e o treino de tons precisa de um dos dois.</p><p className="est-nota">No Mac, a voz se instala em Ajustes, Acessibilidade, Conteúdo Falado. No Chrome e no Safari o microfone também funciona.</p></div>
      </Palco>
    );
  }
  return (
    <Palco cor="cinabrio" progresso={i / rodada.length} onSair={onSair} confirmarSaida={i > 0} estado={r ? (r.ok ? 'certo' : 'errado') : ''} direita={<span className="est-conta">{i + 1}/{rodada.length}</span>} pe={r && (
      <Retorno ok={r.ok} titulo={r.titulo} onSeguir={seguir} rotulo={i + 1 < rodada.length ? 'Continuar' : 'Terminar'}>
        <p><span className="est-kai">{ex.w.hanzi}</span> <span className="est-pinyin">{ex.w.pinyin}</span> · {ex.w.pt} <Say text={ex.w.hanzi} size={16} /></p>
      </Retorno>
    )}>
      <AvisoFalhas falhas={falhas} tentar={tentar} />
      <div key={i} className="est-ex">
        {ex.tipo === 'ouvir' ? <OuvirTom ex={ex} travado={Boolean(r)} responder={responder} marcar={marcar} /> : <FalarTom ex={ex} travado={Boolean(r)} responder={responder} marcar={marcar} />}
      </div>
    </Palco>
  );
}

function OuvirTom({ ex, travado, responder, marcar }) {
  const { w, op } = ex;
  const [esc, setEsc] = useState(null);
  useEffect(() => {
    const t = setTimeout(() => speak(w.hanzi, 0.7), 350);
    return () => clearTimeout(t);
  }, [w]);
  const escolher = (k) => {
    if (travado) return;
    setEsc(k);
    const ok = op[k].join() === w.tons.join();
    marcar(w.tons, w.tons.map((t, j) => op[k][j] === t));
    responder({ ok, titulo: ok ? 'Certo' : w.tons.length === 1 ? `Era o ${w.tons[0]}º: ${TONE_NAMES[w.tons[0]]}` : `Era ${w.tons.map((t) => (t === 5 ? 'neutro' : `${t}º`)).join(' + ')}` });
  };
  useKeys({ r: () => speak(w.hanzi, 0.7), 1: () => escolher(0), 2: () => escolher(1), 3: () => escolher(2), 4: () => escolher(3) }, [ex, travado]);
  return (
    <>
      <p className="est-pede">Que desenho faz este som?</p>
      <div className="est-ouvir">
        <button className="est-play g" onClick={() => speak(w.hanzi, 0.7)} aria-label="Ouvir de novo"><Play size={40} /></button>
        <button className="est-link" onClick={() => speak(w.hanzi, true)}>mais devagar</button>
      </div>
      <div className="est-tons-op">
        {op.map((t, k) => (
          <button key={k} disabled={travado} className={!travado ? '' : t.join() === w.tons.join() ? 'certa' : k === esc ? 'errada' : 'fora'} onClick={() => escolher(k)}>
            <CurvaTom tons={t} w={t.length > 1 ? 210 : 140} h={92} />
            <span>{t.map((x) => (x === 5 ? 'neutro' : `${x}º`)).join(' + ')}</span>
          </button>
        ))}
      </div>
    </>
  );
}

function FalarTom({ ex, travado, responder, marcar }) {
  const { w } = ex;
  const alvo = w.tons[0];
  const [fase, setFase] = useState('pronto'); // pronto | gravando | lendo
  const [nivel, setNivel] = useState(0);
  const [fala, setFala] = useState(null); // { curva, tom, url }
  const [erro, setErro] = useState('');
  const [tentativas, setTentativas] = useState(0);
  const g = useRef(null);
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    const t = setTimeout(() => speak(w.hanzi, 0.7), 350);
    return () => {
      vivo.current = false;
      clearTimeout(t);
      g.current?.parar();
    };
  }, [w]);

  const comecar = async () => {
    if (fase === 'gravando') return g.current?.parar();
    if (fase !== 'pronto' || travado) return undefined;
    setErro('');
    window.speechSynthesis?.cancel();
    try {
      g.current = await gravar(2200, (n) => vivo.current && setNivel(n));
      if (!vivo.current) return g.current.parar();
      setFase('gravando');
      const { samples, sr, url } = await g.current.fim;
      if (!vivo.current) return undefined;
      setFase('lendo');
      const trecho = trechoDeVoz(contorno(samples, sr));
      setFase('pronto');
      if (!trecho) return setErro('Não peguei a sua voz. Chegue mais perto do microfone e segure a sílaba um pouco mais.');
      const res = julgarTom(trecho, aprenderVoz(trecho) || (lerVoz()?.n >= 4 ? lerVoz() : null));
      setFala({ ...res, url });
      setTentativas((n) => n + 1);
    } catch (e) {
      if (!vivo.current) return undefined;
      setFase('pronto');
      setErro(e?.name === 'NotAllowedError' ? 'O navegador não liberou o microfone. Libere no cadeado, ao lado do endereço.' : e?.message || 'Não consegui gravar.');
    }
    return undefined;
  };
  const ok = fala?.tom === alvo;
  // Acertou: fecha a tela. Errou: pode tentar até três vezes antes de seguir.
  useEffect(() => {
    if (!fala || travado || !(ok || tentativas >= 3)) return;
    marcar([alvo], [ok && tentativas === 1]);
    responder({ ok, titulo: ok ? 'É esse o desenho' : `Saiu mais para o ${fala.tom}º. Compare as duas curvas` });
  }, [fala]); // eslint-disable-line react-hooks/exhaustive-deps
  useKeys({ Space: comecar, r: () => speak(w.hanzi, 0.7) }, [fase, travado, ex]);
  return (
    <>
      <p className="est-pede">Ouça e fale igual: {TONE_NAMES[alvo]}</p>
      <div className="est-falar">
        <div>
          <div className="est-alvo est-kai">{w.hanzi}</div>
          <div className="est-linha"><span className="est-pinyin g">{w.pinyin}</span><Say text={w.hanzi} slow={0.7} /></div>
        </div>
        <CurvaTom tons={[alvo]} fala={fala?.curva} w={320} h={190} className="g" />
      </div>
      <p className="est-legenda"><i className="modelo" /> modelo {fala && <><i className="fala" /> sua voz</>}</p>
      <button className={`est-mic ${fase}`} style={{ '--nivel': nivel }} onClick={comecar} disabled={travado || fase === 'lendo'}>
        {fase === 'gravando' ? <Square size={24} /> : <Mic size={28} />}
        <span>{fase === 'gravando' ? 'Fale agora' : fase === 'lendo' ? 'Medindo…' : fala ? 'Gravar de novo' : 'Gravar'}</span>
        <kbd>espaço</kbd>
      </button>
      {erro && <p className="est-aviso" role="alert">{erro}</p>}
      {fala && !ok && !travado && <p className="est-sub">Saiu parecido com o {fala.tom}º tom ({TONE_NAMES[fala.tom]}). Tente de novo.</p>}
      {fala && <audio className="est-audio" src={fala.url} controls />}
      {!travado && <button className="est-link" onClick={() => responder({ ok: false, titulo: 'Tudo bem. Ouça mais uma vez' })}>Pular esta</button>}
      <p className="est-nota">O som é analisado aqui no navegador e não é enviado a ninguém.</p>
    </>
  );
}

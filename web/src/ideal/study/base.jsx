import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import HanziWriter from 'hanzi-writer';
import { Check, RotateCcw, X } from 'lucide-react';
import { useKeys } from './kit';
import { forma } from './voz';

// Peças do app de estudos: palco (uma coisa por vez, tela cheia), caractere que se
// escreve sozinho, curva de tom, bolhas do cartão-resposta, anel de meta e avisos.

/* ------------------------------------------------ cadernos: cada matéria tem a sua cor */

// Como na prova: caderno azul, verde, amarelo, rosa e cinza. O chinês é o vermelho do carimbo.
export const CADERNO = { Matemática: 'azul', Natureza: 'verde', Humanas: 'amarelo', Linguagens: 'rosa', Redação: 'cinza', chines: 'cinabrio' };
export const corDe = (t) => CADERNO[typeof t === 'string' ? t : t?.track === 'chines' ? 'chines' : t?.area] || 'cinza';

/* ------------------------------------------------ som: duas notas para o certo, uma para o errado */

let audio = null;
export const somLigado = () => {
  try {
    return localStorage.getItem('idl-som') !== '0';
  } catch {
    return true;
  }
};
export function tocar(tipo) {
  if (!somLigado() || typeof window === 'undefined') return;
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    const notas = { certo: [[587, 0], [880, 0.08]], errado: [[196, 0]], fim: [[523, 0], [659, 0.1], [784, 0.2], [1047, 0.32]] }[tipo] || [];
    for (const [hz, em] of notas) {
      const o = audio.createOscillator();
      const g = audio.createGain();
      const t = audio.currentTime + em;
      o.type = tipo === 'errado' ? 'triangle' : 'sine';
      o.frequency.value = hz;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.09, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      o.connect(g).connect(audio.destination);
      o.start(t);
      o.stop(t + 0.34);
    }
  } catch {
    /* sem áudio */
  }
}

/* ------------------------------------------------ palco */

/** Etapas da sessão do dia: { nomes, i }. Fora dela, null. */
export const Etapas = createContext(null);

/** Tela cheia para uma atividade: sair, progresso, conteúdo e a barra de ação embaixo. */
export function Palco({ cor = 'cinza', progresso, direita, onSair, pe, estado = '', children, largo = false, confirmarSaida }) {
  const [saindo, setSaindo] = useState(false);
  const etapas = useContext(Etapas);
  const p = Math.min(1, Math.max(0.01, progresso || 0));
  const sair = () => (confirmarSaida ? setSaindo(true) : onSair?.());
  useKeys({ Escape: () => (saindo ? setSaindo(false) : sair()) }, [saindo, confirmarSaida, onSair]);
  return (
    <div className={`est-palco cad-${cor}`}>
      <header className="est-palco-topo">
        <button className="est-icone" onClick={sair} aria-label="Sair" title="Sair (Esc)">
          <X size={22} />
        </button>
        <div className="est-trilho" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)} aria-label={etapas ? `${etapas.nomes[etapas.i]}, etapa ${etapas.i + 1} de ${etapas.nomes.length}` : 'Progresso'}>
          {(etapas ? etapas.nomes : ['']).map((n, k) => (
            <span key={k} title={n}><i style={{ transform: `scaleX(${!etapas || k === etapas.i ? p : k < etapas.i ? 1 : 0})` }} /></span>
          ))}
        </div>
        <div className="est-palco-dir">{direita}</div>
      </header>
      <div className={`est-palco-corpo ${largo ? 'largo' : ''}`}>
        {children}
      </div>
      {pe && <footer className={`est-palco-pe ${estado} ${largo ? 'largo' : ''}`}><div>{pe}</div></footer>}
      {saindo && (
        <Dialogo titulo="Parar por aqui?" onFechar={() => setSaindo(false)} acoes={
          <>
            <button className="est-bt liso" onClick={() => setSaindo(false)}>Continuar estudando</button>
            <button className="est-bt" onClick={onSair} autoFocus>Parar</button>
          </>
        }>
          {typeof confirmarSaida === 'string' ? confirmarSaida : 'O que você já respondeu está salvo.'}
        </Dialogo>
      )}
    </div>
  );
}

/** Barra de baixo depois de responder: certo/errado, explicação e continuar. */
export function Retorno({ ok, titulo, children, onSeguir, extra, figura, rotulo = 'Continuar' }) {
  useKeys({ Enter: () => onSeguir?.(), Space: () => onSeguir?.() }, [onSeguir]);
  return (
    <>
      <div className="est-retorno" role="status">
        <span className={`est-selo ${ok === true ? 'certo' : ok === false ? 'errado' : 'quase'}`}>{ok === false ? <X size={20} /> : <Check size={20} />}</span>
        {figura}
        <div>
          <b>{titulo}</b>
          {children}
        </div>
      </div>
      <div className="est-acoes">
        {extra}
        <button className="est-bt" onClick={onSeguir}>
          {rotulo} <kbd>enter</kbd>
        </button>
      </div>
    </>
  );
}

/** Se uma tela quebrar, a pessoa volta para a página em vez de ver tudo branco. */
export class Rede extends React.Component {
  state = { quebrou: false };
  static getDerivedStateFromError() {
    return { quebrou: true };
  }
  componentDidCatch(e) {
    console.error('Estudos:', e);
  }
  render() {
    if (!this.state.quebrou) return this.props.children;
    return (
      <div className="est-palco">
        <header className="est-palco-topo" />
        <div className="est-palco-corpo">
          <div className="est-prep">
            <p>Esta tela travou. O que você já respondeu está salvo.</p>
            <button className="est-bt" onClick={() => (this.setState({ quebrou: false }), this.props.onVoltar?.())}>Voltar</button>
          </div>
        </div>
      </div>
    );
  }
}

export function Dialogo({ titulo, children, acoes, onFechar }) {
  const el = useRef(null);
  useEffect(() => {
    const antes = document.activeElement;
    el.current?.querySelector('[autofocus], button')?.focus();
    const f = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onFechar?.();
      }
    };
    document.addEventListener('keydown', f, true);
    return () => {
      document.removeEventListener('keydown', f, true);
      antes?.focus?.();
    };
  }, [onFechar]);
  return (
    <div className="est-dialogo-fundo" onMouseDown={(e) => e.target === e.currentTarget && onFechar?.()}>
      <div ref={el} className="est-dialogo" role="alertdialog" aria-modal="true" aria-label={titulo}>
        <h3>{titulo}</h3>
        <div className="est-dialogo-txt">{children}</div>
        <div className="est-acoes">{acoes}</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------ caractere */

// A biblioteca de traços só entende #hex e rgba(): o canvas converte qualquer cor do CSS.
const pincel = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
const cor = (el, v, d) => {
  const css = getComputedStyle(el).getPropertyValue(v).trim() || d;
  if (!pincel) return d;
  pincel.clearRect(0, 0, 1, 1);
  pincel.fillStyle = d;
  pincel.fillStyle = css;
  pincel.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = pincel.getImageData(0, 0, 1, 1).data;
  return `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`;
};

/** Lado da grade: o maior que cabe na tela para `n` caracteres juntos. */
export const ladoGrade = (n, max = n > 2 ? 170 : n > 1 ? 224 : 264) => Math.floor(Math.min(max, (Math.min(window.innerWidth, 700) - 44 - 12 * (n - 1)) / n, window.innerHeight * 0.34));

/** Um caractere sobre a grade de caligrafia. `modo`: desenhar (anima), ver ou escrever. */
export function Hanzi({ char, size = 180, modo = 'desenhar', repetir = false, onFeito, dica }) {
  const el = useRef(null);
  const w = useRef(null);
  const [semDados, setSemDados] = useState(false);
  const [erros, setErros] = useState(0);
  const [feito, setFeito] = useState(false);
  useEffect(() => {
    const caixa = el.current;
    if (!caixa || !char) return undefined;
    caixa.innerHTML = '';
    setSemDados(false);
    setErros(0);
    setFeito(false);
    let vivo = true;
    const tinta = cor(caixa, '--hz-tinta', '#fff');
    const wr = HanziWriter.create(caixa, char, {
      width: size,
      height: size,
      padding: size * 0.07,
      showOutline: modo !== 'escrever',
      showCharacter: false,
      strokeColor: tinta,
      radicalColor: tinta,
      outlineColor: cor(caixa, '--hz-sombra', 'rgba(255,255,255,.18)'),
      drawingColor: tinta,
      drawingWidth: Math.max(14, size / 9),
      highlightColor: cor(caixa, '--hz-dica', '#f4c430'),
      strokeAnimationSpeed: 1.3,
      delayBetweenStrokes: 140,
      onLoadCharDataError: () => vivo && setSemDados(true)
    });
    w.current = wr;
    const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (modo === 'escrever') {
      wr.quiz({
        leniency: 1.15,
        showHintAfterMisses: 2,
        onMistake: () => vivo && setErros((m) => m + 1),
        onComplete: (s) => {
          if (!vivo) return;
          setFeito(true);
          onFeito?.(s.totalMistakes);
        }
      });
    } else if (modo === 'ver' || calmo) wr.showCharacter();
    else (async () => {
      do {
        await new Promise((r) => setTimeout(r, repetir ? 500 : 250));
        if (!vivo) return;
        await wr.animateCharacter();
        if (repetir) await new Promise((r) => setTimeout(r, 3200));
      } while (repetir && vivo);
    })();
    return () => {
      vivo = false;
      try {
        wr.cancelQuiz?.();
        wr.pauseAnimation?.();
      } catch {
        /* já saiu */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [char, modo, size, repetir]);
  return (
    <div className="est-hz" style={{ '--lado': `${size}px` }}>
      <div className={`est-grade ${feito ? 'feito' : ''}`}>
        <div ref={el} className={semDados ? 'some' : ''} />
        {semDados && <span className="est-kai" style={{ fontSize: size * 0.74 }}>{char}</span>}
      </div>
      {modo === 'escrever' && (
        <div className="est-hz-pe">
          <button type="button" className="est-link" onClick={() => w.current?.animateCharacter({ onComplete: () => w.current?.quiz && dica?.() })}>
            <RotateCcw size={13} /> ver os traços
          </button>
          <span>{semDados ? 'sem os traços deste' : erros ? `${erros} ${erros === 1 ? 'erro' : 'erros'}` : ''}</span>
        </div>
      )}
    </div>
  );
}

/** Escreve a palavra toda, um caractere por vez. */
export function Escrever({ palavra, size = 170, onFeito }) {
  const chars = [...(palavra || '')].filter((c) => /\p{Script=Han}/u.test(c));
  const [i, setI] = useState(0);
  const erros = useRef(0);
  useEffect(() => {
    setI(0);
    erros.current = 0;
  }, [palavra]);
  return (
    <div className="est-escrever">
      {chars.map((c, k) =>
        k === i ? (
          <Hanzi key={`${palavra}${k}`} char={c} size={size} modo="escrever" onFeito={(m) => {
            erros.current += m;
            if (k + 1 >= chars.length) onFeito?.(erros.current);
            setI(k + 1);
          }} />
        ) : (
          <div key={k} className="est-hz" style={{ '--lado': `${size}px` }}>
            <div className={`est-grade ${k < i ? 'feito' : 'espera'}`}>{k < i && <span className="est-kai" style={{ fontSize: size * 0.74 }}>{c}</span>}</div>
          </div>
        )
      )}
    </div>
  );
}

/* ------------------------------------------------ curva de tom */

/** Desenho do tom na escala 1–5. `fala` é a curva de quem falou, por cima. */
export function CurvaTom({ tons, fala, w = 200, h = 110, className = '' }) {
  const y = (v) => h - 10 - ((v - 0.7) / 4.6) * (h - 20);
  const n = tons.length;
  const passo = (w - 12) / n;
  const linha = (curva, x0, larg) => curva.map((v, i) => `${i ? 'L' : 'M'}${(x0 + (i / (curva.length - 1)) * larg).toFixed(1)},${y(v).toFixed(1)}`).join('');
  return (
    <svg className={`est-tom ${className}`} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Desenho do tom ${tons.join(', ')}`}>
      {[1, 2, 3, 4, 5].map((v) => <line key={v} className="pauta" x1="4" x2={w - 4} y1={y(v)} y2={y(v)} />)}
      {tons.map((t, k) =>
        t === 5 ? (
          <circle key={k} className="modelo ponto" cx={6 + passo * (k + 0.5)} cy={y(2.6)} r="5" />
        ) : (
          <path key={k} className="modelo" pathLength="1" d={linha(forma(t), 6 + passo * k + passo * 0.12, passo * 0.76)} />
        )
      )}
      {fala && <path className="fala" pathLength="1" d={linha(fala, 6 + w * 0.06, (w - 12) * 0.88)} />}
    </svg>
  );
}

/* ------------------------------------------------ medidas */

/** Bolhas do cartão-resposta: '' vazia, 1 certa, 0 errada, 2 marcada. */
export function Bolhas({ itens, rotulo, className = '' }) {
  return (
    <span className={`est-bolhas ${className}`} role="img" aria-label={rotulo}>
      {itens.map((v, i) => <i key={i} className={v === 1 ? 'certa' : v === 0 ? 'errada' : v === 2 ? 'marcada' : ''} />)}
    </span>
  );
}

export function Anel({ fracao, size = 44, children, rotulo }) {
  const r = 18;
  const c = 2 * Math.PI * r;
  return (
    <span className="est-anel" style={{ width: size, height: size }} role="img" aria-label={rotulo}>
      <svg viewBox="0 0 44 44">
        <circle cx="22" cy="22" r={r} />
        <circle className="v" cx="22" cy="22" r={r} strokeDasharray={`${Math.min(1, fracao || 0) * c} ${c}`} transform="rotate(-90 22 22)" />
      </svg>
      <b>{children}</b>
    </span>
  );
}

export const NIVEIS = ['não feito', 'aula feita', 'acerta 70%', 'memória de 1 semana', 'dominado'];

/** Salva em segundo plano; o que falhar fica guardado para tentar de novo. */
export function useSalvar(onLocked) {
  const fila = useRef([]);
  const [falhas, setFalhas] = useState(0);
  const salvar = useCallback(
    async (fn) => {
      try {
        return await fn();
      } catch (e) {
        if (onLocked?.(e)) return null;
        fila.current.push(fn);
        setFalhas(fila.current.length);
        return null;
      }
    },
    [onLocked]
  );
  const tentar = useCallback(async () => {
    const l = fila.current;
    fila.current = [];
    setFalhas(0);
    for (const fn of l) await salvar(fn);
  }, [salvar]);
  return { salvar, falhas, tentar };
}

export function AvisoFalhas({ falhas, tentar }) {
  if (!falhas) return null;
  return (
    <div className="est-aviso" role="alert">
      {falhas === 1 ? '1 resposta não foi salva.' : `${falhas} respostas não foram salvas.`}
      <button className="est-link" onClick={tentar}>Salvar de novo</button>
    </div>
  );
}

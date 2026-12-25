// Peças interativas inspiradas no React Bits (reactbits.dev): Counter, Comet Dial, Trim Range,
// Spotlight Card e Animated List. Escritas aqui, sem biblioteca, com as cores do sistema.
import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLargura } from './graficos';

const semMovimento = () => document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Número em que cada algarismo rola até o valor novo. `rapido`: acompanha o dedo no gráfico.
export function Rolagem({ texto, rapido }) {
  const letras = [...String(texto)];
  return (
    <span className={`rolo ${rapido ? 'rapido' : ''}`}>
      <span className="sr-only">{texto}</span>
      {/* A chave conta da direita: a casa das unidades é sempre a mesma peça. */}
      {letras.map((c, i) =>
        /\d/.test(c) ? (
          <span key={letras.length - i} className="rolo-casa" aria-hidden="true">
            <span className="rolo-fita" style={{ '--d': c }}>
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => <span key={d}>{d}</span>)}
            </span>
          </span>
        ) : (
          <span key={`s${letras.length - i}`} className="rolo-sinal" aria-hidden="true">{c}</span>
        )
      )}
    </span>
  );
}

// Luz que segue o mouse dentro dos cartões com a classe `luz`. Usar no elemento que os envolve.
export function seguirLuz(e) {
  if (e.pointerType !== 'mouse') return;
  const el = e.target.closest?.('.luz');
  if (!el) return;
  const r = el.getBoundingClientRect();
  el.style.setProperty('--luz-x', `${e.clientX - r.left}px`);
  el.style.setProperty('--luz-y', `${e.clientY - r.top}px`);
}

// Linhas de uma lista que deslizam para o lugar novo quando a ordem muda.
export function useReordenar(ref, ordem) {
  const antes = useRef(new Map());
  useLayoutEffect(() => {
    const agora = new Map();
    const linhas = [...(ref.current?.querySelectorAll('[data-linha]') || [])];
    linhas.forEach((el) => agora.set(el.dataset.linha, el.offsetTop));
    if (!semMovimento()) {
      linhas.forEach((el) => {
        const era = antes.current.get(el.dataset.linha);
        const dy = era === undefined ? 0 : era - agora.get(el.dataset.linha);
        if (dy) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
      });
    }
    antes.current = agora;
  }, [ref, ordem]);
}

const RISCOS = 41;
const ABERTURA = 270; // graus do arco; começa embaixo, à esquerda
const polar = (r, fracao) => {
  const a = ((135 + ABERTURA * fracao) * Math.PI) / 180;
  return [60 + r * Math.cos(a), 60 + r * Math.sin(a)];
};
const arco = (r) => {
  const [x1, y1] = polar(r, 0);
  const [x2, y2] = polar(r, 1);
  return `M${x1},${y1} A${r},${r} 0 1 1 ${x2},${y2}`;
};

// Mostrador: quanto do alvo já foi feito. `ritmo` (0 a 1) marca quanto do tempo já passou.
export function Mostrador({ fracao, ritmo, rotulo }) {
  const cheio = Math.max(0, Math.min(1, fracao));
  return (
    <div className="relative w-[8.25rem] shrink-0" role="img" aria-label={rotulo}>
      <svg viewBox="0 0 120 120" className="block w-full" aria-hidden="true">
        {Array.from({ length: RISCOS }, (_, i) => {
          const f = i / (RISCOS - 1);
          const [x1, y1] = polar(i % 5 ? 43 : 40.5, f);
          const [x2, y2] = polar(46, f);
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth="1.2" strokeLinecap="round" style={{ stroke: f <= cheio && cheio > 0 ? 'var(--viz-barra)' : 'var(--viz-fundo)' }} />;
        })}
        <path d={arco(54)} fill="none" strokeWidth="5" strokeLinecap="round" style={{ stroke: 'var(--viz-fundo)', opacity: 0.6 }} />
        {cheio > 0 && <path className="mostrador" d={arco(54)} pathLength="1" fill="none" strokeWidth="5" strokeLinecap="round" style={{ stroke: 'var(--viz-barra)', strokeDashoffset: 1 - cheio }} />}
        {ritmo > 0 && ritmo < 1 && (() => {
          const [x1, y1] = polar(49, ritmo);
          const [x2, y2] = polar(59, ritmo);
          return (
            <>
              <line x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth="5.5" strokeLinecap="round" style={{ stroke: 'var(--viz-superficie)' }} />
              <line x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth="2.2" strokeLinecap="round" style={{ stroke: 'var(--color-flame-600)' }} />
            </>
          );
        })()}
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-[1.65rem] tracking-[-0.04em] text-brand-950">
        <Rolagem texto={`${Math.round(fracao * 100)}`} /><span className="text-sm text-slate-500 ml-0.5">%</span>
      </span>
    </div>
  );
}

const prender = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * Recorte do período por cima de toda a história. meses: [{ chave: 'AAAA-MM', total }]
 * inicio/fim: posição do período atual, em meses (aceita fração). onEscolher(i, j) ao soltar.
 * Alças ajustam as pontas, o meio arrasta o período, tocar fora escolhe um mês.
 */
export function Recorte({ meses, inicio, fim, onEscolher, nome, fmt }) {
  const [ref, largura] = useLargura();
  const [previa, setPrevia] = useState(null); // [i, j] enquanto arrasta
  const arrasto = useRef(null);
  const n = meses.length;
  const max = useMemo(() => Math.max(1, ...meses.map((m) => m.total)), [meses]);
  const [a, b] = previa ? [previa[0], previa[1] + 1] : [inicio, fim];
  // Meses cheios que o período toca: é deles que as alças partem.
  const atual = previa || [prender(Math.floor(inicio + 1e-6), 0, n - 1), prender(Math.ceil(fim - 1e-6) - 1, 0, n - 1)];
  const passo = largura / n;
  const mesEm = (e) => prender(Math.floor((e.clientX - ref.current.getBoundingClientRect().left) / passo), 0, n - 1);

  const descer = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    const m = mesEm(e);
    const alca = e.target.closest('[data-alca]')?.dataset.alca;
    const dentro = m >= atual[0] && m <= atual[1];
    arrasto.current = { tipo: alca || (dentro ? 'mover' : 'novo'), m, x: e.clientX, de: atual, mexeu: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const mover = (e) => {
    const d = arrasto.current;
    if (!d) return;
    if (!d.mexeu && Math.abs(e.clientX - d.x) < 4) return;
    d.mexeu = true;
    const m = mesEm(e);
    let [i, j] = d.de;
    if (d.tipo === 'inicio') i = Math.min(m, j);
    else if (d.tipo === 'fim') j = Math.max(m, i);
    else if (d.tipo === 'novo') [i, j] = [Math.min(d.m, m), Math.max(d.m, m)];
    else {
      const k = prender(m - d.m, -i, n - 1 - j);
      [i, j] = [i + k, j + k];
    }
    d.ate = [i, j];
    setPrevia(d.ate);
  };
  const soltar = () => {
    const d = arrasto.current;
    if (!d) return;
    arrasto.current = null;
    setPrevia(null);
    if (d.mexeu) onEscolher(...d.ate);
    // Toque sem arrastar escolhe o mês. Na alça só vale se o dedo caiu num mês vizinho.
    else if (d.tipo === 'novo' || d.tipo === 'mover' || d.m < d.de[0] || d.m > d.de[1]) onEscolher(d.m, d.m);
  };
  const cancelar = () => {
    arrasto.current = null;
    setPrevia(null);
  };
  const tecla = (qual) => (e) => {
    const k = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -12, PageUp: 12 }[e.key];
    if (!k) return;
    e.preventDefault();
    const [i, j] = atual;
    if (qual === 'inicio') onEscolher(prender(i + k, 0, j), j);
    else onEscolher(i, prender(j + k, i, n - 1));
  };
  const alca = (qual, i) => (
    <button
      type="button"
      data-alca={qual}
      role="slider"
      aria-label={qual === 'inicio' ? 'Começo do período' : 'Fim do período'}
      aria-valuemin={0}
      aria-valuemax={n - 1}
      aria-valuenow={i}
      aria-valuetext={meses[i].chave.split('-').reverse().join('/')}
      onKeyDown={tecla(qual)}
      className={`recorte-alca ${qual}`}
    >
      <span />
    </button>
  );
  const soma = previa ? meses.slice(previa[0], previa[1] + 1).reduce((s, m) => s + m.total, 0) : 0;

  return (
    <div className="px-3 select-none">
      <p className="flex justify-between gap-3 pb-2 text-xs text-slate-500">
        {previa ? (
          <>
            <b className="text-brand-950">{nome(...previa)}</b>
            <b className="text-brand-950 tabular-nums">{fmt(soma)}</b>
          </>
        ) : (
          <span>Toda a história, mês a mês. Arraste as pontas para escolher o período ou toque em um mês.</span>
        )}
      </p>
      <div
        ref={ref}
        className="recorte"
        role="group"
        aria-label="Escolher o período na linha do tempo"
        onPointerDown={descer}
        onPointerMove={mover}
        onPointerUp={soltar}
        onPointerCancel={cancelar}
      >
        <svg width={largura} height="52" className="block" aria-hidden="true">
          {meses.map((m, i) => {
            const h = m.total > 0 ? Math.max(3, (m.total / max) * 44) : 1.5;
            const w = Math.max(1, Math.min(12, passo * 0.66));
            const dentro = i + 1 > a + 1e-6 && i < b - 1e-6;
            return (
              <rect key={m.chave} x={passo * (i + 0.5) - w / 2} y={50 - h} width={w} height={h} rx={Math.min(2, w / 2)} className="recorte-mes" style={{ fill: dentro ? 'var(--viz-barra)' : 'var(--viz-comparacao)', opacity: dentro ? 1 : 0.5 }} />
            );
          })}
        </svg>
        <div className={`recorte-janela ${previa ? 'pega' : ''}`} style={{ left: `${(a / n) * 100}%`, width: `${((b - a) / n) * 100}%` }}>
          {alca('inicio', atual[0])}
          {alca('fim', atual[1])}
        </div>
      </div>
      <div className="relative h-5 mt-1 text-[11px] text-slate-500 tabular-nums" aria-hidden="true">
        {meses.map((m, i) => {
          // O ano só aparece se couberem os meses dele que estão na linha.
          if (i && !m.chave.endsWith('-01')) return null;
          const dele = meses.filter((x) => x.chave.slice(0, 4) === m.chave.slice(0, 4)).length;
          return dele * passo < 30 ? null : (
            <span key={m.chave} className="absolute top-0 pl-1.5 border-l border-black/15" style={{ left: `${(i / n) * 100}%` }}>{m.chave.slice(0, 4)}</span>
          );
        })}
      </div>
    </div>
  );
}

// A mesa da Mimaki em escala, com réguas a partir do zero (canto direito de baixo). A arte pode ser arrastada.
import React, { useLayoutEffect, useRef, useState } from 'react';
import { MESA, limitar, medir, mover } from '../mimakiMesa';

const PASSOS = [1, 2, 5, 10, 20, 50, 100];
const mm = (n) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function Peca({ previa, arte, aj, m }) {
  const { corte, reta, peca } = m;
  // mesma ordem do conector: corta, espelha e depois gira no sentido do relógio
  const giro = `translate(${peca.l / 2} ${peca.a / 2}) rotate(${aj.giro}) scale(${aj.espelho ? -1 : 1} 1) translate(${-reta.l / 2} ${-reta.a / 2})`;
  return (
    <>
      <rect width={peca.l} height={peca.a} fill="#fff" />
      <g transform={giro}>
        <svg width={reta.l} height={reta.a} viewBox={`${aj.corteEsq} ${aj.corteCima} ${corte.l} ${corte.a}`} preserveAspectRatio="none">
          <image href={previa} width={arte.l} height={arte.a} preserveAspectRatio="none" />
        </svg>
      </g>
    </>
  );
}

export default function MimakiMesa({ previa, nome, arte, aj, perto, presa, onMudar }) {
  const caixa = useRef(null);
  const [tela, setTela] = useState(null);
  const [arrasto, setArrasto] = useState(null); // { px, py, x, y, regiao }
  useLayoutEffect(() => {
    const ver = () => {
      const { width, height } = caixa.current.getBoundingClientRect();
      if (width && height) setTela({ l: width, a: height });
    };
    ver();
    const o = new ResizeObserver(ver);
    o.observe(caixa.current);
    return () => o.disconnect();
  }, []);

  const m = medir(arte, aj);
  const valida = m.corte.l > 0 && m.corte.a > 0;
  // De perto: do zero até um pouco depois da última cópia. Durante o arrasto o enquadramento não muda.
  const regiao = arrasto?.regiao || (perto && valida
    ? { l: limitar(m.total.l * 1.2 + 8, 40, MESA.l), a: limitar(m.total.a * 1.2 + 8, 40, MESA.a) }
    : MESA);

  let desenho = null;
  if (tela) {
    const margem = { l: 24, r: 46, t: 24, b: 40 };
    const s = Math.max(0.05, Math.min((tela.l - margem.l - margem.r) / regiao.l, (tela.a - margem.t - margem.b) / regiao.a)); // px por mm
    const px = (n) => n / s;
    const vl = tela.l / s;
    const va = tela.a / s;
    const zx = (vl + regiao.l + px(margem.l - margem.r)) / 2; // onde fica o zero dentro do desenho
    const zy = (va + regiao.a + px(margem.t - margem.b)) / 2;
    const passo = PASSOS.find((p) => p * s >= 7) || 100;
    const rotulo = [10, 20, 50, 100].find((p) => p % passo === 0 && p * s >= 42) || 100;
    const riscos = (max) => Array.from({ length: Math.floor(max / passo) + 1 }, (_, i) => i * passo);
    const copias = [];
    for (let i = 0; valida && i < aj.colunas; i++) {
      for (let j = 0; j < aj.linhas; j++) {
        copias.push({ k: `${i}-${j}`, x: zx - aj.x - (i + 1) * m.peca.l - i * aj.entreX, y: zy - aj.y - (j + 1) * m.peca.a - j * aj.entreY });
      }
    }
    const borda = m.cabe ? 'var(--color-slate-400)' : 'var(--color-flame-600)';
    const gx = zx - m.total.l;
    const gy = zy - m.total.a;
    const mexer = (e) => {
      if (!arrasto) return;
      const f = e.altKey ? 10 : 1; // Alt: ajuste fino de 0,1 mm
      const arred = (v) => Math.round(v * f) / f;
      onMudar(mover(arte, aj, arred(arrasto.x - (e.clientX - arrasto.px) / s), arred(arrasto.y - (e.clientY - arrasto.py) / s)));
    };
    const teclas = (e) => {
      const d = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (!d || presa) return;
      e.preventDefault();
      const f = e.shiftKey ? 10 : 1;
      onMudar(mover(arte, aj, aj.x + d[0] * f, aj.y + d[1] * f));
    };
    desenho = (
      <svg width={tela.l} height={tela.a} viewBox={`0 0 ${vl} ${va}`} role="group" aria-label={`Mesa com ${nome}`} className="absolute inset-0">
        <rect x={zx - MESA.l} y={zy - MESA.a} width={MESA.l} height={MESA.a} rx={px(6)} fill="var(--color-slate-200)" opacity="0.55" />
        <g stroke="var(--color-slate-300)" strokeWidth={px(1)}>
          {riscos(MESA.l).map((v) => <line key={`v${v}`} x1={zx - v} x2={zx - v} y1={zy} y2={zy + px(v % rotulo ? 5 : 10)} />)}
          {riscos(MESA.a).map((v) => <line key={`h${v}`} y1={zy - v} y2={zy - v} x1={zx} x2={zx + px(v % rotulo ? 5 : 10)} />)}
        </g>
        <g className="regua" fontSize={px(10)}>
          {riscos(MESA.l).filter((v) => v % rotulo === 0).map((v) => <text key={v} x={zx - v} y={zy + px(23)} textAnchor="middle">{v}</text>)}
          {riscos(MESA.a).filter((v) => v % rotulo === 0 && v).map((v) => <text key={v} x={zx + px(14)} y={zy - v + px(3.5)}>{v}</text>)}
        </g>
        <path d={`M${zx - MESA.l} ${zy}H${zx}V${zy - MESA.a}`} fill="none" stroke="var(--color-slate-400)" strokeWidth={px(1.2)} />
        {(aj.x > 0 || aj.y > 0) && valida && (
          <g stroke="var(--color-slate-500)" strokeWidth={px(1)} strokeDasharray={`${px(3)} ${px(3)}`}>
            {aj.x > 0 && <line x1={zx - aj.x} x2={zx} y1={zy - aj.y - m.peca.a / 2} y2={zy - aj.y - m.peca.a / 2} />}
            {aj.y > 0 && <line y1={zy - aj.y} y2={zy} x1={zx - aj.x - m.peca.l / 2} x2={zx - aj.x - m.peca.l / 2} />}
          </g>
        )}
        <g
          className={`pecas ${presa ? 'presa' : ''} ${arrasto ? 'arrastando' : ''}`}
          tabIndex={presa ? -1 : 0}
          role="img"
          aria-label={`${nome}. Use as setas para mover.`}
          onKeyDown={teclas}
          onPointerDown={(e) => {
            if (presa || e.button) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            setArrasto({ px: e.clientX, py: e.clientY, x: aj.x, y: aj.y, regiao });
          }}
          onPointerMove={mexer}
          onPointerUp={() => setArrasto(null)}
          onPointerCancel={() => setArrasto(null)}
        >
          {copias.map((c) => (
            <g key={c.k} transform={`translate(${c.x} ${c.y})`}>
              <Peca previa={previa} arte={arte} aj={aj} m={m} />
              <rect width={m.peca.l} height={m.peca.a} fill="none" stroke={borda} strokeWidth={px(m.cabe ? 1 : 2)} />
            </g>
          ))}
        </g>
        {copias.length > 0 && (
          <g className="regua" fontSize={px(11)} pointerEvents="none">
            <text x={gx + m.grupo.l / 2} y={gy - px(8)} textAnchor="middle">{mm(m.grupo.l)} mm</text>
            <text transform={`translate(${gx - px(8)} ${gy + m.grupo.a / 2}) rotate(-90)`} textAnchor="middle">{mm(m.grupo.a)} mm</text>
          </g>
        )}
      </svg>
    );
  }
  return <div ref={caixa} className="absolute inset-0 overflow-hidden animate-fade-up">{desenho}</div>;
}

// Peças dos gráficos (Faturamento). SVG puro, sem biblioteca. As barras são colunas inteiras
// que só sobem e descem (transform) atrás de um recorte: trocar de período anima sem
// recalcular a página, e o canto arredondado não deforma.
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

const semMovimento = () => document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Escala "redonda" para o eixo.
export function escala(max, n = 4) {
  if (max <= 0) return { topo: 1, passos: [0] };
  const bruto = max / n;
  const pot = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * pot).find((s) => s >= bruto) || 10 * pot;
  const topo = Math.ceil(max / passo) * passo;
  return { topo, passos: Array.from({ length: Math.round(topo / passo) + 1 }, (_, i) => i * passo) };
}

export function useLargura() {
  const ref = useRef(null);
  const [w, setW] = useState(640);
  useLayoutEffect(() => {
    if (!ref.current) return undefined;
    setW(ref.current.getBoundingClientRect().width || 640);
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

// Cartão cujas animações de entrada esperam ele aparecer na tela.
export function Secao({ className = '', children }) {
  const ref = useRef(null);
  const [visto, setVisto] = useState(false);
  useEffect(() => {
    if (!window.IntersectionObserver) {
      setVisto(true);
      return undefined;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        setVisto(true);
        io.disconnect();
      },
      { rootMargin: '0px 0px -60px 0px' }
    );
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return (
    <section ref={ref} data-visto={visto ? '1' : '0'} className={`secao ${className}`}>
      {children}
    </section>
  );
}

// Número que conta do valor anterior até o novo. Escreve direto no texto: não redesenha a tela.
export function NumeroAnimado({ valor, fmt }) {
  const ref = useRef(null);
  const anterior = useRef(0);
  const fmtRef = useRef(fmt);
  fmtRef.current = fmt;
  useLayoutEffect(() => {
    const el = ref.current;
    const de = anterior.current;
    const final = () => {
      anterior.current = valor;
      el.textContent = fmtRef.current(valor);
    };
    if (de === valor || semMovimento()) {
      final();
      return undefined;
    }
    let quadro;
    const inicio = performance.now();
    const passo = (agora) => {
      const t = Math.min(1, Math.max(0, (agora - inicio) / 650));
      if (t === 1) return final();
      const v = de + (valor - de) * (1 - (1 - t) ** 4);
      anterior.current = v;
      el.textContent = fmtRef.current(v);
      quadro = requestAnimationFrame(passo);
      return undefined;
    };
    el.textContent = fmtRef.current(de);
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
  }, [valor]);
  return <span ref={ref}>{fmt(valor)}</span>;
}

// Fica ao lado do ponto e nunca sai do gráfico (importa no celular).
function Dica({ x, largura, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const w = el.offsetWidth;
    const alvo = x > largura / 2 ? x - 14 - w : x + 14;
    el.style.transform = `translateX(${Math.max(0, Math.min(largura - w, alvo))}px)`;
  });
  return (
    <div ref={ref} className="dica absolute top-1 left-0 z-10 pointer-events-none border border-black/5 shadow-lg rounded-2xl px-3.5 py-2.5 text-xs min-w-[170px]">
      {children}
    </div>
  );
}

function Eixo({ passos, y, x1, x2, fmt }) {
  return passos.map((p) => (
    <g key={p}>
      <line x1={x1} x2={x2} y1={y(p)} y2={y(p)} stroke="currentColor" className={p ? 'text-black/5' : 'text-black/15'} />
      <text x={x1 - 8} y={y(p)} dy="0.32em" textAnchor="end" className="fill-slate-400 text-[10px] font-semibold tabular-nums">
        {fmt(p)}
      </text>
    </g>
  ));
}

// Setas do teclado percorrem os pontos; Enter faz o mesmo que clicar.
const teclas = (n, setHover, abrir) => (e) => {
  if (e.key === 'ArrowRight') setHover((h) => (h == null ? 0 : Math.min(n - 1, h + 1)));
  else if (e.key === 'ArrowLeft') setHover((h) => (h == null ? n - 1 : Math.max(0, h - 1)));
  else if (e.key === 'Escape') setHover(null);
  else if (e.key === 'Enter' && abrir) setHover((h) => (h != null && setTimeout(() => abrir(h)), h));
  else return;
  e.preventDefault();
};

const coluna = (w, h, r) => (r ? `M0,${h} V${r} Q0,0 ${r},0 H${w - r} Q${w},0 ${w},${r} V${h} Z` : `M0,${h} V0 H${w} V${h} Z`);

/**
 * Barras (simples ou empilhadas). `comparacao` é a coluna clara atrás da barra.
 * dados: [{ chave, rotulo, segs: [{ chave, valor, cor }], comparacao? }]
 * realce: chave em destaque (apaga as outras) · agora: chave do período atual (rótulo forte)
 * referencia: { valor, rotulo } desenha uma linha de média.
 */
export function Barras({ dados, altura = 230, fmtEixo, dica, onClick, realce, agora, referencia, titulo = 'gráfico de barras', vazio = 'Nada no período.' }) {
  const [ref, w] = useLargura();
  const [hover, setHover] = useState(null);
  const id = useId().replace(/:/g, '');
  const m = { l: 58, r: 10, t: 24, b: 26 };
  const pw = Math.max(50, w - m.l - m.r);
  const ph = altura - m.t - m.b;
  const n = dados.length || 1;
  const banda = pw / n;
  const temComparacao = dados.some((d) => d.comparacao != null);
  const barW = Math.max(2, Math.min(24, banda * (temComparacao ? 0.46 : 0.66)));
  const fundoW = Math.max(3, Math.min(38, banda * 0.84));
  const somas = dados.map((d) => d.segs.reduce((s, x) => s + Math.max(0, x.valor), 0));
  const max = Math.max(0, ...somas, ...dados.map((d) => d.comparacao || 0));
  const { topo, passos } = escala(max);
  const y = (v) => m.t + ph - (v / topo) * ph;
  const cx = (i) => m.l + banda * i + banda / 2;
  const cadaRotulo = Math.max(1, Math.ceil(46 / banda));
  const maior = somas.indexOf(Math.max(...somas));
  const atraso = (i) => ({ animationDelay: `${Math.min(320, i * (320 / n))}ms` });
  const ponto = hover != null ? dados[hover] : null;
  const abrir = onClick && ((i) => dados[i] && onClick(dados[i].chave));

  return (
    <div ref={ref} className="relative select-none w-full min-w-0" onMouseLeave={() => setHover(null)}>
      <svg
        width={w}
        height={altura}
        role="img"
        aria-label={`${titulo}. Use as setas para ler os valores.`}
        tabIndex={0}
        onKeyDown={teclas(dados.length, setHover, abrir)}
        onBlur={() => setHover(null)}
        className="grafico block overflow-visible"
      >
        <defs>
          <clipPath id={`${id}r`}>
            <rect x={m.l - 1} y={0} width={pw + 2} height={m.t + ph} />
          </clipPath>
        </defs>
        <Eixo passos={passos} y={y} x1={m.l} x2={m.l + pw} fmt={fmtEixo} />
        <rect
          className="faixa fill-black/[0.04]"
          width={banda}
          height={ph + 6}
          y={m.t - 6}
          rx={Math.min(8, banda / 3)}
          style={{ transform: `translateX(${m.l + banda * (hover ?? 0)}px)`, opacity: hover == null ? 0 : 1 }}
        />
        {/* Mesma quantidade de barras: elas deslizam até o valor novo. Outra: crescem do zero. */}
        <g key={n} clipPath={`url(#${id}r)`} style={{ '--chao': `${m.t + ph}px` }}>
          {dados.map((d, i) => {
            const apagada = hover != null ? hover !== i : Boolean(realce) && d.chave !== realce;
            let acumulado = 0;
            const segs = d.segs.map((s) => {
              acumulado += Math.max(0, s.valor);
              return { ...s, ate: acumulado };
            });
            const ultimo = segs.reduce((u, s, k) => (s.valor > 0 ? k : u), -1);
            return (
              <g key={i} className="barra-grupo" style={{ opacity: apagada ? 0.4 : 1 }}>
                {temComparacao && (
                  <g transform={`translate(${cx(i) - fundoW / 2},0)`}>
                    <path className="barra" d={coluna(fundoW, ph + 4, Math.min(5, fundoW / 2))} style={{ fill: 'var(--viz-fundo)', transform: `translateY(${y(d.comparacao || 0)}px)`, ...atraso(i) }} />
                  </g>
                )}
                <g transform={`translate(${cx(i) - barW / 2},0)`}>
                  {/* de trás para a frente: cada coluna cobre a de cima até a altura dela */}
                  {segs
                    .map((s, k) => (
                      <g key={s.chave} className="barra" style={{ transform: `translateY(${y(s.ate)}px)`, opacity: s.valor > 0 ? 1 : 0, ...atraso(i) }}>
                        {k < ultimo && <rect y={-2} width={barW} height={3} style={{ fill: 'var(--viz-superficie)' }} />}
                        <path d={coluna(barW, ph + 4, k === ultimo ? Math.min(4, barW / 2) : 0)} style={{ fill: s.cor }} />
                      </g>
                    ))
                    .reverse()}
                </g>
              </g>
            );
          })}
        </g>
        {referencia && referencia.valor > 0 && (
          <g className="mancha">
            <line x1={m.l} x2={m.l + pw} y1={y(referencia.valor)} y2={y(referencia.valor)} stroke="var(--viz-comparacao)" strokeWidth="1.5" strokeDasharray="6 4" />
            <text x={m.l + pw} y={y(referencia.valor) - 6} textAnchor="end" className="contorno fill-slate-500 text-[10px] font-bold">
              {referencia.rotulo}
            </text>
          </g>
        )}
        {max > 0 && dados.length > 2 && somas[maior] > 0 && (
          <text
            key={`${n}-${maior}-${somas[maior]}`}
            x={Math.min(w - 32, Math.max(m.l + 26, cx(maior)))}
            y={y(Math.max(somas[maior], dados[maior].comparacao || 0)) - 8}
            textAnchor="middle"
            className="mancha contorno fill-brand-950 text-[11px] font-extrabold"
            style={{ opacity: hover == null ? undefined : 0 }}
          >
            {fmtEixo(somas[maior])}
          </text>
        )}
        {dados.map((d, i) => {
          const forte = d.chave === realce || d.chave === agora || hover === i;
          return i % cadaRotulo === 0 ? (
            <text key={d.chave} x={cx(i)} y={altura - 8} textAnchor="middle" className={`text-[10px] ${forte ? 'fill-brand-950 font-extrabold' : 'fill-slate-400 font-semibold'}`}>
              {d.rotulo}
            </text>
          ) : null;
        })}
        {dados.map((d, i) => (
          <rect
            key={d.chave}
            x={m.l + banda * i}
            y={0}
            width={banda}
            height={altura}
            fill="transparent"
            className={onClick ? 'cursor-pointer' : ''}
            onMouseEnter={() => setHover(i)}
            onClick={abrir ? () => abrir(i) : undefined}
          />
        ))}
      </svg>
      {max === 0 && <p className="absolute inset-0 flex items-center justify-center text-sm font-medium text-slate-400 pointer-events-none">{vazio}</p>}
      {ponto && (
        <Dica x={cx(hover)} largura={w}>
          {dica(ponto)}
        </Dica>
      )}
    </div>
  );
}

// Curva suave que nunca passa do valor real (monotônica): não inventa pico entre dois pontos.
function curva(p) {
  if (p.length < 3) return p.map(([x, y], i) => `${i ? 'L' : 'M'}${x},${y}`).join(' ');
  const dx = [], inc = [];
  for (let i = 0; i < p.length - 1; i++) {
    dx.push(p[i + 1][0] - p[i][0]);
    inc.push((p[i + 1][1] - p[i][1]) / dx[i]);
  }
  const t = [inc[0]];
  for (let i = 1; i < inc.length; i++) t.push(inc[i - 1] * inc[i] <= 0 ? 0 : (2 * inc[i - 1] * inc[i]) / (inc[i - 1] + inc[i]));
  t.push(inc.at(-1));
  let d = `M${p[0][0]},${p[0][1]}`;
  for (let i = 0; i < dx.length; i++) {
    const h = dx[i] / 3;
    d += ` C${p[i][0] + h},${p[i][1] + t[i] * h} ${p[i + 1][0] - h},${p[i + 1][1] - t[i + 1] * h} ${p[i + 1][0]},${p[i + 1][1]}`;
  }
  return d;
}

/**
 * Linhas com cruz de leitura. series: [{ chave, rotulo?, cor, valores: [n|null], grosso?, area? }]
 * `desenho` muda = as linhas são desenhadas de novo.
 */
export function Linhas({ series, rotulos, fmtEixo, fmtValor, altura = 250, rotuloDica, desenho = '', titulo = 'gráfico de linhas' }) {
  const [ref, w] = useLargura();
  const [hover, setHover] = useState(null);
  const id = useId().replace(/:/g, '');
  const m = { l: 58, r: 16, t: 14, b: 26 };
  const pw = Math.max(50, w - m.l - m.r);
  const ph = altura - m.t - m.b;
  const n = rotulos.length;
  const x = (i) => m.l + (n > 1 ? (pw * i) / (n - 1) : pw / 2);
  const { topo, passos } = escala(Math.max(0, ...series.flatMap((s) => s.valores.filter((v) => v != null))));
  const y = (v) => m.t + ph - (v / topo) * ph;
  const cada = Math.max(1, Math.ceil(40 / (pw / Math.max(1, n - 1))));
  const pontos = (vals) => vals.map((v, i) => (v == null ? null : [x(i), y(v)])).filter(Boolean);
  const mover = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left - m.l) / pw) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };
  const lidas = hover == null ? [] : series.filter((s) => s.valores[hover] != null);
  return (
    <div ref={ref} className="relative select-none w-full min-w-0" onMouseLeave={() => setHover(null)}>
      <svg
        width={w}
        height={altura}
        className="grafico block overflow-visible"
        onMouseMove={mover}
        role="img"
        aria-label={`${titulo}. Use as setas para ler os valores.`}
        tabIndex={0}
        onKeyDown={teclas(n, setHover)}
        onBlur={() => setHover(null)}
      >
        <Eixo passos={passos} y={y} x1={m.l} x2={m.l + pw} fmt={fmtEixo} />
        {rotulos.map((r, i) =>
          i % cada === 0 ? (
            <text key={i} x={x(i)} y={altura - 8} textAnchor="middle" className={`text-[10px] ${hover === i ? 'fill-brand-950 font-extrabold' : 'fill-slate-400 font-semibold'}`}>
              {r}
            </text>
          ) : null
        )}
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={m.t} y2={m.t + ph} stroke="currentColor" className="text-black/20" />}
        {series.map((s) => {
          const p = pontos(s.valores);
          if (!p.length) return null;
          const d = curva(p);
          const fim = p.at(-1);
          return (
            <g key={`${s.chave}-${desenho}`}>
              {s.area && p.length > 1 && (
                <>
                  <linearGradient id={`${id}${s.chave}`} x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0" style={{ stopColor: s.cor, stopOpacity: 0.2 }} />
                    <stop offset="1" style={{ stopColor: s.cor, stopOpacity: 0 }} />
                  </linearGradient>
                  <path className="mancha" d={`${d} L${fim[0]},${m.t + ph} L${p[0][0]},${m.t + ph} Z`} fill={`url(#${id}${s.chave})`} />
                </>
              )}
              <path className="traco" pathLength="1" d={d} fill="none" style={{ stroke: s.cor }} strokeWidth={s.grosso ? 2.5 : 2} strokeLinejoin="round" strokeLinecap="round" />
              {(s.grosso || p.length === 1) && hover == null && (
                <circle className="mancha" cx={fim[0]} cy={fim[1]} r="4.5" style={{ fill: s.cor, stroke: 'var(--viz-superficie)' }} strokeWidth="2" />
              )}
            </g>
          );
        })}
        {lidas.map((s) => (
          <circle key={s.chave} cx={x(hover)} cy={y(s.valores[hover])} r="4.5" style={{ fill: s.cor, stroke: 'var(--viz-superficie)' }} strokeWidth="2" />
        ))}
        <rect x={m.l} y={m.t} width={pw} height={ph} fill="transparent" />
      </svg>
      {lidas.length > 0 && (
        <Dica x={x(hover)} largura={w}>
          <p className="font-extrabold text-brand-950 mb-1">{rotuloDica(hover)}</p>
          {[...lidas]
            .sort((a, b) => b.valores[hover] - a.valores[hover])
            .map((s) => (
              <p key={s.chave} className="flex items-center gap-2 font-semibold text-slate-500 whitespace-nowrap">
                <span className="w-3 h-[3px] rounded-full" style={{ background: s.cor }} />
                <span className="mr-auto">{s.rotulo || s.chave}</span>
                <span className="font-extrabold text-brand-950 tabular-nums pl-3">{fmtValor(s.valores[hover])}</span>
              </p>
            ))}
        </Dica>
      )}
    </div>
  );
}

// Linha miúda dos cartões de número: só o desenho, sem eixo.
export function Faisca({ valores }) {
  const id = useId().replace(/:/g, '');
  if (valores.length < 3 || !valores.some((v) => v > 0)) return null;
  const max = Math.max(...valores);
  const p = valores.map((v, i) => [2 + (i * 116) / (valores.length - 1), 30 - (v / max) * 26]);
  const d = curva(p);
  return (
    <svg viewBox="0 0 120 32" preserveAspectRatio="none" className="w-full h-9 mt-3 overflow-visible" aria-hidden="true">
      <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" style={{ stopColor: 'var(--viz-barra)', stopOpacity: 0.16 }} />
        <stop offset="1" style={{ stopColor: 'var(--viz-barra)', stopOpacity: 0 }} />
      </linearGradient>
      <path key={`a${d}`} className="mancha" d={`${d} L118,32 L2,32 Z`} fill={`url(#${id})`} />
      <path key={d} className="mancha" d={d} fill="none" vectorEffect="non-scaling-stroke" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" style={{ stroke: 'var(--viz-barra)' }} />
    </svg>
  );
}

// Um todo dividido em partes: a fatia de cada uma no total. partes: [{ chave, valor, cor, texto }]
export function BarraPartes({ partes, onClick, ativo, titulo }) {
  const [ref, w] = useLargura();
  const total = partes.reduce((s, p) => s + p.valor, 0);
  const pct = (p) => (p.valor / total) * 100;
  return (
    <div ref={ref} role="group" aria-label={titulo} className="flex gap-[2px] h-7 w-full">
      {total > 0 &&
        partes
          .filter((p) => p.valor > 0)
          .map((p) => (
            <button
              key={p.chave}
              type="button"
              onClick={onClick && p.chave !== 'Demais' ? () => onClick(p.chave) : undefined}
              title={`${p.chave}: ${p.detalhe} · ${pct(p).toFixed(pct(p) < 10 ? 1 : 0)}%`}
              aria-label={`${p.chave}: ${p.detalhe}, ${pct(p).toFixed(1)}%`}
              className={`parte rounded-[4px] min-w-[3px] text-left text-[11px] font-extrabold whitespace-nowrap ${!onClick || p.chave === 'Demais' ? 'cursor-default' : ''}`}
              style={{ flexGrow: p.valor / total, flexBasis: 0, background: p.cor, color: p.texto, opacity: ativo && ativo !== p.chave ? 0.4 : 1 }}
            >
              {(pct(p) / 100) * w > 42 && <span className="px-2">{Math.round(pct(p))}%</span>}
            </button>
          ))}
    </div>
  );
}

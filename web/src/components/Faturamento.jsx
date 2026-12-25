import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  CircleDollarSign, FileText, Target, ReceiptText, TrendingUp, TrendingDown, Ban, Package, Ruler, Users, MapPin, Wallet, Layers, Boxes,
  LoaderCircle, Search, ChevronLeft, ChevronRight, X, CalendarDays, Filter, Download, ArrowLeft, UserPlus, CalendarRange
} from 'lucide-react';
import { faturamentoApi } from '../api';
import { useToast } from './Toast';
import { BarraPartes, Barras, Faisca, Linhas, Secao } from './graficos';
import { Mostrador, Recorte, Rolagem, seguirLuz, useReordenar } from './interativos';

// ------------------------------------------------------------------ formatos

const brl = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 2 });
const brl0 = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const numero = (n) => Number(n || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const brlCurto = (n) => {
  const v = Math.abs(n);
  if (v >= 1e6) return `R$ ${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  if (v >= 1e3) return `R$ ${(n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: v >= 1e4 ? 0 : 1 })} mil`;
  return `R$ ${Math.round(n)}`;
};
const numCurto = (n) => (Math.abs(n) >= 1e3 ? `${(n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : numero(Math.round(n)));
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const hojeSP = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const addDias = (dia, n) => {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const fimDoMes = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
const diasEntre = (a, b) => Math.round((new Date(`${b}T12:00:00Z`) - new Date(`${a}T12:00:00Z`)) / 864e5);
const dm = (dia) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
const dmy = (dia) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
const diaSemana = (dia) => DIAS[new Date(`${dia}T12:00:00Z`).getUTCDay()];
const dataBR = (iso) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: '2-digit' });
const fmtDoc = (d) => {
  const s = String(d || '');
  if (s.length === 14) return s.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  if (s.length === 11) return s.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  return s;
};

const ehMesInteiro = (de, ate) => de.endsWith('-01') && ate === fimDoMes(de.slice(0, 7));
const ehAnoInteiro = (de, ate) => de.endsWith('-01-01') && ate.endsWith('-12-31') && de.slice(0, 4) === ate.slice(0, 4);

// Nome do período em português ("Novembro de 2026", "Ano de 2025", "03/11 a 09/11/2026").
function nomePeriodo(de, ate) {
  if (ehAnoInteiro(de, ate)) return `Ano de ${de.slice(0, 4)}`;
  if (ehMesInteiro(de, ate)) return `${cap(MESES_LONGOS[Number(de.slice(5, 7)) - 1])} de ${de.slice(0, 4)}`;
  if (de === ate) return dmy(de);
  if (de.slice(0, 4) === ate.slice(0, 4)) return `${dm(de)} a ${dmy(ate)}`;
  return `${dmy(de)} a ${dmy(ate)}`;
}
// Rótulo curto de um ponto da série (eixo) e longo (dica).
function rotuloPonto(chave, g, longo = false) {
  if (g === 'ano') return chave;
  if (g === 'mes') {
    const m = Number(chave.slice(5, 7)) - 1;
    return longo ? `${cap(MESES_LONGOS[m])} de ${chave.slice(0, 4)}` : `${MESES[m]}/${chave.slice(2, 4)}`;
  }
  if (g === 'semana') return longo ? `Semana de ${dm(chave)} a ${dmy(addDias(chave, 6))}` : dm(chave);
  return longo ? `${cap(diaSemana(chave))}, ${dmy(chave)}` : dm(chave);
}
// Intervalo de um ponto clicado (para "entrar" nele).
function intervaloDoPonto(chave, g) {
  if (g === 'ano') return { de: `${chave}-01-01`, ate: `${chave}-12-31` };
  if (g === 'mes') return { de: `${chave}-01`, ate: fimDoMes(chave) };
  if (g === 'semana') return { de: chave, ate: addDias(chave, 6) };
  return { de: chave, ate: chave };
}

// Cores fixas por entidade: a categoria tem sempre a mesma cor, o ano também.
const CORES_CATEGORIA = {
  Placas: 'var(--viz-1)', Estojos: 'var(--viz-2)', Medalhas: 'var(--viz-3)', 'Troféus': 'var(--viz-4)',
  'Pins e botons': 'var(--viz-5)', 'Crachás': 'var(--viz-6)', 'Quadros e molduras': 'var(--viz-7)'
};
const corCategoria = (c) => CORES_CATEGORIA[c] || 'var(--viz-demais)';
const corAno = (ano) => `var(--viz-${(((Number(ano) - 2024) % 8) + 8) % 8 + 1})`;

// Tinta do texto dentro de cada cor (claro ou escuro, conforme o fundo).
const TEXTO_CATEGORIA = { Placas: '#fff', 'Crachás': '#fff', 'Quadros e molduras': '#fff', Demais: 'var(--viz-demais-texto)' };

// O ponto da série já começou? (o resto do mês ainda não aconteceu)
const jaComecou = (chave, g, hoje) => chave <= (g === 'ano' ? hoje.slice(0, 4) : g === 'mes' ? hoje.slice(0, 7) : hoje);

const diasUteis = (de, ate) => {
  let n = 0;
  for (let d = de; d <= ate; d = addDias(d, 1)) if (![0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay())) n += 1;
  return n;
};

// ------------------------------------------------------------------ peças visuais

const card = 'cartao min-w-0';

function Cabecalho({ icon: Icon, titulo, dica, children }) {
  return (
    <div className="px-5 sm:px-6 pt-5 pb-3 flex flex-wrap items-start gap-3">
      <div className="mr-auto min-w-0">
        <h3 className="text-[15px] font-bold text-brand-950 flex items-center gap-2">
          {Icon && <Icon size={15} className="text-brand-600" />} {titulo}
        </h3>
        {dica && <p className="text-xs text-slate-500 mt-0.5">{dica}</p>}
      </div>
      {children}
    </div>
  );
}

function Segmentos({ opcoes, valor, onChange, pequeno }) {
  const ref = useRef(null);
  // A pílula branca é uma só e desliza até a opção escolhida.
  useLayoutEffect(() => {
    const caixa = ref.current;
    const pilula = caixa.firstElementChild;
    const posicionar = (deslizar) => {
      const b = caixa.querySelector('[aria-pressed="true"]');
      pilula.style.transition = deslizar && pilula.dataset.pronta ? '' : 'none';
      pilula.style.opacity = b ? 1 : 0;
      if (!b) return;
      pilula.style.width = `${b.offsetWidth}px`;
      pilula.style.height = `${b.offsetHeight}px`;
      pilula.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`;
      pilula.dataset.pronta = '1';
    };
    posicionar(true);
    let primeira = true;
    const ro = new ResizeObserver(() => {
      if (!primeira) posicionar(false);
      primeira = false;
    });
    ro.observe(caixa);
    return () => ro.disconnect();
  }, [valor, opcoes.length]);
  return (
    <div ref={ref} className="relative inline-flex bg-black/[0.04] rounded-[1.1rem] p-0.5 flex-wrap">
      <span aria-hidden="true" className="segmento-pilula absolute top-0 left-0 rounded-full bg-white shadow-sm" />
      {opcoes.map(([v, l]) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          aria-pressed={valor === v}
          className={`relative rounded-full font-bold transition-colors ${pequeno ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'} ${
            valor === v ? 'text-brand-950' : 'text-slate-500 hover:text-brand-800'
          }`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

function Tile({ icon: Icon, label, value, sub, children }) {
  return (
    <Secao className={`${card} luz p-5 flex flex-col`}>
      <p className="flex items-center gap-2 text-xs font-bold text-slate-500">
        <Icon size={15} strokeWidth={1.8} className="text-slate-400" /> {label}
      </p>
      <p className="mt-2 text-[1.75rem] font-extrabold tracking-tight text-brand-950 leading-none truncate">{value}</p>
      {sub && <div className="text-xs font-semibold text-slate-400 mt-2">{sub}</div>}
      <div className="mt-auto">{children}</div>
    </Secao>
  );
}

// Destaque do topo: quanto entrou e o ritmo do período contra o ano anterior.
function Destaque({ dados, nome, nomeAnt, nomePas }) {
  const r = dados.resumo;
  const { de, ate, granularidade: g } = dados.filtros;
  const { hoje } = dados;
  const { valores, passado } = useMemo(() => {
    let a = 0;
    let b = 0;
    const out = { valores: [], passado: [] };
    for (const p of dados.serie) {
      const veio = jaComecou(p.chave, g, hoje);
      a += p.total;
      b += p.ano_passado;
      out.valores.push(veio ? Math.round(a * 100) / 100 : null);
      out.passado.push(veio ? Math.round(b * 100) / 100 : null);
    }
    return out;
  }, [dados.serie, g, hoje]);
  // Conta por dias úteis; antes de um quarto do período seria chute.
  const uteis = r.ate_hoje ? [diasUteis(de, hoje), diasUteis(de, ate)] : null;
  const previsao = uteis && uteis[0] < uteis[1] && uteis[0] / uteis[1] >= 0.25 && r.total > 0 ? (r.total / uteis[0]) * uteis[1] : 0;
  const temPassado = r.ano_passado.total > 0;
  const [lido, setLido] = useState(null);
  useEffect(() => setLido(null), [dados]);
  const lendo = lido != null && valores[lido] != null;
  return (
    <Secao className="ink border rounded-3xl grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-center">
      <div className="p-6 sm:p-7 min-w-0">
        <p className="text-xs font-bold text-slate-500">{lendo ? `Faturado até ${rotuloPonto(dados.serie[lido].chave, g, true)}` : `Faturado · ${nome}`}</p>
        <p className="mt-2 text-[clamp(2.4rem,1.6rem+2.6vw,3.6rem)] font-medium tracking-[-0.045em] leading-none text-brand-950 whitespace-nowrap">
          <Rolagem texto={brl0(lendo ? valores[lido] : r.total)} rapido={lendo} />
        </p>
        <div className="mt-5 space-y-2 text-[13px] font-semibold">
          {/* Lendo o gráfico: a comparação vale até aquele ponto; a outra guarda o lugar. */}
          {nomePas !== nomeAnt && <p className={lendo ? 'invisible' : ''}><Variacao atual={r.total} base={r.anterior.total} rotuloBase={nomeAnt} /></p>}
          <p>
            {lendo ? (
              <Variacao atual={valores[lido]} base={passado[lido]} rotuloBase="um ano antes" />
            ) : (
              <Variacao atual={r.total} base={r.ano_passado.total} rotuloBase={nomePas} />
            )}
          </p>
        </div>
        {previsao > 0 && (
          <p className="mt-4 pt-4 border-t border-black/10 text-xs font-medium text-slate-500">
            Nesse ritmo, fecha perto de <b className="text-brand-950">{brl0(previsao)}</b>
            <span className="block text-slate-400">estimativa por dias úteis ({uteis[0]} de {uteis[1]})</span>
          </p>
        )}
      </div>
      {dados.serie.length > 1 && (
        <div className="px-2 sm:px-4 pb-4 lg:py-5 min-w-0">
          <Legenda
            itens={[
              { chave: 'a', rotulo: 'Acumulado no período', cor: 'var(--viz-barra)' },
              ...(temPassado ? [{ chave: 'b', rotulo: 'Um ano antes', cor: 'var(--viz-comparacao)' }] : [])
            ]}
          />
          <Linhas
            titulo="Faturamento acumulado no período, comparado com um ano antes"
            altura={210}
            desenho={`${de}${ate}${g}`}
            series={[
              ...(temPassado ? [{ chave: 'b', rotulo: 'Um ano antes', cor: 'var(--viz-comparacao)', valores: passado }] : []),
              { chave: 'a', rotulo: 'Este período', cor: 'var(--viz-barra)', valores, grosso: true, area: true }
            ]}
            rotulos={dados.serie.map((p) => rotuloPonto(p.chave, g))}
            fmtEixo={brlCurto}
            fmtValor={brl0}
            onLer={setLido}
            rotuloDica={(i) => `Até ${rotuloPonto(dados.serie[i].chave, g, true)}`}
          />
        </div>
      )}
    </Secao>
  );
}

// Quanto o mesmo período rendeu um ano antes, INTEIRO (o resumo do servidor para na data de hoje).
function alvoDe({ filtros: { de, ate }, anos, resumo }) {
  if (!de.endsWith('-01') || ate !== fimDoMes(ate.slice(0, 7))) return resumo.ate_hoje ? 0 : resumo.ano_passado.total;
  const [ini, fim] = [de, ate].map((d) => `${Number(d.slice(0, 4)) - 1}${d.slice(4, 7)}`);
  return anos.reduce((s, a) => s + a.meses.reduce((t, v, m) => {
    const ym = `${a.ano}-${String(m + 1).padStart(2, '0')}`;
    return ym >= ini && ym <= fim ? t + v : t;
  }, 0), 0);
}

// Mostrador: o que já entrou contra o ano passado inteiro, e quanto do tempo já passou.
function Alvo({ dados, alvo }) {
  const { resumo: r, hoje, filtros: { de, ate } } = dados;
  const falta = alvo - r.total;
  const ritmo = r.ate_hoje ? diasUteis(de, hoje) / Math.max(1, diasUteis(de, ate)) : 0;
  const [y1, y2] = [de, ate].map((d) => Number(d.slice(0, 4)) - 1);
  const nome = nomePeriodo(`${y1}${de.slice(4)}`, ate.endsWith('-02-29') || ate.endsWith('-02-28') ? fimDoMes(`${y2}-02`) : `${y2}${ate.slice(4)}`);
  const pct = Math.round((r.total / alvo) * 100);
  return (
    <Secao className={`${card} luz p-5 flex items-center gap-5`}>
      <Mostrador fracao={r.total / alvo} ritmo={ritmo} rotulo={`${pct}% de ${nome}`} />
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-xs font-bold text-slate-500">
          <Target size={15} strokeWidth={1.8} className="shrink-0 text-slate-400" /> Contra o ano passado
        </p>
        <p className="mt-2 text-lg leading-tight tracking-tight text-brand-950 tabular-nums">
          {falta > 0 ? `${r.ate_hoje ? 'Faltam' : 'Ficou'} ${brl0(falta)}${r.ate_hoje ? '' : ' abaixo'}` : `${brl0(-falta)} acima`}
        </p>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          {falta > 0 && r.ate_hoje ? 'para igualar' : 'de'} {nome.replace(/^Ano de /, '').replace(/^./, (c) => c.toLowerCase())}{r.ate_hoje ? ' inteiro' : ''} ({brl0(alvo)}).
        </p>
        {ritmo > 0 && ritmo < 1 && (
          <p className="mt-1 text-xs text-slate-500">
            <i className="inline-block w-0.5 h-3 mr-1.5 align-[-1px] rounded-full bg-flame-600" />
            {Math.round(ritmo * 100)}% dos dias úteis já passaram
          </p>
        )}
      </div>
    </Secao>
  );
}

// Toda a história em barras de um mês, com o período escolhido recortado por cima.
function LinhaDoTempo({ dados, de, ate, onPeriodo }) {
  const { anos, hoje, primeira_nota: primeira } = dados;
  const ultimo = (ate > hoje ? ate : hoje).slice(0, 7);
  const meses = useMemo(() => {
    const porAno = new Map(anos.map((a) => [a.ano, a.meses]));
    const out = [];
    let [y, m] = primeira.split('-').map(Number);
    for (let k = 0; k < 360; k++) {
      const chave = `${y}-${String(m).padStart(2, '0')}`;
      if (chave > ultimo) break;
      out.push({ chave, total: porAno.get(String(y))?.[m - 1] || 0 });
      if (++m > 12) [y, m] = [y + 1, 1];
    }
    return out;
  }, [anos, primeira, ultimo]);
  if (meses.length < 4) return null;
  const n = meses.length;
  // Posição de um dia na linha, em meses (o fim do dia, para a ponta direita).
  const posicao = (dia, somar) => {
    const [y0, m0] = meses[0].chave.split('-').map(Number);
    const [y, m, d] = dia.split('-').map(Number);
    const p = (y - y0) * 12 + (m - m0) + (d - 1 + somar) / Number(fimDoMes(dia.slice(0, 7)).slice(8));
    return Math.max(0, Math.min(n, p));
  };
  const intervalo = (i, j) => [`${meses[i].chave}-01`, fimDoMes(meses[j].chave)];
  const inicio = Math.min(posicao(de, 0), n - 0.05);
  return (
    <Recorte
      meses={meses}
      inicio={inicio}
      fim={Math.max(inicio + 0.05, posicao(ate, 1))}
      fmt={brl0}
      nome={(i, j) => nomePeriodo(...intervalo(i, j))}
      onEscolher={(i, j) => {
        const [a, b] = intervalo(i, j);
        onPeriodo({ de: a, ate: b });
      }}
    />
  );
}

// Variação em relação a outro período (texto + ícone, nunca só cor).
function Variacao({ atual, base, rotuloBase, fmt = brl0 }) {
  if (!base) return <span>sem {rotuloBase} para comparar</span>;
  const pct = ((atual - base) / base) * 100;
  const sobe = pct >= 0;
  const Icon = sobe ? TrendingUp : TrendingDown;
  return (
    <span className={`inline-flex items-center gap-1 flex-wrap ${sobe ? 'text-brand-700' : 'text-flame-600'}`}>
      <Icon size={12} /> {sobe ? '+' : ''}
      {pct.toFixed(0)}% <span className="text-slate-400">vs {rotuloBase} ({fmt(base)})</span>
    </span>
  );
}

function Legenda({ itens, onClick }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 px-5 sm:px-6 pb-1">
      {itens.map((i) => (
        <button
          key={i.chave}
          onClick={onClick ? () => onClick(i.chave) : undefined}
          aria-pressed={onClick ? !i.apagado : undefined}
          className={`flex items-center gap-1.5 text-[11px] font-bold ${i.apagado ? 'text-slate-300' : 'text-slate-500'} ${onClick ? 'hover:text-brand-800' : 'cursor-default'}`}
        >
          <span className="w-2.5 h-2.5 rounded-[3px] transition-colors" style={{ background: i.apagado ? 'transparent' : i.cor, border: `2px solid ${i.cor}` }} />
          {i.rotulo}
        </button>
      ))}
    </div>
  );
}

// Lista com barra proporcional; clicar numa linha filtra o painel por ela.
function Ranking({ icon: Icon, titulo, dica, linhas, unidade = 'un.', vazio, mostrarUnidades = true, limite = 8, onClick, ativo, cor }) {
  const [todos, setTodos] = useState(false);
  const max = Math.max(...linhas.map((r) => r.total), 1);
  const total = linhas.reduce((s, r) => s + r.total, 0) || 1;
  const visiveis = todos ? linhas : linhas.slice(0, limite);
  const lista = useRef(null);
  useReordenar(lista, linhas);
  return (
    <Secao className={`${card} overflow-hidden`}>
      <Cabecalho icon={Icon} titulo={titulo} dica={dica} />
      {!linhas.length ? (
        <p className="px-6 py-8 text-sm text-slate-500 text-center">{vazio}</p>
      ) : (
        <div ref={lista} className="relative divide-y divide-black/5 border-t border-black/5">
          {visiveis.map((r, i) => {
            const sel = ativo === r.chave;
            return (
              <button
                key={r.chave}
                data-linha={r.chave}
                onClick={onClick ? () => onClick(r.chave) : undefined}
                title={onClick ? (sel ? 'Tirar este filtro' : `Filtrar por ${r.chave}`) : undefined}
                className={`block w-full px-5 sm:px-6 py-2.5 text-sm text-left transition-colors ${onClick ? 'hover:bg-brand-50/60' : 'cursor-default'} ${sel ? 'bg-brand-50' : ''}`}
              >
                <span className="flex items-baseline gap-3">
                  <span className="flex-1 min-w-0 truncate font-bold text-brand-950">{r.chave}</span>
                  {mostrarUnidades && r.unidades !== undefined && (
                    <span className="hidden sm:inline text-xs text-slate-500 shrink-0 tabular-nums">
                      {numero(r.unidades)} {unidade}
                    </span>
                  )}
                  <span className="font-extrabold text-brand-950 text-[13px] text-right shrink-0 tabular-nums">{brl(r.total)}</span>
                  <span className="text-[11px] font-bold text-slate-400 w-8 text-right shrink-0 tabular-nums">{Math.round((r.total / total) * 100)}%</span>
                </span>
                <span className="block mt-1.5 h-1.5 rounded-full bg-black/[0.05] overflow-hidden">
                  <span
                    className="cresce block h-full rounded-full"
                    style={{ transform: `scaleX(${r.total / max})`, background: cor ? cor(r.chave) : 'var(--viz-barra)', animationDelay: `${Math.min(i, 10) * 35}ms` }}
                  />
                </span>
              </button>
            );
          })}
          {linhas.length > limite && (
            <button onClick={() => setTodos((v) => !v)} className="w-full px-6 py-2.5 text-xs font-bold text-brand-700 hover:bg-brand-50/50 text-left">
              {todos ? 'Mostrar menos' : `Ver todos (${linhas.length})`}
            </button>
          )}
        </div>
      )}
    </Secao>
  );
}

// ------------------------------------------------------------------ filtros

const SEM_FILTRO = { categoria: '', tamanho: '', material: '', produto: '', uf: '', tipo: '', pagamento: '', cliente: '' };

function presetDe(id, primeira) {
  const h = hojeSP();
  const y = Number(h.slice(0, 4));
  switch (id) {
    case 'mes': return { de: `${h.slice(0, 7)}-01`, ate: fimDoMes(h.slice(0, 7)) };
    case 'mes_passado': {
      const p = addDias(`${h.slice(0, 7)}-01`, -1).slice(0, 7);
      return { de: `${p}-01`, ate: fimDoMes(p) };
    }
    case '30d': return { de: addDias(h, -29), ate: h };
    case '90d': return { de: addDias(h, -89), ate: h };
    case '12m': return { de: `${addDias(`${h.slice(0, 7)}-01`, -330).slice(0, 7)}-01`, ate: fimDoMes(h.slice(0, 7)) };
    case 'ano': return { de: `${y}-01-01`, ate: `${y}-12-31` };
    case 'ano_passado': return { de: `${y - 1}-01-01`, ate: `${y - 1}-12-31` };
    case 'tudo': return { de: primeira || `${y - 5}-01-01`, ate: `${y}-12-31` };
    default: return null;
  }
}
const PRESETS = [
  ['mes', 'Este mês'], ['mes_passado', 'Mês passado'], ['30d', '30 dias'], ['90d', '90 dias'],
  ['12m', '12 meses'], ['ano', 'Este ano'], ['ano_passado', 'Ano passado'], ['tudo', 'Tudo']
];

// Anda um período para trás/frente do mesmo tamanho.
function andar(de, ate, dir) {
  if (ehAnoInteiro(de, ate)) {
    const y = Number(de.slice(0, 4)) + dir;
    return { de: `${y}-01-01`, ate: `${y}-12-31` };
  }
  if (ehMesInteiro(de, ate)) {
    const ref = dir < 0 ? addDias(de, -1) : addDias(ate, 1);
    return { de: `${ref.slice(0, 7)}-01`, ate: fimDoMes(ref.slice(0, 7)) };
  }
  const n = diasEntre(de, ate) + 1;
  return { de: addDias(de, dir * n), ate: addDias(ate, dir * n) };
}

const ROTULO_FILTRO = { categoria: 'Produto', tamanho: 'Tamanho', material: 'Material', produto: 'Descrição', uf: 'Estado', tipo: 'Cliente', pagamento: 'Pagamento', cliente: 'Cliente' };
const valorFiltro = (k, v) => (k === 'tipo' ? (v === 'pf' ? 'Pessoa física' : 'Empresa') : v);

function Select({ label, value, onChange, opcoes }) {
  return (
    <label className="flex flex-col gap-1 min-w-0">
      <span className="text-xs text-slate-500">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`border-2 rounded-xl px-2.5 py-1.5 text-sm font-semibold outline-none bg-white min-w-0 ${value ? 'border-brand-400 text-brand-900' : 'border-slate-200 text-slate-600'} focus:border-brand-500`}
      >
        <option value="">Todos</option>
        {opcoes.map((o) => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o} value={o}>{o}</option>))}
      </select>
    </label>
  );
}

function CampoTexto({ label, value, onChange, placeholder }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  useEffect(() => {
    if (v === value) return undefined;
    const t = setTimeout(() => onChange(v.trim()), 450);
    return () => clearTimeout(t);
  }, [v]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <label className="flex flex-col gap-1 min-w-0">
      <span className="text-xs text-slate-500">{label}</span>
      <span className="relative">
        <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          value={v}
          onChange={(e) => setV(e.target.value)}
          placeholder={placeholder}
          className={`w-full border-2 rounded-xl pl-7 pr-2.5 py-1.5 text-sm font-semibold outline-none bg-white ${value ? 'border-brand-400' : 'border-slate-200'} focus:border-brand-500`}
        />
      </span>
    </label>
  );
}

// ------------------------------------------------------------------ gráficos do painel

const METRICAS = {
  total: { rotulo: 'Faturamento', fmt: brl, eixo: brlCurto, comp: 'ano_passado' },
  notas: { rotulo: 'Notas', fmt: (n) => `${numero(n)} nota${n === 1 ? '' : 's'}`, eixo: numCurto, comp: 'notas_ano_passado' },
  ticket_medio: { rotulo: 'Ticket médio', fmt: brl, eixo: brlCurto },
  unidades: { rotulo: 'Unidades', fmt: (n) => `${numero(n)} un.`, eixo: numCurto },
  clientes_novos: { rotulo: 'Clientes novos', fmt: (n) => `${numero(n)} cliente${n === 1 ? '' : 's'} novo${n === 1 ? '' : 's'}`, eixo: numCurto }
};

function GraficoTempo({ dados, granularidade, onGranularidade, onEntrar }) {
  const [metrica, setMetrica] = useState('total');
  const [comparar, setComparar] = useState(true);
  const M = METRICAS[metrica];
  const g = dados.filtros.granularidade;
  const podeComparar = Boolean(M.comp);
  const pontos = dados.serie.map((p) => ({
    chave: p.chave,
    rotulo: rotuloPonto(p.chave, g),
    segs: [{ chave: 'v', valor: p[metrica], cor: 'var(--viz-barra)' }],
    comparacao: podeComparar && comparar ? p[M.comp] : null,
    p
  }));
  const pas = dados.resumo.ano_passado;
  const comparando = podeComparar && comparar && dados.serie.some((p) => p[M.comp] > 0);
  const vividos = dados.serie.filter((p) => jaComecou(p.chave, g, dados.hoje));
  const media = vividos.length > 2 ? vividos.reduce((s, p) => s + p[metrica], 0) / vividos.length : 0;
  const agora = g === 'ano' ? dados.hoje.slice(0, 4) : g === 'mes' ? dados.hoje.slice(0, 7) : g === 'dia' ? dados.hoje : vividos.at(-1)?.chave;
  const nDias = diasEntre(dados.filtros.de, dados.filtros.ate) + 1;
  const grans = [['dia', 'Dia'], ['semana', 'Semana'], ['mes', 'Mês'], ['ano', 'Ano']].filter(([k]) =>
    k === 'dia' ? nDias <= 400 : k === 'semana' ? nDias <= 1100 && nDias > 7 : k === 'mes' ? nDias > 31 : nDias > 365
  );
  return (
    <Secao className={card}>
      <Cabecalho
        icon={CalendarRange}
        titulo={`${M.rotulo} por ${{ dia: 'dia', semana: 'semana', mes: 'mês', ano: 'ano' }[g]}`}
        dica={g === 'dia' ? 'Passe o mouse para ver os números.' : 'Passe o mouse para ver os números · clique numa barra para abrir aquele período.'}
      >
        <div className="flex flex-wrap gap-2 items-center">
          <Segmentos pequeno opcoes={grans} valor={granularidade || g} onChange={onGranularidade} />
        </div>
      </Cabecalho>
      <div className="px-5 sm:px-6 pb-2 flex flex-wrap items-center gap-2">
        <Segmentos pequeno opcoes={Object.entries(METRICAS).map(([k, v]) => [k, v.rotulo])} valor={metrica} onChange={setMetrica} />
        {podeComparar && (
          <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 ml-auto cursor-pointer">
            <input type="checkbox" checked={comparar} onChange={(e) => setComparar(e.target.checked)} className="accent-brand-600" />
            comparar com o ano anterior
          </label>
        )}
      </div>
      {comparando && (
        <Legenda
          itens={[
            { chave: 'a', rotulo: nomePeriodo(dados.filtros.de, dados.filtros.ate), cor: 'var(--viz-barra)' },
            { chave: 'b', rotulo: `Mesmo período de ${pas.de.slice(0, 4)}${pas.de.slice(0, 4) !== pas.ate.slice(0, 4) ? `/${pas.ate.slice(2, 4)}` : ''}`, cor: 'var(--viz-fundo)' }
          ]}
        />
      )}
      <div className="px-2 sm:px-4 pb-4 pt-2">
        <Barras
          dados={pontos}
          altura={270}
          titulo={M.rotulo}
          agora={agora}
          referencia={comparando || metrica === 'ticket_medio' ? undefined : { valor: media, rotulo: `média ${M.eixo(media)}` }}
          fmtEixo={M.eixo}
          onClick={g === 'dia' ? undefined : (k) => onEntrar(intervaloDoPonto(k, g))}
          dica={(d) => (
            <>
              <p className="font-extrabold text-brand-950 mb-1">{rotuloPonto(d.chave, g, true)}</p>
              <p className="font-semibold text-slate-500">Faturado: <b className="text-brand-950">{brl(d.p.total)}</b></p>
              <p className="font-semibold text-slate-500">{d.p.notas} nota{d.p.notas !== 1 ? 's' : ''} · ticket {brl0(d.p.ticket_medio)}</p>
              <p className="font-semibold text-slate-500">{numero(d.p.unidades)} un. · {d.p.clientes_novos} cliente{d.p.clientes_novos !== 1 ? 's' : ''} novo{d.p.clientes_novos !== 1 ? 's' : ''}</p>
              {podeComparar && comparar && (
                <p className="font-semibold text-slate-500 mt-1 pt-1 border-t border-black/5">
                  Ano anterior: <b className="text-brand-950">{M.fmt(d.p[M.comp])}</b>
                  {d.p[M.comp] > 0 && (
                    <span className={d.p[metrica] >= d.p[M.comp] ? ' text-brand-700' : ' text-flame-600'}>
                      {' '}({d.p[metrica] >= d.p[M.comp] ? '+' : ''}{(((d.p[metrica] - d.p[M.comp]) / d.p[M.comp]) * 100).toFixed(0)}%)
                    </span>
                  )}
                </p>
              )}
            </>
          )}
        />
      </div>
    </Secao>
  );
}

function GraficoAnos({ anos, hoje, onAno, anoSelecionado }) {
  const [modo, setModo] = useState('total');
  const corte = `${hoje.slice(8, 10)}/${hoje.slice(5, 7)}`;
  const pontos = anos.map((a) => ({
    chave: a.ano,
    rotulo: a.ano,
    segs:
      modo === 'total'
        ? [{ chave: 'v', valor: a.total, cor: a.ano_corrente ? 'var(--viz-barra-forte)' : 'var(--viz-barra)' }]
        : [{ chave: 'v', valor: a.ate_hoje, cor: a.ano_corrente ? 'var(--viz-barra-forte)' : 'var(--viz-barra)' }],
    a
  }));
  const valorDe = (a) => (modo === 'total' ? a.total : a.ate_hoje);
  return (
    <Secao className={card}>
      <Cabecalho
        icon={CircleDollarSign}
        titulo="Total faturado por ano"
        dica={modo === 'total' ? 'O ano inteiro (o atual vai até hoje) · clique num ano para abri-lo.' : `Só de 1º/01 até ${corte} de cada ano — compara anos no mesmo ponto.`}
      >
        <Segmentos pequeno opcoes={[['total', 'Ano inteiro'], ['ate_hoje', `Até ${corte}`]]} valor={modo} onChange={setModo} />
      </Cabecalho>
      <div className="px-2 sm:px-4">
        <Barras
          dados={pontos}
          altura={210}
          titulo="Total faturado por ano"
          fmtEixo={brlCurto}
          realce={anoSelecionado}
          onClick={onAno}
          vazio="Nenhuma nota com esses filtros."
          dica={(d) => (
            <>
              <p className="font-extrabold text-brand-950 mb-1">{d.a.ano}{d.a.ano_corrente ? ' (até hoje)' : ''}</p>
              <p className="font-semibold text-slate-500">Ano inteiro: <b className="text-brand-950">{brl(d.a.total)}</b></p>
              <p className="font-semibold text-slate-500">Até {corte}: <b className="text-brand-950">{brl(d.a.ate_hoje)}</b></p>
              <p className="font-semibold text-slate-500">{numero(d.a.notas)} notas · {numero(d.a.clientes)} clientes</p>
              <p className="font-semibold text-slate-500">Ticket médio {brl0(d.a.ticket_medio)}</p>
            </>
          )}
        />
      </div>
      <div className="border-t border-black/5 mt-2 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-xs text-slate-500">
              <th className="text-left font-extrabold px-5 sm:px-6 py-2">Ano</th>
              <th className="text-right font-extrabold px-2 py-2">{modo === 'total' ? 'Faturado' : `Até ${corte}`}</th>
              <th className="text-right font-extrabold px-2 py-2">vs anterior</th>
              <th className="text-right font-extrabold px-2 py-2 hidden sm:table-cell">Notas</th>
              <th className="text-right font-extrabold px-5 sm:px-6 py-2 hidden sm:table-cell">Ticket</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-black/5">
            {[...anos].reverse().map((a, i, arr) => {
              const ant = arr[i + 1];
              const v = valorDe(a);
              // O ano em andamento compara com o anterior até a mesma data.
              const base = ant ? (a.ano_corrente ? ant.ate_hoje : valorDe(ant)) : 0;
              const pct = base ? ((v - base) / base) * 100 : null;
              return (
                <tr key={a.ano} onClick={() => onAno(a.ano)} className={`cursor-pointer hover:bg-brand-50/60 ${anoSelecionado === a.ano ? 'bg-brand-50' : ''}`}>
                  <td className="px-5 sm:px-6 py-2 font-extrabold text-brand-950">{a.ano}{a.ano_corrente && <span className="text-[10px] text-slate-400 font-bold"> · até hoje</span>}</td>
                  <td className="px-2 py-2 text-right font-extrabold text-brand-700">{brl(v)}</td>
                  <td className={`px-2 py-2 text-right font-bold ${pct == null ? 'text-slate-300' : pct >= 0 ? 'text-brand-700' : 'text-flame-600'}`}>
                    {pct == null ? '—' : `${pct >= 0 ? '▲ +' : '▼ '}${pct.toFixed(0)}%`}
                  </td>
                  <td className="px-2 py-2 text-right font-semibold text-slate-500 hidden sm:table-cell">{numero(a.notas)}</td>
                  <td className="px-5 sm:px-6 py-2 text-right font-semibold text-slate-500 hidden sm:table-cell">{brl0(a.ticket_medio)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Secao>
  );
}

function GraficoComparaAnos({ anos, hoje }) {
  const [modo, setModo] = useState('mensal');
  const [ocultos, setOcultos] = useState(() => new Set(anos.slice(0, -3).map((a) => a.ano)));
  const mesAtual = Number(hoje.slice(5, 7)) - 1;
  const anoAtual = hoje.slice(0, 4);
  const series = anos
    .filter((a) => !ocultos.has(a.ano))
    .map((a) => {
      let acc = 0;
      const vals = a.meses.map((v, i) => {
        if (a.ano === anoAtual && i > mesAtual) return null;
        acc += v;
        return modo === 'acumulado' ? Math.round(acc * 100) / 100 : v;
      });
      return { chave: a.ano, cor: corAno(a.ano), valores: vals, grosso: a.ano === anoAtual, area: a.ano === anoAtual };
    });
  return (
    <Secao className={card}>
      <Cabecalho icon={TrendingUp} titulo="Ano contra ano" dica="Cada linha é um ano, mês a mês · clique na legenda para mostrar ou esconder anos.">
        <Segmentos pequeno opcoes={[['mensal', 'Mês a mês'], ['acumulado', 'Acumulado']]} valor={modo} onChange={setModo} />
      </Cabecalho>
      <Legenda
        itens={anos.map((a) => ({ chave: a.ano, rotulo: a.ano, cor: corAno(a.ano), apagado: ocultos.has(a.ano) }))}
        onClick={(ano) =>
          setOcultos((s) => {
            const n = new Set(s);
            if (n.has(ano)) n.delete(ano);
            else n.add(ano);
            return n;
          })
        }
      />
      <div className="px-2 sm:px-4 pb-4 pt-2">
        {anos.length ? (
          <Linhas
            titulo="Ano contra ano"
            desenho={modo}
            series={series}
            rotulos={MESES}
            fmtEixo={brlCurto}
            fmtValor={brl0}
            rotuloDica={(i) => (modo === 'acumulado' ? `Até o fim de ${MESES_LONGOS[i]}` : cap(MESES_LONGOS[i]))}
          />
        ) : (
          <p className="py-16 text-center text-sm text-slate-500">Nenhuma nota com esses filtros.</p>
        )}
      </div>
    </Secao>
  );
}

function GraficoCategorias({ dados, onCategoria, onEntrar }) {
  const [modo, setModo] = useState('valor');
  const g = dados.filtros.granularidade;
  // Categorias com cor própria aparecem separadas; o resto vira "Demais".
  const nomes = dados.categorias.map((c) => c.chave);
  // Ordem fixa (não por venda): vizinhos continuam distinguíveis para quem é daltônico.
  const proprias = Object.keys(CORES_CATEGORIA).filter((c) => nomes.includes(c));
  const temDemais = nomes.some((c) => !CORES_CATEGORIA[c]);
  const ordem = [...proprias, ...(temDemais ? ['Demais'] : [])];
  const pontos = dados.serie.map((p) => {
    const vals = {};
    for (const [c, v] of Object.entries(p.categorias)) {
      const k = CORES_CATEGORIA[c] ? c : 'Demais';
      vals[k] = (vals[k] || 0) + v;
    }
    const soma = Object.values(vals).reduce((s, v) => s + v, 0) || 1;
    return {
      chave: p.chave,
      rotulo: rotuloPonto(p.chave, g),
      segs: ordem.map((c) => ({ chave: c, valor: modo === 'valor' ? vals[c] || 0 : ((vals[c] || 0) / soma) * 100, cor: c === 'Demais' ? 'var(--viz-demais)' : corCategoria(c) })),
      vals,
      soma
    };
  });
  return (
    <Secao className={card}>
      <Cabecalho icon={Boxes} titulo="O que foi vendido ao longo do tempo" dica="Valor dos itens das notas por tipo de produto · clique na legenda para filtrar só aquele produto.">
        <Segmentos pequeno opcoes={[['valor', 'Em R$'], ['pct', 'Em %']]} valor={modo} onChange={setModo} />
      </Cabecalho>
      <Legenda
        itens={ordem.map((c) => ({ chave: c, rotulo: c, cor: c === 'Demais' ? 'var(--viz-demais)' : corCategoria(c) }))}
        onClick={(c) => c !== 'Demais' && onCategoria(c)}
      />
      <div className="px-5 sm:px-6 pt-2">
        <BarraPartes
          titulo="Fatia de cada produto no período"
          onClick={onCategoria}
          partes={ordem.map((c) => {
            const valor = dados.categorias.filter((x) => (c === 'Demais' ? !CORES_CATEGORIA[x.chave] : x.chave === c)).reduce((s, x) => s + x.total, 0);
            return { chave: c, valor, detalhe: brl(valor), cor: c === 'Demais' ? 'var(--viz-demais)' : corCategoria(c), texto: TEXTO_CATEGORIA[c] || '#14100a' };
          })}
        />
      </div>
      <div className="px-2 sm:px-4 pb-4 pt-2">
        <Barras
          dados={pontos}
          altura={250}
          titulo="O que foi vendido ao longo do tempo"
          fmtEixo={modo === 'valor' ? brlCurto : (v) => `${Math.round(v)}%`}
          onClick={g === 'dia' ? undefined : (k) => onEntrar(intervaloDoPonto(k, g))}
          dica={(d) => (
            <>
              <p className="font-extrabold text-brand-950 mb-1">{rotuloPonto(d.chave, g, true)}</p>
              {ordem
                .filter((c) => d.vals[c])
                .sort((a, b) => d.vals[b] - d.vals[a])
                .map((c) => (
                  <p key={c} className="flex items-center gap-2 font-semibold text-slate-500">
                    <span className="w-2.5 h-2.5 rounded-sm" style={{ background: c === 'Demais' ? 'var(--viz-demais)' : corCategoria(c) }} />
                    <span className="mr-auto">{c}</span>
                    <b className="text-brand-950">{brl0(d.vals[c])}</b>
                    <span className="w-8 text-right">{Math.round((d.vals[c] / d.soma) * 100)}%</span>
                  </p>
                ))}
              {!Object.keys(d.vals).length && <p className="text-slate-400">Nenhuma venda.</p>}
            </>
          )}
        />
      </div>
    </Secao>
  );
}

function GraficoSemana({ semana }) {
  const ordem = [1, 2, 3, 4, 5, 6, 0].map((i) => semana[i]);
  const total = ordem.reduce((s, d) => s + d.total, 0) || 1;
  return (
    <Secao className={card}>
      <Cabecalho icon={CalendarDays} titulo="Dia da semana" dica="Em que dia as notas saem." />
      <div className="px-2 sm:px-4 pb-4">
        <Barras
          titulo="Faturamento por dia da semana"
          altura={190}
          fmtEixo={brlCurto}
          dados={ordem.map((d) => ({ chave: d.chave, rotulo: d.chave.slice(0, 3), segs: [{ chave: 'v', valor: d.total, cor: 'var(--viz-barra)' }], d }))}
          dica={({ d }) => (
            <>
              <p className="font-extrabold text-brand-950 mb-1">{d.chave}</p>
              <p className="font-semibold text-slate-500">
                <b className="text-brand-950">{brl(d.total)}</b> · {Math.round((d.total / total) * 100)}%
              </p>
              <p className="font-semibold text-slate-500">{d.qtd} nota{d.qtd !== 1 ? 's' : ''}</p>
            </>
          )}
        />
      </div>
    </Secao>
  );
}

// ------------------------------------------------------------------ tela

function baixarCsv(dados) {
  const linhas = [['Número', 'Série', 'Emissão', 'Cliente', 'CPF/CNPJ', 'UF', 'Pagamento', 'Valor considerado', 'Valor da nota', 'Itens']];
  for (const n of dados.notas) {
    linhas.push([
      n.numero, n.serie, dataBR(n.dh_emissao), n.cliente, n.documento || '', n.uf || '', n.pagamento,
      String(n.valor).replace('.', ','), String(n.valor_nota).replace('.', ','),
      n.itens.map((i) => `${numero(i.quantidade)}x ${i.descricao}`).join(' | ')
    ]);
  }
  const csv = linhas.map((l) => l.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `faturamento-${dados.filtros.de}-a-${dados.filtros.ate}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Faturamento({ onAuthError }) {
  const toast = useToast();
  const [filtros, setFiltros] = useState(() => ({ ...presetDe('mes'), granularidade: '', ...SEM_FILTRO }));
  const [historico, setHistorico] = useState([]);
  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [maisFiltros, setMaisFiltros] = useState(false);
  const [busca, setBusca] = useState('');
  const [presetClicado, setPresetClicado] = useState('');
  const [verNotas, setVerNotas] = useState(30);
  const pedido = useRef(0);

  const carregar = useCallback(
    async (f) => {
      const meu = ++pedido.current;
      setCarregando(true);
      try {
        let r = await faturamentoApi.painel(f);
        if (meu !== pedido.current) return;
        setDados(r);
        // Primeira vez: os itens das notas antigas vão sendo lidos em partes.
        while (r.pendentes > 0 && meu === pedido.current) {
          r = await faturamentoApi.painel(f);
          if (meu === pedido.current) setDados(r);
        }
      } catch (err) {
        if (!onAuthError(err)) toast(err.message, 'error');
      } finally {
        if (meu === pedido.current) setCarregando(false);
      }
    },
    [onAuthError, toast]
  );

  useEffect(() => {
    carregar(filtros);
    setVerNotas(30);
  }, [carregar, filtros]);

  // Muda os filtros guardando o estado anterior (para o "Voltar").
  const mudar = (patch, { guardar = true } = {}) => {
    const novo = { ...filtros, ...patch };
    if (JSON.stringify(novo) === JSON.stringify(filtros)) return;
    if (guardar) setHistorico((h) => [...h.slice(-19), filtros]);
    setFiltros(novo);
  };
  const mudarPeriodo = (p) => mudar({ ...p, granularidade: '' });
  const alternar = (k, v) => mudar({ [k]: filtros[k] === v ? '' : v });
  const voltar = () => {
    if (!historico.length) return;
    setFiltros(historico.at(-1));
    setHistorico(historico.slice(0, -1));
  };

  const notasVisiveis = useMemo(() => {
    const b = busca.trim().toLowerCase();
    const l = dados?.notas || [];
    if (!b) return l;
    return l.filter((n) => n.cliente.toLowerCase().includes(b) || String(n.numero) === b || n.itens.some((i) => i.descricao.toLowerCase().includes(b)));
  }, [dados, busca]);

  if (!dados) {
    return (
      <div className="px-3 md:px-6 pb-8 space-y-4" role="status" aria-label="Carregando o faturamento">
        <div className="animate-pulse space-y-5" aria-hidden="true">
          <div className={`${card} h-28`} />
          <div className="rounded-3xl h-64 bg-black/[0.08]" />
          <div className="grid sm:grid-cols-3 gap-4">{[0, 1, 2].map((i) => <div key={i} className={`${card} h-36`} />)}</div>
          <div className={`${card} h-80`} />
        </div>
      </div>
    );
  }

  const r = dados.resumo;
  const { de, ate } = dados.filtros;
  // Em dezembro "12 meses" e "Este ano" são o mesmo período: vale o que a pessoa clicou.
  const presets = PRESETS.map(([id]) => id).filter((id) => {
    const p = presetDe(id, dados.primeira_nota);
    return p && p.de === filtros.de && p.ate === filtros.ate;
  });
  const presetAtivo = presets.includes(presetClicado) ? presetClicado : presets.includes('ano') ? 'ano' : presets[0];
  const ativos = Object.keys(SEM_FILTRO).filter((k) => filtros[k]);
  const anoSelecionado = ehAnoInteiro(de, ate) ? de.slice(0, 4) : null;
  const nomeAnt = nomePeriodo(r.anterior.de, r.anterior.ate);
  const nomePas = nomePeriodo(r.ano_passado.de, r.ano_passado.ate);
  const nota = r.ate_hoje ? `Período em andamento: as comparações vão só até ${dm(dados.hoje)} nos dois lados.` : null;
  const placas = dados.categorias.find((c) => c.chave === 'Placas');
  const o = dados.opcoes;
  const vividos = dados.serie.filter((p) => jaComecou(p.chave, dados.filtros.granularidade, dados.hoje));
  const alvo = alvoDe(dados);

  return (
    <div className="px-3 md:px-6 pb-8 space-y-4">
      {/* ---- título */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto min-w-0">
          <p className="text-[13px] text-slate-500">Pelas notas fiscais autorizadas (produção). Canceladas ficam de fora.</p>
        </div>
        {carregando && <LoaderCircle size={16} className="animate-spin text-slate-400" />}
        <button
          onClick={() => baixarCsv(dados)}
          disabled={!dados.notas.length}
          className="flex items-center gap-1.5 bg-white border border-black/5 rounded-full px-3.5 py-2 text-xs font-bold text-brand-800 shadow-sm hover:bg-brand-50 disabled:opacity-40"
        >
          <Download size={14} /> Planilha das notas
        </button>
      </div>

      {/* ---- filtros */}
      <section className={`${card} p-4 sm:p-5 space-y-3`}>
        <div className="flex flex-wrap items-center gap-2">
          {historico.length > 0 && (
            <button onClick={voltar} className="flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold text-slate-500 hover:text-brand-800 hover:bg-black/[0.04]" title="Voltar ao filtro anterior">
              <ArrowLeft size={13} /> Voltar
            </button>
          )}
          <Segmentos opcoes={PRESETS} valor={presetAtivo} onChange={(id) => {
              setPresetClicado(id);
              mudarPeriodo(presetDe(id, dados.primeira_nota));
            }} />
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex items-center gap-1">
            <button onClick={() => mudarPeriodo(andar(de, ate, -1))} className="w-8 h-8 rounded-full hover:bg-black/[0.05] flex items-center justify-center text-slate-500" aria-label="Período anterior">
              <ChevronLeft size={16} />
            </button>
            <p className="font-extrabold text-brand-950 text-base min-w-[9rem] text-center"><span key={de + ate} className="troca inline-block">{nomePeriodo(de, ate)}</span></p>
            <button onClick={() => mudarPeriodo(andar(de, ate, 1))} className="w-8 h-8 rounded-full hover:bg-black/[0.05] flex items-center justify-center text-slate-500" aria-label="Próximo período">
              <ChevronRight size={16} />
            </button>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-slate-500">De</span>
            <input type="date" value={filtros.de} max={filtros.ate} onChange={(e) => e.target.value && mudarPeriodo({ de: e.target.value })} className="border-2 border-slate-200 rounded-xl px-2.5 py-1 text-sm font-semibold outline-none focus:border-brand-500 bg-white" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-slate-500">Até</span>
            <input type="date" value={filtros.ate} min={filtros.de} onChange={(e) => e.target.value && mudarPeriodo({ ate: e.target.value })} className="border-2 border-slate-200 rounded-xl px-2.5 py-1 text-sm font-semibold outline-none focus:border-brand-500 bg-white" />
          </label>
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={() => setMaisFiltros((v) => !v)}
              aria-expanded={maisFiltros}
              className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold border ${maisFiltros || ativos.length ? 'border-brand-400 text-brand-800 bg-brand-50' : 'border-black/5 text-slate-500 hover:text-brand-800'}`}
            >
              <Filter size={13} /> Filtros{ativos.length ? ` (${ativos.length})` : ''}
            </button>
          </div>
        </div>
        <LinhaDoTempo dados={dados} de={filtros.de} ate={filtros.ate} onPeriodo={mudarPeriodo} />
        {maisFiltros && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 pt-1">
            <CampoTexto label="Cliente" value={filtros.cliente} onChange={(v) => mudar({ cliente: v })} placeholder="nome ou CPF/CNPJ" />
            <CampoTexto label="Descrição do produto" value={filtros.produto} onChange={(v) => mudar({ produto: v })} placeholder="ex.: inox, 20x30" />
            <Select label="Tipo de produto" value={filtros.categoria} onChange={(v) => mudar({ categoria: v })} opcoes={o.categorias} />
            <Select label="Tamanho da placa" value={filtros.tamanho} onChange={(v) => mudar({ tamanho: v })} opcoes={o.tamanhos} />
            <Select label="Material" value={filtros.material} onChange={(v) => mudar({ material: v })} opcoes={o.materiais} />
            <Select label="Estado" value={filtros.uf} onChange={(v) => mudar({ uf: v })} opcoes={o.ufs} />
            <Select label="Empresa ou PF" value={filtros.tipo} onChange={(v) => mudar({ tipo: v })} opcoes={[['pj', 'Empresa'], ['pf', 'Pessoa física']]} />
            <Select label="Pagamento" value={filtros.pagamento} onChange={(v) => mudar({ pagamento: v })} opcoes={o.pagamentos} />
          </div>
        )}
        {ativos.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {ativos.map((k) => (
              <button key={k} onClick={() => mudar({ [k]: '' })} className="flex items-center gap-1.5 rounded-full bg-brand-100 text-brand-800 pl-3 pr-2 py-1 text-xs font-bold hover:bg-brand-200" title="Tirar este filtro">
                <span className="text-brand-600 font-semibold">{ROTULO_FILTRO[k]}:</span> {valorFiltro(k, filtros[k])} <X size={12} />
              </button>
            ))}
            <button onClick={() => mudar(SEM_FILTRO)} className="text-xs font-bold text-slate-400 hover:text-flame-600 px-1">Limpar filtros</button>
            {(filtros.categoria || filtros.tamanho || filtros.material || filtros.produto) && (
              <span className="text-xs text-slate-500">Os valores somam só os itens que batem com o filtro de produto.</span>
            )}
          </div>
        )}
      </section>

      {dados.pendentes > 0 && (
        <div className="rounded-2xl bg-sun-100 text-yellow-800 px-4 py-3 text-sm font-semibold flex items-center gap-2">
          <LoaderCircle size={15} className="animate-spin" /> Lendo os itens das notas antigas pela primeira vez… faltam {dados.pendentes}.
        </div>
      )}

      {/* ---- números */}
      <div className={`space-y-5 transition-opacity duration-200 ${carregando ? 'opacity-60' : ''}`} aria-busy={carregando}>
      <Destaque dados={dados} nome={nomePeriodo(de, ate)} nomeAnt={nomeAnt} nomePas={nomePas} />
      <div onPointerMove={seguirLuz} className={`grid grid-cols-1 gap-4 ${alvo ? 'sm:grid-cols-2 xl:grid-cols-[1.6fr_1fr_1fr_1fr]' : 'sm:grid-cols-3'}`}>
        {alvo > 0 && <Alvo dados={dados} alvo={alvo} />}
        <Tile
          icon={FileText}
          label="Notas emitidas"
          value={<Rolagem texto={numero(r.notas)} />}
          sub={<Variacao atual={r.notas} base={r.ano_passado.notas} rotuloBase="um ano antes" fmt={numero} />}
        >
          <Faisca valores={vividos.map((p) => p.notas)} />
        </Tile>
        <Tile
          icon={ReceiptText}
          label="Ticket médio"
          value={<Rolagem texto={brl0(r.ticket_medio)} />}
          sub={<Variacao atual={r.ticket_medio} base={r.ano_passado.ticket_medio} rotuloBase="um ano antes" />}
        >
          <Faisca valores={vividos.filter((p) => p.notas).map((p) => p.ticket_medio)} />
        </Tile>
        <Tile
          icon={Users}
          label="Clientes que compraram"
          value={<Rolagem texto={numero(r.clientes)} />}
          sub={
            <span className="inline-flex items-center gap-1">
              <UserPlus size={12} /> {r.clientes_novos} novo{r.clientes_novos !== 1 ? 's' : ''} · {r.clientes - r.clientes_novos} já compravam
            </span>
          }
        >
          {r.clientes > 0 && (
            <div className="mt-6 mb-1.5 h-2 rounded-full bg-black/[0.08] overflow-hidden" title={`${Math.round((r.clientes_novos / r.clientes) * 100)}% são clientes novos`}>
              <div className="cresce h-full rounded-full" style={{ transform: `scaleX(${r.clientes_novos / r.clientes})`, background: 'var(--viz-barra)' }} />
            </div>
          )}
        </Tile>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs font-semibold text-slate-400 -mt-1 px-1">
        {nota && <span className="w-full">{nota}</span>}
        <span><b className="text-slate-600">{numero(r.unidades)}</b> unidades vendidas</span>
        <span>maior nota <b className="text-slate-600">{brl(r.maior_nota)}</b></span>
        <span>10 maiores clientes = <b className="text-slate-600">{numero(r.concentracao_top10)}%</b> do faturado</span>
        <span className="inline-flex items-center gap-1">
          <Ban size={12} /> {r.canceladas} cancelada{r.canceladas !== 1 ? 's' : ''}{r.canceladas ? ` (${brl(r.valor_cancelado)} fora do total)` : ''}
        </span>
      </div>

      {/* ---- gráficos */}
      <GraficoTempo dados={dados} granularidade={filtros.granularidade} onGranularidade={(g) => mudar({ granularidade: g }, { guardar: false })} onEntrar={mudarPeriodo} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 items-start">
        <GraficoAnos anos={dados.anos} hoje={dados.hoje} anoSelecionado={anoSelecionado} onAno={(a) => mudarPeriodo({ de: `${a}-01-01`, ate: `${a}-12-31` })} />
        <GraficoComparaAnos key={dados.anos.map((a) => a.ano).join()} anos={dados.anos} hoje={dados.hoje} />
      </div>

      <GraficoCategorias dados={dados} onCategoria={(c) => alternar('categoria', c)} onEntrar={mudarPeriodo} />

      {/* ---- rankings (clicar filtra) */}
      <p className="text-[11px] font-semibold text-slate-400 px-1">Clique em qualquer linha das listas para filtrar o painel inteiro por ela.</p>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 items-start">
        <Ranking
          icon={Boxes}
          titulo="O que foi vendido"
          dica="Cada item das notas, agrupado pelo tipo de produto."
          linhas={dados.categorias}
          vazio="Nenhuma venda neste período."
          onClick={(v) => alternar('categoria', v)}
          ativo={filtros.categoria}
          cor={(c) => corCategoria(c)}
        />
        <Ranking
          icon={Ruler}
          titulo="Placas por tamanho"
          dica={placas ? `${numero(placas.unidades)} placas · ${brl(placas.total)} no período` : 'Medida lida da descrição da nota.'}
          linhas={dados.tamanhos}
          vazio="Nenhuma placa neste período."
          onClick={(v) => alternar('tamanho', v)}
          ativo={filtros.tamanho}
        />
      </div>

      <Ranking
        icon={Package}
        titulo="Produtos mais vendidos"
        dica="Pela descrição exata que saiu na nota."
        linhas={dados.produtos}
        vazio="Nenhum produto neste período."
        limite={12}
        onClick={(v) => mudar({ produto: filtros.produto === v ? '' : v })}
        ativo={filtros.produto}
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 items-start">
        <section className={`${card} overflow-hidden`}>
          <Cabecalho icon={Users} titulo="Melhores clientes" dica={`${numero(dados.total_clientes)} clientes compraram no período · clique para ver só um.`} />
          {!dados.clientes.length ? (
            <p className="px-6 py-8 text-sm text-slate-500 text-center">Nenhum cliente neste período.</p>
          ) : (
            <ClientesLista clientes={dados.clientes} total={r.total} ativo={filtros.cliente} onClick={(c) => mudar({ cliente: filtros.cliente === c ? '' : c })} />
          )}
        </section>
        <div className="space-y-5 min-w-0">
          <Ranking icon={Layers} titulo="Por material" linhas={dados.materiais} vazio="Sem material identificado." onClick={(v) => alternar('material', v)} ativo={filtros.material} />
          <GraficoSemana semana={dados.semana} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3 items-start">
        <Ranking icon={MapPin} titulo="Por estado" linhas={dados.ufs} vazio="—" mostrarUnidades={false} limite={6} onClick={(v) => alternar('uf', v)} ativo={filtros.uf} />
        <Ranking
          icon={Users}
          titulo="Empresa ou pessoa física"
          linhas={dados.tipos}
          vazio="—"
          mostrarUnidades={false}
          onClick={(v) => alternar('tipo', v === 'Pessoa física' ? 'pf' : 'pj')}
          ativo={filtros.tipo ? valorFiltro('tipo', filtros.tipo) : ''}
        />
        <Ranking icon={Wallet} titulo="Forma de pagamento" linhas={dados.pagamentos} vazio="—" mostrarUnidades={false} onClick={(v) => alternar('pagamento', v)} ativo={filtros.pagamento} />
      </div>

      {/* ---- nota a nota */}
      <section className={`${card} overflow-hidden`}>
        <div className="px-5 sm:px-6 py-4 border-b border-black/5 flex flex-wrap items-center gap-3">
          <div className="mr-auto">
            <h3 className="text-[15px] font-bold text-brand-950">Notas · {nomePeriodo(de, ate)}</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {numero(dados.notas_total)} nota{dados.notas_total !== 1 ? 's' : ''}, da mais recente para a mais antiga
              {dados.notas_total > dados.notas.length ? ` (mostrando as ${dados.notas.length} mais recentes)` : ''}.
            </p>
          </div>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="cliente, nº ou produto"
              className="border-2 border-slate-200 rounded-xl pl-8 pr-3 py-1.5 text-sm font-medium outline-none focus:border-brand-500 bg-white"
            />
          </div>
        </div>
        {!notasVisiveis.length ? (
          <p className="px-6 py-8 text-sm text-slate-500 text-center">Nenhuma nota.</p>
        ) : (
          <div className="divide-y divide-black/5">
            {notasVisiveis.slice(0, verNotas).map((n) => (
              <div key={n.id} className="px-5 sm:px-6 py-3 text-sm">
                <div className="flex items-center gap-3">
                  <span className="font-extrabold text-brand-600 text-xs w-14 shrink-0">{n.numero}/{n.serie}</span>
                  <span className="text-[11px] font-bold text-slate-400 w-14 shrink-0">{dataBR(n.dh_emissao)}</span>
                  <span className="flex-1 min-w-0 truncate font-bold text-brand-950">{n.cliente}</span>
                  <span className="hidden sm:inline text-[11px] font-semibold text-slate-400 shrink-0">{n.pagamento}</span>
                  <span className="font-extrabold text-brand-700 text-xs w-24 text-right shrink-0" title={n.valor !== n.valor_nota ? `Nota inteira: ${brl(n.valor_nota)}` : undefined}>
                    {brl(n.valor)}
                  </span>
                </div>
                <div className="mt-1 sm:pl-[8.5rem] flex flex-wrap gap-x-3 gap-y-0.5">
                  {n.itens.map((i, k) => (
                    <span key={k} className={`text-[11px] ${i.conta ? 'text-slate-500' : 'text-slate-300 line-through'}`}>
                      <span className="font-bold">{numero(i.quantidade)}×</span> {i.descricao}
                    </span>
                  ))}
                </div>
              </div>
            ))}
            {notasVisiveis.length > verNotas && (
              <button onClick={() => setVerNotas((v) => v + 50)} className="w-full px-6 py-3 text-xs font-bold text-brand-700 hover:bg-brand-50/50">
                Mostrar mais ({notasVisiveis.length - verNotas} restantes)
              </button>
            )}
          </div>
        )}
      </section>
      </div>
    </div>
  );
}

function ClientesLista({ clientes, total, ativo, onClick }) {
  const [todos, setTodos] = useState(false);
  const lista = todos ? clientes.slice(0, 100) : clientes.slice(0, 10);
  const caixa = useRef(null);
  useReordenar(caixa, clientes);
  return (
    <div ref={caixa} className="relative divide-y divide-black/5 border-t border-black/5">
      {lista.map((c, i) => (
        <button
          key={c.chave}
          data-linha={c.chave}
          onClick={() => onClick(c.nome)}
          className={`w-full px-5 sm:px-6 py-2.5 flex items-center gap-3 text-sm text-left hover:bg-brand-50/60 ${ativo === c.nome ? 'bg-brand-50' : ''}`}
        >
          <span className="w-5 text-[11px] font-extrabold text-slate-300 shrink-0">{i + 1}</span>
          <div className="flex-1 min-w-0">
            <div className="truncate font-bold text-brand-950">
              {c.nome}
              {c.novo && <span className="ml-1.5 selo ambar">novo</span>}
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {fmtDoc(c.documento)} · {c.notas} nota{c.notas !== 1 ? 's' : ''} · última {dm(c.ultima)}
            </div>
          </div>
          <span className="text-[11px] font-bold text-slate-400 w-9 text-right shrink-0">{total ? Math.round((c.total / total) * 100) : 0}%</span>
          <span className="font-extrabold text-brand-700 text-xs w-24 text-right shrink-0">{brl(c.total)}</span>
        </button>
      ))}
      {clientes.length > 10 && (
        <button onClick={() => setTodos((v) => !v)} className="w-full px-6 py-2.5 text-xs font-bold text-brand-700 hover:bg-brand-50/50 text-left">
          {todos ? 'Mostrar menos' : `Ver mais (${Math.min(100, clientes.length)})`}
        </button>
      )}
    </div>
  );
}

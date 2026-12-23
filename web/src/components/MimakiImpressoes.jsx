// Histórico da Mimaki: o que está saindo agora, o que já foi impresso e a tela de "terminou".
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clock, Copy, ImageOff, LoaderCircle, Printer, Search, TriangleAlert, User, X } from 'lucide-react';
import { impressoesApi } from '../api';
import { MESA, PADRAO } from '../mimakiMesa';
import { falta } from '../mimakiTempo';
import Contador from './Contador';

const FUSO = { timeZone: 'America/Sao_Paulo' };
const bloco = 'bg-white rounded-3xl border border-black/5 shadow-sm';
const botao = 'inline-flex items-center justify-center gap-2 min-h-11 px-5 rounded-full text-sm font-bold transition-colors disabled:opacity-50';
const cheio = `${botao} bg-brand-600 text-white hover:bg-brand-700`;
const vazado = `${botao} border border-black/10 text-brand-950 hover:bg-black/[0.04]`;

const mm = (n) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const plural = (n, um, varios) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
const semExtensao = (nome) => nome.replace(/\.(eps|pdf)$/i, '');
const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { ...FUSO, hour: '2-digit', minute: '2-digit' });
const chaveDia = (d) => new Date(d).toLocaleDateString('en-CA', FUSO);
function nomeDia(iso) {
  const dia = chaveDia(iso);
  if (dia === chaveDia(Date.now())) return 'Hoje';
  if (dia === chaveDia(Date.now() - 86400000)) return 'Ontem';
  const t = new Date(iso).toLocaleDateString('pt-BR', { ...FUSO, weekday: 'long', day: 'numeric', month: 'long' });
  return t[0].toUpperCase() + t.slice(1);
}
export function duracao(s) {
  if (s < 60) return `${s} s`;
  const min = Math.round(s / 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

const SITUACAO = {
  terminou: { texto: 'Impressa', cor: '#1baf7a' },
  imprimindo: { texto: 'Imprimindo', cor: '#2a78d6' },
  falhou: { texto: 'Não saiu', cor: '#d2493e' },
  incerta: { texto: 'Sem confirmação', cor: '#c4a22c' }
};

function Selo({ situacao }) {
  const s = SITUACAO[situacao];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
      <span className={`w-2 h-2 rounded-full ${situacao === 'imprimindo' ? 'animate-pulse' : ''}`} style={{ backgroundColor: s.cor }} />
      {s.texto}
    </span>
  );
}

function Foto({ src, nome, className = '' }) {
  return src
    ? <img src={src} alt={nome} draggable="false" className={`max-w-full max-h-full object-contain shadow-md ${className}`} />
    : <ImageOff size={24} className="text-slate-400" aria-label="Sem imagem" />;
}

function useEsc(fechar) {
  useEffect(() => {
    const f = (e) => e.key === 'Escape' && fechar();
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [fechar]);
}

// Quando acaba: a peça sai da máquina e o tique se desenha.
export function Terminou({ impressao: i, onVer, onFechar }) {
  const foco = useRef(null);
  useEffect(() => foco.current?.focus(), []);
  useEsc(onFechar);
  return createPortal(
    <div className="fixed inset-0 bg-brand-950/60 z-40 flex items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && onFechar()}>
      <div role="dialog" aria-modal="true" aria-label="Impressão terminada" className="bg-white rounded-[1.75rem] shadow-2xl w-full max-w-sm overflow-hidden animate-fade-up">
        <div className="mimaki-saida" aria-hidden="true">
          <div className="fenda" />
          <div className="folha"><Foto src={i.miniatura} nome="" /></div>
          {['#00a3dc', '#dd2a83', '#f2cd13', '#1baf7a', '#00a3dc', '#dd2a83', '#f2cd13', '#1baf7a'].map((cor, n) => (
            <span key={n} className="gota" style={{ backgroundColor: cor, '--n': n }} />
          ))}
        </div>
        <div className="px-7 pb-7 text-center">
          <svg viewBox="0 0 48 48" className="mimaki-tique w-14 h-14 mx-auto -mt-7 relative" aria-hidden="true">
            <circle cx="24" cy="24" r="22" fill="#1baf7a" />
            <path d="M15 24.5l6.5 6.5L34 18" pathLength="1" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <h2 className="mt-4 text-2xl font-extrabold tracking-tight text-brand-950">Terminou!</h2>
          <p className="mt-1 text-sm text-slate-500 truncate" title={i.nome}>{semExtensao(i.nome)}</p>
          <p className="mt-3 text-sm text-slate-600">
            {plural(i.copias, 'peça', 'peças')} de {mm(i.largura)} × {mm(i.altura)} mm{i.duracao != null && ` em ${duracao(i.duracao)}`}
          </p>
          <div className="mt-6 grid grid-cols-2 gap-2">
            <button ref={foco} onClick={onFechar} className={vazado}>Fechar</button>
            <button onClick={onVer} className={cheio}>Ver histórico</button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

// Onde cada peça ficou na mesa. O zero é o canto direito de baixo.
function NaMesa({ i }) {
  const aj = { ...PADRAO, ...i.ajustes };
  const pecas = [];
  for (let c = 0; c < aj.colunas; c++) {
    for (let l = 0; l < aj.linhas; l++) {
      pecas.push({ x: MESA.l - aj.x - (c + 1) * i.largura - c * aj.entreX, y: MESA.a - aj.y - (l + 1) * i.altura - l * aj.entreY });
    }
  }
  return (
    <svg viewBox={`-2 -2 ${MESA.l + 4} ${MESA.a + 4}`} className="w-full max-h-72" role="img" aria-label="Posição na mesa">
      <rect width={MESA.l} height={MESA.a} rx="8" fill="var(--color-slate-100)" stroke="var(--color-slate-300)" strokeWidth="1.5" />
      {pecas.slice(0, 600).map((p, n) => (
        <g key={n} className="mimaki-pousa" style={{ animationDelay: `${Math.min(n * 25, 500)}ms` }}>
          <rect x={p.x} y={p.y} width={i.largura} height={i.altura} fill="#fff" stroke="var(--color-slate-400)" strokeWidth="1" />
          {i.miniatura && <image href={i.miniatura} x={p.x} y={p.y} width={i.largura} height={i.altura} preserveAspectRatio="none" />}
        </g>
      ))}
    </svg>
  );
}

function Detalhe({ i, onFechar }) {
  const foco = useRef(null);
  useEffect(() => foco.current?.focus(), []);
  useEsc(onFechar);
  const aj = { ...PADRAO, ...i.ajustes };
  const pct = (v) => `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
  const linhas = [
    ['Quando', `${nomeDia(i.inicio)}, ${hora(i.inicio)}`],
    ['Quem', i.usuario],
    ['Tempo', i.duracao != null && duracao(i.duracao)],
    ['Peça', `${mm(i.largura)} × ${mm(i.altura)} mm`],
    ['Peças', aj.colunas * aj.linhas > 1 ? `${i.copias} (${aj.colunas} × ${aj.linhas})` : i.copias],
    ['Posição', `${mm(aj.x)} × ${mm(aj.y)} mm`],
    ['Escala', (aj.escalaX !== 1 || aj.escalaY !== 1) && (aj.escalaX === aj.escalaY ? pct(aj.escalaX) : `${pct(aj.escalaX)} × ${pct(aj.escalaY)}`)],
    ['Giro', aj.giro > 0 && `${aj.giro}°`],
    ['Espelho', aj.espelho > 0 && 'Sim'],
    ['Corte', aj.corteCima + aj.corteBaixo + aj.corteEsq + aj.corteDir > 0 && 'Sim']
  ].filter(([, v]) => v);
  return createPortal(
    <div className="fixed inset-0 bg-brand-950/60 z-40 flex items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && onFechar()}>
      <div role="dialog" aria-modal="true" aria-label={`Impressão ${i.nome}`} className="bg-white rounded-[1.75rem] shadow-2xl w-full max-w-2xl max-h-full overflow-y-auto p-6 sm:p-7 animate-fade-up">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-xl font-extrabold tracking-tight text-brand-950 break-words">{semExtensao(i.nome)}</h2>
            <div className="mt-1"><Selo situacao={i.situacao} /></div>
          </div>
          <button ref={foco} onClick={onFechar} aria-label="Fechar" className="shrink-0 w-10 h-10 rounded-full grid place-items-center border border-black/10 text-brand-950 hover:bg-black/[0.04]"><X size={16} /></button>
        </div>
        {i.situacao === 'falhou' && i.erro && (
          <p className="mt-4 flex gap-2 text-sm text-slate-600"><TriangleAlert size={16} className="shrink-0 mt-0.5 text-brand-950" /> {i.erro}</p>
        )}
        {i.situacao === 'incerta' && <p className="mt-4 text-sm text-slate-600">A tela da Mimaki foi fechada antes do fim, então o sistema não viu se terminou.</p>}
        <div className="mt-6 grid gap-6 sm:grid-cols-2 items-center">
          <NaMesa i={i} />
          <dl className="divide-y divide-black/5">
            {linhas.map(([r, v]) => (
              <div key={r} className="flex justify-between gap-4 py-2.5 text-sm">
                <dt className="text-slate-500">{r}</dt>
                <dd className="text-right text-brand-950 tabular-nums min-w-0 break-words">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>,
    document.body
  );
}

// A impressão que está saindo neste computador.
function Agora({ i, fase, progresso, restante }) {
  const imprimindo = fase === 'imprimindo';
  const p = imprimindo ? Math.round(progresso * 100) : 0;
  return (
    <section className="ink rounded-3xl border p-5 sm:p-6 mb-4 flex items-center gap-5 animate-fade-up" aria-label="Imprimindo agora">
      <div className="mimaki-agora relative w-24 h-24 sm:w-28 sm:h-28 shrink-0 rounded-2xl flex items-center justify-center p-3 overflow-hidden" style={{ backgroundColor: '#fff' }}>
        <Foto src={i.miniatura} nome="" className="shadow-none" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-slate-500">{imprimindo ? 'Imprimindo agora' : 'Enviando para a máquina'}</p>
        <p className="mt-0.5 text-lg font-extrabold text-brand-950 truncate" title={i.nome}>{semExtensao(i.nome)}</p>
        <div className="mt-4 h-2 rounded-full overflow-hidden bg-black/10" role="progressbar" aria-label="Andamento" aria-valuenow={p} aria-valuemin="0" aria-valuemax="100">
          <div className="h-full rounded-full bg-brand-600 transition-[width] duration-700" style={{ width: `${p}%` }} />
        </div>
        <p className="mt-2 flex justify-between gap-3 text-xs text-slate-600 tabular-nums">
          <span>{plural(i.copias, 'peça', 'peças')}{imprimindo && restante !== null && ` · ${falta(restante)}`}</span>
          <span>{p}%</span>
        </p>
      </div>
    </section>
  );
}

function Cartao({ i, n, onAbrir }) {
  return (
    <button
      onClick={onAbrir}
      style={{ animationDelay: `${Math.min(n * 35, 400)}ms` }}
      className={`mimaki-cartao ${bloco} text-left overflow-hidden animate-fade-up`}
    >
      <span className="relative block h-40 bg-slate-100">
        <span className="foto absolute inset-5 flex items-center justify-center"><Foto src={i.miniatura} nome={i.nome} /></span>
        {i.copias > 1 && (
          <span className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-full bg-brand-600 text-white px-2.5 py-1 text-xs tabular-nums"><Copy size={12} /> {i.copias}</span>
        )}
      </span>
      <span className="block p-4">
        <span className="block text-sm font-extrabold text-brand-950 truncate" title={i.nome}>{semExtensao(i.nome)}</span>
        <span className="mt-1 flex items-center justify-between gap-2">
          <Selo situacao={i.situacao} />
          <span className="text-xs text-slate-500 tabular-nums">{hora(i.inicio)}</span>
        </span>
        <span className="mt-3 pt-3 border-t border-black/5 flex items-center justify-between gap-2 text-xs text-slate-500 min-w-0">
          <span className="tabular-nums whitespace-nowrap">{mm(i.largura)} × {mm(i.altura)}</span>
          {i.duracao != null
            ? <span className="inline-flex items-center gap-1 whitespace-nowrap"><Clock size={12} /> {duracao(i.duracao)}</span>
            : i.usuario && <span className="inline-flex items-center gap-1 min-w-0"><User size={12} className="shrink-0" /> <span className="truncate">{i.usuario}</span></span>}
        </span>
      </span>
    </button>
  );
}

export default function MimakiImpressoes({ historico, trabalho, restante, onImprimir, onAuthError }) {
  const { atual, versao } = historico;
  const [busca, setBusca] = useState('');
  const [dados, setDados] = useState(null); // { itens, mais, resumo }
  const [erro, setErro] = useState('');
  const [buscandoMais, setBuscandoMais] = useState(false);
  const [aberta, setAberta] = useState(null);
  const pedido = useRef(0);

  const tentar = useRef(null);
  tentar.current = async (antes) => {
    const vez = ++pedido.current;
    try {
      const r = await impressoesApi.listar({ antes, busca: busca.trim() });
      if (vez !== pedido.current) return; // já pediram outra coisa
      setDados((d) => (antes && d ? { ...r, itens: [...d.itens, ...r.itens] } : r));
      setErro('');
    } catch (err) {
      if (vez === pedido.current && !onAuthError(err)) setErro(err.message);
    }
  };
  useEffect(() => {
    const t = setTimeout(() => tentar.current(), busca ? 300 : 0);
    return () => clearTimeout(t);
  }, [busca, versao]);
  // Impressão saindo em outro computador: confere de vez em quando até acabar.
  const emOutro = dados?.itens.some((i) => i.situacao === 'imprimindo' && i.id !== atual?.id);
  useEffect(() => {
    if (!emOutro) return undefined;
    const t = setInterval(() => { if (!document.hidden) tentar.current(); }, 15000);
    return () => clearInterval(t);
  }, [emOutro]);

  const itens = (dados?.itens || []).filter((i) => i.id !== atual?.id);
  const dias = [];
  itens.forEach((i, n) => {
    const chave = chaveDia(i.inicio);
    if (dias.at(-1)?.chave !== chave) dias.push({ chave, nome: nomeDia(i.inicio), itens: [] });
    dias.at(-1).itens.push({ i, n: n % 24 });
  });
  const vazio = dados && !itens.length && !atual;

  return (
    <div className="animate-fade-up">
      {atual && <Agora i={atual} fase={trabalho?.fase} progresso={trabalho?.progresso || 0} restante={restante} />}
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        {[['hoje', 'Hoje'], ['semana', 'Últimos 7 dias'], ['mes', 'Este mês']].map(([k, t]) => {
          const r = dados?.resumo[k] || { pecas: 0, impressoes: 0 };
          return (
            <div key={k} className={`${bloco} p-4 sm:p-5 min-w-0`}>
              <p className="text-xs text-slate-500 truncate">{t}</p>
              <p className="mt-1 text-3xl sm:text-4xl font-medium tracking-tight text-brand-950 tabular-nums"><Contador n={r.pecas} texto={r.pecas.toLocaleString('pt-BR')} /></p>
              <p className="mt-1 text-xs text-slate-500">{r.pecas === 1 ? 'peça' : 'peças'} em {plural(r.impressoes, 'impressão', 'impressões')}</p>
            </div>
          );
        })}
      </div>

      {(itens.length > 0 || busca) && (
        <label className="relative block mt-6 max-w-sm">
          <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            aria-label="Buscar impressão"
            placeholder="Buscar pelo nome da arte"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="w-full h-11 rounded-full border border-black/10 bg-white pl-11 pr-4 text-sm text-brand-950"
          />
        </label>
      )}

      {!dados && !erro && <p className="mt-10 flex items-center justify-center gap-3 text-sm text-slate-500" role="status"><LoaderCircle size={18} className="animate-spin" /> Carregando…</p>}
      {erro && (
        <div className={`${bloco} mt-6 p-5 flex flex-wrap items-center justify-between gap-3`}>
          <p className="text-sm text-slate-600">{erro}</p>
          <button onClick={() => tentar.current()} className={vazado}>Tentar de novo</button>
        </div>
      )}
      {vazio && (busca ? (
        <p className="mt-10 text-center text-sm text-slate-500">Nenhuma impressão com esse nome.</p>
      ) : (
        <div className={`${bloco} mt-4 py-16 px-6 text-center`}>
          <span className="orb mx-auto"><Printer size={18} strokeWidth={1.7} /></span>
          <h2 className="mt-5 text-xl font-extrabold tracking-tight text-brand-950">Nada impresso ainda</h2>
          <p className="mt-2 text-sm text-slate-500">A partir de agora, cada impressão feita por aqui aparece nesta tela.</p>
          <button onClick={onImprimir} className={`${cheio} mt-6`}>Imprimir uma arte</button>
        </div>
      ))}

      {dias.map((d) => (
        <section key={d.chave} className="mt-7" aria-label={d.nome}>
          <h2 className="mb-3 text-sm font-extrabold text-brand-950">{d.nome}</h2>
          <div className="grid gap-3 sm:gap-4 grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            {d.itens.map(({ i, n }) => <Cartao key={i.id} i={i} n={n} onAbrir={() => setAberta(i)} />)}
          </div>
        </section>
      ))}
      {dados?.mais && (
        <div className="mt-8 text-center">
          <button
            disabled={buscandoMais}
            onClick={async () => { setBuscandoMais(true); await tentar.current(dados.itens.at(-1).inicio); setBuscandoMais(false); }}
            className={vazado}
          >
            {buscandoMais && <LoaderCircle size={16} className="animate-spin" />} Ver mais antigas
          </button>
        </div>
      )}
      {aberta && <Detalhe i={aberta} onFechar={() => setAberta(null)} />}
    </div>
  );
}

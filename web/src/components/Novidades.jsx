import React, { useCallback, useState } from 'react';
import { Archive, ArrowRight, Bot, CalendarDays, ChevronDown, CircleAlert, CircleDollarSign, Layers, MessageCircle, MessageSquareText, MousePointerClick, Plus, ReceiptText, Trash2 } from 'lucide-react';
import { api } from '../api';
import { COLUMNS } from '../constants';
import { irPara } from '../rota';
import { haQuanto } from '../ui';
import { usePolling } from '../usePolling';

const ICONES = { criados: Plus, pagos: CircleDollarSign, remarcados: CalendarDays, arquivados: Archive, excluido: Trash2, recado: MessageSquareText, avisos: MessageCircle, notas: ReceiptText, hermes: Bot, placas: Layers, leads: MousePointerClick, etapa: ArrowRight };
const VISTO = 'classul_novidades';
const quantas = () => (window.innerWidth >= 1536 ? 6 : 4); // duas fileiras

// "ontem, 18h12"; hoje só a hora; mais longe, a data.
function quandoFoi(iso) {
  const d = new Date(iso);
  const dia = (x) => x.toLocaleDateString('sv-SE');
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
  if (dia(d) === dia(new Date())) return hora;
  if (dia(d) === dia(new Date(Date.now() - 864e5))) return `ontem, ${hora}`;
  return `${d.toLocaleDateString('pt-BR', { weekday: 'long' }).split('-')[0]}, ${hora}`;
}

function Linha({ l, onAbrir }) {
  const [aberta, setAberta] = useState(false);
  const tipo = l.id.split('-')[0];
  const Icone = l.tom === 'erro' ? CircleAlert : ICONES[tipo] || ArrowRight;
  const varios = l.pedidos?.length > 1;
  const agir = varios ? () => setAberta(!aberta) : l.pedidos ? () => onAbrir(l.pedidos[0]) : l.ir ? () => irPara(l.ir) : null;
  const Corpo = agir ? 'button' : 'div';
  const etapa = l.etapa && COLUMNS.find((c) => c.id === l.etapa);
  return (
    <li>
      <Corpo {...(agir && { type: 'button', onClick: agir, 'aria-expanded': varios ? aberta : undefined })} className={`w-full flex items-start gap-3 rounded-2xl px-3 py-2.5 text-left ${agir ? 'hover:bg-black/[0.035] transition-colors' : ''}`}>
        <span className={`relative mt-0.5 shrink-0 w-7 h-7 rounded-full flex items-center justify-center ${l.tom === 'erro' ? 'bg-flame-50 text-flame-600' : 'bg-slate-100 text-slate-600'}`}>
          <Icone size={14} strokeWidth={1.9} />
          {etapa && <i className={`absolute -right-0.5 -bottom-0.5 w-2.5 h-2.5 rounded-full border-2 border-white ${etapa.color}`} />}
        </span>
        <span className="flex-1 min-w-0">
          <span className={`block text-[14px] leading-snug ${l.tom === 'erro' ? 'text-flame-600' : 'text-brand-950'}`}>{l.titulo}</span>
          {l.sub && <span className="block mt-0.5 text-xs leading-snug text-slate-500 line-clamp-2 [overflow-wrap:anywhere]">{l.sub}</span>}
        </span>
        <span className="shrink-0 mt-0.5 flex items-center gap-1 text-[11px] text-slate-500 tabular-nums">
          {l.quando && haQuanto(l.quando)}
          {varios && <ChevronDown size={14} className={`transition-transform ${aberta ? 'rotate-180' : ''}`} />}
        </span>
      </Corpo>
      {aberta && (
        <div className="flex flex-wrap gap-1.5 pl-13 pr-3 pb-2.5">
          {l.pedidos.map((p) => <button key={p.id} onClick={() => onAbrir(p)} className="btn btn-claro btn-p">{p.nome}</button>)}
        </div>
      )}
    </li>
  );
}

// O que os outros fizeram desde o último "Ok, vi". Sem novidade, não ocupa espaço.
export default function Novidades({ onAbrir, onAuthError }) {
  const [dados, setDados] = useState(null);
  const [tudo, setTudo] = useState(false);
  const [saindo, setSaindo] = useState(false);

  const load = useCallback(async () => {
    try {
      const novo = await api.novidades(localStorage.getItem(VISTO) || '');
      setDados((antes) => (antes && JSON.stringify(antes.linhas) === JSON.stringify(novo.linhas) ? antes : novo));
    } catch (err) {
      onAuthError(err); // é um extra da tela: se falhar, o resto continua
    }
  }, [onAuthError]);
  usePolling(load, 60000);

  if (!dados?.linhas.length) return null;
  const { linhas, erros, desde, ate } = dados;
  const mostra = tudo ? linhas : linhas.slice(0, quantas());
  const vi = () => {
    localStorage.setItem(VISTO, ate);
    setSaindo(true);
    api.novidadesVistas(ate).catch(onAuthError);
    setTimeout(() => {
      setDados(null);
      setSaindo(false);
      setTudo(false);
    }, 320);
  };

  return (
    <div className={`dobra ${saindo ? 'fechada' : ''}`}>
      <div>
        <section className="cartao mb-4 animate-fade-up" aria-labelledby="novidades">
          <header className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-5 sm:pl-6 pr-3 pt-3">
            <h2 id="novidades" className="text-[17px] font-bold text-brand-950">{Date.now() - new Date(desde) > 36e5 ? 'Enquanto você esteve fora' : 'Novidades'}</h2>
            <p className="mr-auto text-[13px] text-slate-500">desde {quandoFoi(desde)}</p>
            {erros > 0 && <span className="selo vermelho">{erros} {erros === 1 ? 'falha' : 'falhas'}</span>}
            <button onClick={vi} className="btn btn-claro btn-p">Ok, vi</button>
          </header>
          <ul className="grid gap-x-2 px-2 sm:px-3 pt-1.5 pb-2.5 sm:grid-cols-2 2xl:grid-cols-3">
            {mostra.map((l) => <Linha key={l.id} l={l} onAbrir={onAbrir} />)}
          </ul>
          {linhas.length > quantas() && (
            <button onClick={() => setTudo(!tudo)} className="btn btn-nu btn-p ml-3 mb-3">{tudo ? 'Mostrar menos' : `Mostrar mais ${linhas.length - quantas()}`}</button>
          )}
        </section>
      </div>
    </div>
  );
}

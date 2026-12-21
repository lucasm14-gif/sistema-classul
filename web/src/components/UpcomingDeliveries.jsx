import React, { useMemo, useState } from 'react';
import { CalendarClock, ChevronDown } from 'lucide-react';
import { COLUMNS, describeDay, addDaysISO, todayISO, formatPickupTime } from '../constants';
import { atrasado, porEntrega, resumoProduto } from '../pedidos';

const ETAPA = Object.fromEntries(COLUMNS.map((c) => [c.id, c]));
const CHAVE = 'classul_entregas_aberto';

function Linha({ o, onOpen }) {
  return (
    <button onClick={() => onOpen(o)} className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-brand-50 transition-colors text-left">
      <span title={ETAPA[o.status]?.title} className={`w-2 h-2 rounded-full shrink-0 ${ETAPA[o.status]?.color || 'bg-slate-400'}`} />
      <span className="flex-1 min-w-0">
        <span className="block text-[13px] font-bold text-brand-950 truncate">{o.customer_name}</span>
        <span className="block text-[11px] font-medium text-slate-400 truncate">
          {[o.pickup_time && formatPickupTime(o.pickup_time), o.order_number, resumoProduto(o)].filter(Boolean).join(' · ')}
        </span>
      </span>
    </button>
  );
}

// Faixa abaixo do quadro: atrasados + entregas de hoje e dos próximos 3 dias.
// Fechada mostra só a contagem de cada dia, para o quadro ficar com a tela.
export default function UpcomingDeliveries({ orders, onOpen }) {
  const [aberto, setAberto] = useState(() => {
    const salvo = localStorage.getItem(CHAVE);
    return salvo ? salvo === '1' : window.innerHeight >= 1000 && window.innerWidth >= 1024;
  });
  const alternar = () => {
    localStorage.setItem(CHAVE, aberto ? '0' : '1');
    setAberto(!aberto);
  };

  const hoje = todayISO();
  const grupos = useMemo(() => {
    const pendentes = orders.filter((o) => o.status !== 'entregue' && !o.archived && o.due_date).sort(porEntrega);
    const atrasados = pendentes.filter(atrasado);
    const dias = [0, 1, 2, 3].map((n) => {
      const iso = addDaysISO(hoje, n);
      const { rel, weekday, dayMonth } = describeDay(iso);
      return { id: iso, titulo: rel || weekday, sub: rel ? `${weekday} ${dayMonth}` : dayMonth, itens: pendentes.filter((o) => o.due_date === iso) };
    });
    return atrasados.length ? [{ id: 'atrasados', titulo: 'Atrasados', sub: '', itens: atrasados, alerta: true }, ...dias] : dias;
  }, [orders, hoje]);

  return (
    <div className="px-4 sm:px-6 pb-4 shrink-0">
      <div className="ink border rounded-3xl overflow-hidden">
        <button onClick={alternar} aria-expanded={aberto} className="w-full flex items-center gap-x-4 gap-y-2 flex-wrap px-5 py-3.5 text-left">
          <span className="flex items-center gap-2 text-sm font-bold text-brand-950">
            <CalendarClock size={16} /> Próximas entregas
          </span>
          {!aberto && (
            <span className="order-last md:order-none w-full md:w-auto flex flex-wrap gap-x-4 gap-y-1">
              {grupos.map((g) => (
                <span key={g.id} className={`text-xs font-medium ${g.alerta ? 'text-flame-600' : g.itens.length ? 'text-slate-600' : 'text-slate-400'}`}>
                  {g.titulo} <b className="tabular-nums font-extrabold">{g.itens.length}</b>
                </span>
              ))}
            </span>
          )}
          <ChevronDown size={16} className={`ml-auto text-slate-500 transition-transform ${aberto ? '' : 'rotate-180'}`} />
        </button>

        {aberto && (
          <div className={`px-4 pb-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5 ${grupos.length > 4 ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
            {grupos.map((g) => (
              <div key={g.id} className={`rounded-2xl p-2 border ${g.alerta ? 'bg-flame-50 border-flame-100' : 'bg-black/[0.02] border-black/5'}`}>
                <div className="flex items-baseline gap-1.5 px-2 pt-1 pb-1">
                  <span className={`text-xs font-extrabold ${g.alerta ? 'text-flame-700' : 'text-brand-950'}`}>{g.titulo}</span>
                  <span className="text-[11px] font-medium text-slate-400">{g.sub}</span>
                  <span className="ml-auto text-[11px] font-bold text-slate-500 tabular-nums">{g.itens.length}</span>
                </div>
                {g.itens.length ? (
                  <div className="md:max-h-36 overflow-y-auto">
                    {g.itens.map((o) => (
                      <Linha key={o.id} o={o} onOpen={onOpen} />
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] font-medium text-slate-400 px-2 py-2">Sem entregas</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

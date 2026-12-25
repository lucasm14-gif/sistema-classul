import React, { useCallback, useState } from 'react';
import { usePolling } from '../usePolling';
import { MessageCircle } from 'lucide-react';
import { api } from '../api';
import { Abertura } from '../ui';
import { useToast } from './Toast';

function dayShort(iso) {
  const [y, m, d] = iso.split('-');
  return d && m ? `${d}/${m}` : iso;
}

function whenLabel(iso) {
  const d = new Date(iso);
  return d.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function RankRow({ label, count, max, capitalize }) {
  return (
    <div className="px-6 py-3 flex items-center gap-3 text-sm">
      <span className={`flex-1 min-w-0 truncate font-bold text-brand-950 ${capitalize ? 'capitalize' : ''}`}>
        {label}
      </span>
      <span className="w-24 h-2 rounded-full bg-brand-100 overflow-hidden shrink-0">
        <span className="block h-full bg-brand-500" style={{ width: `${(count / max) * 100}%` }} />
      </span>
      <span className="font-extrabold text-brand-700 text-xs w-8 text-right">{count}</span>
    </div>
  );
}

function ClicksChart({ series }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(...series.map((s) => s.count), 1);
  return (
    <div className="cartao p-6">
      <h3 className="text-[17px] font-bold text-brand-950 mb-1 ">Cliques por dia</h3>
      <p className="text-[13px] text-slate-500 mb-5">Últimos 30 dias</p>
      <div className="flex items-end gap-[3px] h-40">
        {series.map((s) => {
          const h = s.count > 0 ? Math.max(6, (s.count / max) * 100) : 3;
          const show = hover === s.day || (s.count === max && s.count > 0);
          return (
            <div
              key={s.day}
              onMouseEnter={() => setHover(s.day)}
              onMouseLeave={() => setHover(null)}
              title={`${dayShort(s.day)}: ${s.count} clique${s.count !== 1 ? 's' : ''}`}
              className="flex-1 flex flex-col items-center justify-end gap-1 h-full group cursor-default"
            >
              {show && <span className="text-[10px] font-extrabold text-brand-950">{s.count}</span>}
              <div
                style={{ height: `${h}%` }}
                className={`w-full rounded-t transition-all ${
                  s.count === 0 ? 'bg-black/[0.06]' : 'bg-brand-400 group-hover:bg-brand-600'
                }`}
              />
            </div>
          );
        })}
      </div>
      <div className="flex justify-between text-[10px] font-bold text-slate-400 mt-2">
        <span>{series.length ? dayShort(series[0].day) : ''}</span>
        <span>Hoje</span>
      </div>
    </div>
  );
}

export default function Leads({ onAuthError }) {
  const [data, setData] = useState(null);
  const toast = useToast();

  const load = useCallback(
    async ({ silent } = {}) => {
      try {
        setData(await api.getLeads());
      } catch (err) {
        // Em atualização automática, não incomoda com toast de erro.
        if (!onAuthError(err) && !silent) toast(err.message, 'error');
      }
    },
    [onAuthError, toast]
  );

  usePolling(load);

  if (!data) return <p className="p-6 text-sm text-slate-500">Carregando…</p>;

  const maxPage = Math.max(...data.top_pages.map((p) => p.count), 1);
  const sources = data.top_sources || [];
  const maxSource = Math.max(...sources.map((s) => s.count), 1);

  return (
    <div className="px-3 md:px-6 pb-8 space-y-4">
      <Abertura>Cliques nos botões de WhatsApp do site classul.com.br. Atualiza sozinho.</Abertura>

      <section className="cartao grid grid-cols-2 sm:grid-cols-4 overflow-hidden" aria-label="Cliques">
        {[['Hoje', data.today], ['Últimos 7 dias', data.last7], ['Últimos 30 dias', data.last30], ['Desde o início', data.total]].map(([nome, n]) => (
          <div key={nome} className="px-5 sm:px-6 py-5 border-black/5 [&:not(:last-child)]:border-r max-sm:[&:nth-child(2)]:border-r-0 max-sm:[&:nth-child(-n+2)]:border-b">
            <p className="text-[13px] text-slate-500">{nome}</p>
            <p className="mt-1.5 text-3xl leading-none tabular-nums text-brand-950">{n}</p>
          </div>
        ))}
      </section>

      <ClicksChart series={data.series} />

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="cartao overflow-hidden">
          <div className="px-6 py-4 border-b border-black/5">
            <h3 className="text-[15px] font-bold text-brand-950">Origem / campanha</h3>
          </div>
          {sources.length === 0 ? (
            <p className="px-6 py-8 text-sm text-slate-500 text-center">Sem cliques ainda.</p>
          ) : (
            <div className="divide-y divide-black/5">
              {sources.map((s) => (
                <RankRow key={s.source} label={s.source} count={s.count} max={maxSource} />
              ))}
            </div>
          )}
        </section>

        <section className="cartao overflow-hidden">
          <div className="px-6 py-4 border-b border-black/5">
            <h3 className="text-[15px] font-bold text-brand-950">De onde vieram</h3>
          </div>
          {data.top_pages.length === 0 ? (
            <p className="px-6 py-8 text-sm text-slate-500 text-center">Sem cliques ainda.</p>
          ) : (
            <div className="divide-y divide-black/5">
              {data.top_pages.map((p) => (
                <RankRow key={p.page} label={p.page_label} count={p.count} max={maxPage} capitalize />
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="cartao overflow-hidden">
        <div className="px-6 py-4 border-b border-black/5">
          <h3 className="text-[15px] font-bold text-brand-950">Últimos cliques</h3>
        </div>
        {data.recent.length === 0 ? (
          <p className="px-6 py-8 text-sm text-slate-500 text-center">Sem cliques ainda.</p>
        ) : (
          <div className="divide-y divide-black/5">
            {data.recent.map((r, i) => (
              <div key={i} className="px-6 py-3 flex items-center gap-3 text-sm">
                <MessageCircle size={14} className="text-brand-500 shrink-0" />
                <span className="flex-1 min-w-0 truncate font-bold text-brand-950 capitalize">{r.page_label}</span>
                {r.source && r.source !== 'Direto' && (
                  <span className="hidden sm:inline text-[10px] font-extrabold text-brand-700 bg-brand-50 px-2 py-0.5 rounded-full truncate max-w-[9rem]">
                    {r.source}
                  </span>
                )}
                <span className="text-[13px] text-slate-500 shrink-0">{whenLabel(r.created_at)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {data.total === 0 && (
        <p className="text-center text-[13px] text-slate-500 pt-2">
          Assim que alguém clicar no WhatsApp do site, aparece aqui.
        </p>
      )}
    </div>
  );
}

import React, { useMemo, useState } from 'react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { distribuir, fimDeSemana, mesCurto, segundaDe, semanasDe, tituloDoPeriodo } from '../agenda';
import { etapaDe } from '../acoesPedido';
import { COLUMNS, addDaysISO, describeDay, formatPickupTime, todayISO } from '../constants';
import { prazo, resumoProduto } from '../pedidos';
import { BotaoMenu } from './MenuPedido';

const SEMANAS = 4;
const NOMES = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sáb', 'dom'];
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function Ficha({ o, bandeja, estreito, arrastando }) {
  const entregue = o.status === 'entregue';
  return (
    <span className={`agenda-ficha ${arrastando ? 'pega' : ''} ${entregue ? 'feita' : ''}`}>
      {entregue ? <Check size={12} strokeWidth={2.4} className="shrink-0 text-verde-600" /> : <i className={`w-2 h-2 rounded-full shrink-0 ${etapaDe(o.status)?.color}`} />}
      <span className="min-w-0 flex-1">
        <span className={bandeja ? 'block truncate' : 'line-clamp-2 break-words [hyphens:auto]'}>{o.customer_name}</span>
        {bandeja && <span className={`block truncate text-[11px] ${bandeja === 'atrasados' ? 'text-flame-600' : 'text-slate-500'}`}>{bandeja === 'atrasados' ? prazo(o)?.texto : resumoProduto(o) || 'Sem produto'}</span>}
      </span>
      {!bandeja && !estreito && o.pickup_time && <span className="shrink-0 font-mono text-[10.5px] text-slate-500">{formatPickupTime(o.pickup_time)}</span>}
    </span>
  );
}

function Lista({ id, pedidos, bandeja, estreito, travado, menu, onAbrir, className }) {
  return (
    <Droppable droppableId={id} isDropDisabled={travado}>
      {(prov, snap) => (
        <div ref={prov.innerRef} {...prov.droppableProps} className={`${className} ${snap.isDraggingOver ? 'agenda-alvo' : ''}`}>
          {pedidos.map((o, i) => (
            <Draggable key={o.id} draggableId={String(o.id)} index={i} isDragDisabled={o.status === 'entregue'}>
              {(p, s) => (
                <div
                  ref={p.innerRef}
                  {...p.draggableProps}
                  {...p.dragHandleProps}
                  title={[o.order_number, o.customer_name, resumoProduto(o), etapaDe(o.status)?.title].filter(Boolean).join(' · ')}
                  onClick={() => onAbrir(o)}
                  onContextMenu={menu.noPedido(o)}
                  onKeyDown={(e) => e.key === 'Enter' && onAbrir(o)}
                  className="pb-1 rounded-xl"
                >
                  <Ficha o={o} bandeja={bandeja} estreito={estreito} arrastando={s.isDragging} />
                </div>
              )}
            </Draggable>
          ))}
          {prov.placeholder}
        </div>
      )}
    </Droppable>
  );
}

// Entregas em quatro semanas. Arrastar um pedido para outro dia muda a data de entrega.
export default function AgendaPedidos({ pedidos, celular, menu, onAbrir, onNovo, onRemarcar, onArrastar }) {
  const hoje = todayISO();
  const [salto, setSalto] = useState(0); // semanas a partir da atual
  const [indo, setIndo] = useState({}); // id → data nova, enquanto grava
  const inicio = addDaysISO(segundaDe(hoje), salto * 7);
  const semanas = semanasDe(inicio, celular ? 1 : SEMANAS);
  const fim = semanas.at(-1)[6];
  const { dias, atrasados, semData } = useMemo(
    () => distribuir(pedidos.map((o) => (o.id in indo ? { ...o, due_date: indo[o.id] || null } : o))),
    [pedidos, indo]
  );
  const doDia = (iso) => dias.get(iso) || [];
  const noPeriodo = semanas.flat().reduce((s, iso) => s + doDia(iso).filter((o) => o.status !== 'entregue').length, 0);
  const maior = Math.max(3, ...semanas.flat().map((iso) => doDia(iso).length));

  const soltar = async ({ draggableId, source, destination }) => {
    onArrastar(false);
    if (!destination || destination.droppableId === source.droppableId) return;
    const o = pedidos.find((x) => x.id === Number(draggableId));
    if (!o) return;
    const data = destination.droppableId === 'sem-data' ? '' : destination.droppableId;
    setIndo((m) => ({ ...m, [o.id]: data }));
    await onRemarcar(o, data);
    setIndo(({ [o.id]: _, ...resto }) => resto);
  };

  const barra = (
    <div className="shrink-0 flex flex-wrap items-center gap-x-3 gap-y-2 px-1 pb-3">
      <div className="flex items-center">
        <button onClick={() => setSalto(salto - 1)} aria-label="Semana anterior" className="btn-icone -ml-2.5"><ChevronLeft size={18} /></button>
        <button onClick={() => setSalto(salto + 1)} aria-label="Próxima semana" className="btn-icone"><ChevronRight size={18} /></button>
      </div>
      <h2 className="text-[17px] text-brand-950">{celular ? `${Number(inicio.slice(8))}${mesCurto(inicio) === mesCurto(fim) ? '' : ` de ${mesCurto(inicio)}`} a ${Number(fim.slice(8))} de ${mesCurto(fim)}` : tituloDoPeriodo(inicio, fim)}</h2>
      {salto !== 0 && <button onClick={() => setSalto(0)} className="btn btn-claro btn-p">Hoje</button>}
      <p className="ml-auto text-[13px] text-slate-500 tabular-nums">{noPeriodo ? plural(noPeriodo, 'entrega', 'entregas') : 'Nada marcado'}{celular ? '' : ' em 4 semanas'}</p>
      {!celular && (
        <p className="w-full lg:w-auto flex gap-3.5 text-xs text-slate-500" aria-label="Cores das etapas">
          {COLUMNS.slice(0, 3).map((c) => <span key={c.id} className="flex items-center gap-1.5"><i className={`w-2 h-2 rounded-full ${c.color}`} /> {c.title}</span>)}
        </p>
      )}
    </div>
  );

  if (celular) {
    const linha = (o, bandeja) => (
      <li key={o.id} className="flex items-center" onContextMenu={menu.noPedido(o)}>
        <button onClick={() => onAbrir(o)} className="flex-1 min-w-0 min-h-12 flex items-center gap-2.5 text-left py-1.5">
          <i className={`w-2 h-2 rounded-full shrink-0 ${etapaDe(o.status)?.color}`} />
          <span className="min-w-0">
            <span className={`block truncate text-[15px] font-bold ${o.status === 'entregue' ? 'text-slate-500' : 'text-brand-950'}`}>{o.customer_name}</span>
            <span className="block truncate text-xs text-slate-500">{[bandeja === 'atrasados' && prazo(o)?.texto, o.pickup_time && !bandeja && formatPickupTime(o.pickup_time), resumoProduto(o), etapaDe(o.status)?.title].filter(Boolean).join(' · ')}</span>
          </span>
        </button>
        <BotaoMenu pedido={o} onClick={menu.noBotao(o)} />
      </li>
    );
    return (
      <div className="px-3 pb-6">
        {barra}
        {salto === 0 && [['Atrasados', 'atrasados', atrasados], ['Sem data', 'sem-data', semData]].map(([nome, id, lista]) => lista.length > 0 && (
          <section key={id} className="cartao px-4 py-3 mb-2.5" aria-label={nome}>
            <h3 className={`text-[13px] font-bold ${id === 'atrasados' ? 'text-flame-600' : 'text-brand-950'}`}>{nome} <span className="font-normal text-slate-500">{lista.length}</span></h3>
            <ul>{lista.map((o) => linha(o, id))}</ul>
          </section>
        ))}
        {semanas[0].map((iso) => {
          const lista = doDia(iso);
          const { rel, weekday, dayMonth } = describeDay(iso);
          if (!lista.length && (iso < hoje || fimDeSemana(iso))) return null;
          return (
            <section key={iso} className={`${lista.length ? 'cartao' : 'border border-dashed border-black/10 rounded-[1.5rem]'} px-4 py-3 mb-2.5`} aria-label={`${weekday}, ${dayMonth}`}>
              <div className="flex items-center gap-2 min-h-8">
                <h3 className={`text-[13px] ${iso === hoje ? 'font-extrabold text-brand-950' : 'text-slate-600'}`}>{rel === 'Hoje' ? 'Hoje, ' : ''}{rel === 'Hoje' ? weekday.toLowerCase() : weekday} {dayMonth}</h3>
                {!lista.length && <span className="text-xs text-slate-500">livre</span>}
                {iso >= hoje && <button onClick={() => onNovo(iso)} aria-label={`Novo pedido para ${dayMonth}`} className="btn-icone ml-auto -mr-2 !w-9 !h-9"><Plus size={16} /></button>}
              </div>
              {lista.length > 0 && <ul>{lista.map((o) => linha(o))}</ul>}
            </section>
          );
        })}
      </div>
    );
  }

  return (
    <DragDropContext onDragStart={() => onArrastar(true)} onDragEnd={soltar}>
      <div className="flex-1 min-h-0 px-3 md:px-6 pb-4 flex flex-col">
        {barra}
        <div className="flex-1 min-h-0 flex gap-3">
          <aside className="w-44 xl:w-52 shrink-0 flex flex-col gap-3 min-h-0" aria-label="Pedidos fora da agenda">
            {atrasados.length > 0 && (
              <section className="cartao p-2.5 flex flex-col min-h-0 max-h-[60%]">
                <h3 className="px-1.5 pb-2 text-[13px] font-bold text-flame-600">Atrasados <span className="font-normal tabular-nums">{atrasados.length}</span></h3>
                <Lista id="atrasados" pedidos={atrasados} bandeja="atrasados" travado menu={menu} onAbrir={onAbrir} className="overflow-y-auto min-h-0" />
              </section>
            )}
            <section className="cartao p-2.5 flex flex-col min-h-0 flex-1">
              <h3 className="px-1.5 pb-2 text-[13px] font-bold text-brand-950">Sem data <span className="font-normal text-slate-500 tabular-nums">{semData.length || ''}</span></h3>
              <Lista id="sem-data" pedidos={semData} bandeja="sem-data" menu={menu} onAbrir={onAbrir} className="flex-1 overflow-y-auto min-h-16 rounded-xl" />
              <p className="px-1.5 pt-2 text-[11px] leading-snug text-slate-500">Arraste para um dia e a entrega fica marcada.</p>
            </section>
          </aside>

          <div className="cartao flex-1 min-w-0 flex flex-col overflow-hidden">
            <div className="agenda-semana shrink-0 border-b border-black/5" aria-hidden="true">
              {NOMES.map((n) => <span key={n} className="px-2.5 py-2 text-[11.5px] text-slate-500">{n}</span>)}
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
              {semanas.map((semana) => (
                <div key={semana[0]} className="agenda-semana flex-1 min-h-[7.25rem] border-b border-black/5 last:border-0">
                  {semana.map((iso) => {
                    const lista = doDia(iso);
                    const passou = iso < hoje;
                    const n = lista.filter((o) => o.status !== 'entregue').length;
                    const { weekday, dayMonth } = describeDay(iso);
                    return (
                      <section key={iso} aria-label={`${weekday}, ${dayMonth}: ${plural(n, 'entrega', 'entregas')}`} className={`agenda-dia group ${passou ? 'passou' : ''} ${fimDeSemana(iso) ? 'folga' : ''}`}>
                        <header className="flex items-center gap-1 h-7 pl-1">
                          <span className={`agenda-num ${iso === hoje ? 'hoje' : ''}`}>{Number(iso.slice(8))}</span>
                          {(iso === inicio || iso.endsWith('-01')) && <span className="text-[11px] text-slate-500">{mesCurto(iso)}</span>}
                          {n > 0 && (
                            <span className="agenda-carga" title={plural(n, 'entrega', 'entregas')}>
                              <i style={{ transform: `scaleX(${n / maior})` }} />
                            </span>
                          )}
                          {!passou && (
                            <button onClick={() => onNovo(iso)} title={`Novo pedido para ${dayMonth}`} aria-label={`Novo pedido para ${dayMonth}`} className="btn-icone !w-6 !h-6 ml-auto opacity-0 group-hover:opacity-100 focus-visible:opacity-100"><Plus size={14} /></button>
                          )}
                        </header>
                        <Lista id={iso} pedidos={lista} estreito={fimDeSemana(iso)} travado={passou} menu={menu} onAbrir={onAbrir} className="flex-1 min-h-8 rounded-xl px-0.5 pt-0.5" />
                      </section>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </DragDropContext>
  );
}

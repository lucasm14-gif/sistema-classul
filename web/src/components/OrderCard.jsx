import React, { memo } from 'react';
import { ArrowRight, Calendar, MessageCircle, Paperclip, FileWarning, CircleDollarSign, CheckCircle2, KeyRound } from 'lucide-react';
import { CASE_COLOR_DOT, COLUMNS, formatBRL } from '../constants';
import { prazo, resumoProduto } from '../pedidos';
import { openWhatsApp } from '../whatsapp';

const TOM_PRAZO = {
  atrasado: 'text-flame-700 bg-flame-50',
  hoje: 'text-yellow-800 bg-sun-100',
  neutro: 'text-slate-500 bg-black/[0.04]'
};

const selo = 'inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full';

// `onAvancar` só vem no celular, onde arrastar entre colunas não funciona bem.
function OrderCard({ order, dragging, onOpen, onAvancar }) {
  const entrega = prazo(order);
  const produto = resumoProduto(order);
  const entregue = order.status === 'entregue';
  const proxima = COLUMNS[COLUMNS.findIndex((c) => c.id === order.status) + 1];

  return (
    <div
      data-pedido={order.id}
      data-etapa={order.status}
      onClick={() => onOpen(order)}
      className={`group relative bg-white rounded-2xl p-3.5 border border-black/5 cursor-pointer select-none transition-[box-shadow,border-color,transform] duration-200 hover:shadow-lg hover:shadow-black/5 hover:border-brand-300 ${
        dragging ? 'shadow-2xl shadow-brand-900/20 ring-2 ring-brand-400 rotate-2 scale-[1.03]' : 'shadow-sm'
      }`}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-2">
        <span className="text-xs font-bold text-slate-500 tabular-nums">{order.order_number}</span>
        {order.pickup_code && (
          <span title="Código de retirada" className="flex items-center gap-1 text-[11px] font-medium text-slate-400 tabular-nums">
            <KeyRound size={10} /> {order.pickup_code}
          </span>
        )}
        {entrega && (
          <span className={`${selo} ml-auto whitespace-nowrap ${TOM_PRAZO[entrega.tom]}`}>
            <Calendar size={11} /> {entrega.texto}
          </span>
        )}
      </div>

      <div className="flex items-start gap-2">
        <p className="flex-1 min-w-0 font-bold text-[15px] text-brand-950 leading-snug break-words">{order.customer_name}</p>
        <span className="shrink-0 flex items-center gap-1">
          {order.attachments_count > 0 && (
            <span className="flex items-center gap-0.5 text-xs font-medium text-slate-400" title={`${order.attachments_count} arquivo(s)`}>
              <Paperclip size={12} /> {order.attachments_count}
            </span>
          )}
          {order.phone && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                openWhatsApp(order.phone);
              }}
              title="Abrir conversa no WhatsApp"
              aria-label={`Abrir conversa com ${order.customer_name} no WhatsApp`}
              className="p-2 -m-1 rounded-full text-slate-500 hover:text-brand-950 hover:bg-brand-50 transition-colors"
            >
              <MessageCircle size={15} />
            </button>
          )}
        </span>
      </div>

      {(produto || order.case_color) && (
        <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-slate-600">
          {order.case_color && (
            <span
              title={`Estojo ${order.case_color.toLowerCase()}`}
              className={`w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-black/25 ${CASE_COLOR_DOT[order.case_color] || 'bg-slate-300'}`}
            />
          )}
          <span className="truncate">{produto || `Estojo ${order.case_color.toLowerCase()}`}</span>
        </p>
      )}

      {order.description && (
        <p className="mt-1.5 text-xs text-slate-500 line-clamp-2 leading-relaxed">{order.description}</p>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 empty:hidden">
        {order.value && <span className="text-sm font-bold text-brand-950 tabular-nums mr-1">{formatBRL(order.value)}</span>}
        {order.payment_status === 'pago' && (
          <span className={`${selo} text-slate-600 bg-black/[0.04]`}>
            <CheckCircle2 size={11} /> Pago
          </span>
        )}
        {order.payment_status === 'sinal' && (
          <span className={`${selo} text-yellow-800 bg-sun-100`}>
            <CircleDollarSign size={11} /> Sinal
          </span>
        )}
        {entregue && order.payment_status === 'pendente' && (
          <span className={`${selo} text-flame-700 bg-flame-50`}>
            <CircleDollarSign size={11} /> A receber
          </span>
        )}
        {entregue && !order.has_invoice && (
          <span className={`${selo} text-yellow-800 bg-sun-100`}>
            <FileWarning size={11} /> Sem NF
          </span>
        )}
      </div>

      {onAvancar && proxima && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onAvancar(order, proxima);
          }}
          className="mt-3 w-full min-h-11 flex items-center justify-center gap-2 rounded-xl bg-brand-50 text-sm font-bold text-brand-950 active:bg-brand-100"
        >
          Mover para {proxima.title} <ArrowRight size={15} />
        </button>
      )}
    </div>
  );
}

export default memo(OrderCard);

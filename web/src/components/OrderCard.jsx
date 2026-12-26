import React, { memo } from 'react';
import { ArrowRight, MessageCircle, Paperclip } from 'lucide-react';
import { proximaEtapa } from '../acoesPedido';
import { CASE_COLOR_DOT, formatBRL } from '../constants';
import { prazo, resumoProduto, textoParado } from '../pedidos';
import { openWhatsApp } from '../whatsapp';
import { BotaoMenu } from './MenuPedido';

export const TOM_PRAZO = { atrasado: 'vermelho', hoje: 'ambar', neutro: '' };

// Situação do pagamento e da nota: só aparece o que pede atenção, ou o que já está pago.
export function Selos({ order }) {
  const entregue = order.status === 'entregue';
  return (
    <>
      {order.payment_status === 'pago' && <span className="selo verde">Pago</span>}
      {order.payment_status === 'sinal' && <span className="selo ambar">Sinal</span>}
      {entregue && order.payment_status === 'pendente' && <span className="selo vermelho">A receber</span>}
      {entregue && !order.has_invoice && <span className="selo ambar">Sem nota</span>}
    </>
  );
}

// `grande`: no celular, onde arrastar entre colunas não funciona bem, o avanço é um botão largo.
function OrderCard({ order, dragging, onOpen, onAvancar, menu, grande }) {
  const entrega = prazo(order);
  const produto = resumoProduto(order);
  const proxima = proximaEtapa(order);
  const espera = textoParado(order);
  const parar = (fazer) => (e) => {
    e.stopPropagation();
    fazer();
  };

  return (
    <div
      data-pedido={order.id}
      data-etapa={order.status}
      onClick={() => onOpen(order)}
      onContextMenu={menu.noPedido(order)}
      className={`group relative bg-white rounded-[1.15rem] p-4 border border-black/5 cursor-pointer select-none transition-[box-shadow,border-color,transform] duration-200 hover:border-brand-300 ${
        dragging ? 'shadow-2xl shadow-brand-900/20 ring-2 ring-brand-400 rotate-2 scale-[1.03]' : 'shadow-sm'
      }`}
    >
      <div className="flex items-center gap-2 min-h-5">
        <span className="font-mono text-xs text-slate-500">{order.order_number}</span>
        {order.attachments_count > 0 && (
          <span className="flex items-center gap-0.5 text-xs text-slate-500 tabular-nums" title={`${order.attachments_count} arquivo(s)`}>
            <Paperclip size={12} strokeWidth={1.7} /> {order.attachments_count}
          </span>
        )}
        <span className="ml-auto flex items-center gap-0.5 -mr-2 -my-1">
          {entrega && <span className={`selo ${TOM_PRAZO[entrega.tom]}`}>{entrega.texto}</span>}
          <BotaoMenu pedido={order} onClick={menu.noBotao(order)} className="!w-7 !h-7" />
        </span>
      </div>

      <p className="mt-2 text-[15px] font-bold leading-snug text-brand-950 [overflow-wrap:anywhere]">{order.customer_name}</p>
      {(produto || order.case_color) && (
        <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-slate-600">
          {order.case_color && (
            <span title={`Estojo ${order.case_color.toLowerCase()}`} className={`w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-black/25 ${CASE_COLOR_DOT[order.case_color] || 'bg-slate-300'}`} />
          )}
          <span className="truncate">{produto || `Estojo ${order.case_color.toLowerCase()}`}</span>
        </p>
      )}
      {order.description && <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500 line-clamp-2">{order.description}</p>}
      {espera && <p className="mt-2 text-[13px] text-flame-600">{espera}</p>}
      {order.status === 'pronto' && order.pickup_code && (
        <p className="mt-2 text-[13px] text-slate-600">Retirada com o código <span className="font-mono text-brand-950">{order.pickup_code}</span></p>
      )}

      <div className="mt-3 flex items-end gap-1.5 min-h-8">
        <span className="flex-1 min-w-0 flex flex-wrap items-center gap-1.5 self-center">
          {order.value && <span className="text-sm text-brand-950 tabular-nums mr-0.5">{formatBRL(order.value)}</span>}
          <Selos order={order} />
        </span>
        <span className="shrink-0 -mr-1.5 flex items-center">
          {order.phone && (
            <button onClick={parar(() => openWhatsApp(order.phone))} title="Abrir no WhatsApp" aria-label={`Abrir conversa com ${order.customer_name} no WhatsApp`} className="btn-icone !w-8 !h-8">
              <MessageCircle size={15} strokeWidth={1.8} />
            </button>
          )}
          {!grande && proxima && (
            <button onClick={parar(() => onAvancar(order, proxima))} title={`Mover para ${proxima.title}`} aria-label={`Mover o pedido de ${order.customer_name} para ${proxima.title}`} className="btn-icone !w-8 !h-8">
              <ArrowRight size={16} strokeWidth={1.8} />
            </button>
          )}
        </span>
      </div>
      {grande && proxima && (
        <button onClick={parar(() => onAvancar(order, proxima))} className="btn btn-claro mt-2.5 w-full min-h-11">
          Mover para {proxima.title} <ArrowRight size={15} />
        </button>
      )}
    </div>
  );
}

export default memo(OrderCard);

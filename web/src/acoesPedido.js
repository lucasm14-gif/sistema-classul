// Mover pedido: o mesmo comportamento no quadro, na lista, na tela Hoje e na revisão.
import { useCallback } from 'react';
import { COLUMNS } from './constants';
import { confirmar } from './confirmar';
import { useToast } from './components/Toast';

export const etapaDe = (id) => COLUMNS.find((c) => c.id === id);
export const proximaEtapa = (order) => COLUMNS[COLUMNS.findIndex((c) => c.id === order.status) + 1] || null;

// Pronto e Entregue podem avisar o cliente no WhatsApp: pergunta antes.
export const podeMover = (order, col) =>
  !col.whatsapp ||
  confirmar(
    `Mover ${order.order_number} para "${col.title}"?\n\n${order.customer_name}: se o aviso automático estiver ligado, o cliente recebe a mensagem no WhatsApp.`,
    { acao: `Mover para ${col.title}` }
  );

// Conta o que aconteceu com o WhatsApp e o que ficou faltando depois de mover.
export function useAvisarMovido() {
  const toast = useToast();
  return useCallback(
    ({ order, notification }) => {
      const n = order.order_number;
      if (notification?.sent) toast(`WhatsApp enviado para o cliente do pedido ${n}.`, 'success');
      else if (notification?.error) toast(`Pedido ${n}: falha no WhatsApp. ${notification.error}`, 'error', 8000);
      else if (notification?.reason && !notification.reason.includes('sem mensagem automática')) toast(`Pedido ${n}: ${notification.reason}`, 'info');
      if (order.status !== 'entregue') return;
      const pendencias = [!order.has_invoice && 'nota fiscal', order.payment_status !== 'pago' && 'pagamento'].filter(Boolean);
      if (pendencias.length) toast(`Pedido ${n} entregue com pendência: ${pendencias.join(' e ')}. Abra o pedido para resolver.`, 'info', 8000);
    },
    [toast]
  );
}

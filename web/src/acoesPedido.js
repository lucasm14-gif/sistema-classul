// O que dá para fazer com um pedido sem abrir a janela dele: mover, remarcar, marcar o
// pagamento e arquivar, sempre com "Desfazer". O mesmo comportamento no quadro, na lista,
// na agenda, na tela Hoje, na revisão e na busca (⌘K).
import { useCallback, useMemo } from 'react';
import { Archive, ArrowRight, CalendarDays, CircleDollarSign, Copy, CopyPlus, MessageCircle, PanelRightOpen, Printer } from 'lucide-react';
import { api } from './api';
import { COLUMNS, PAYMENT_STATUSES, addDaysISO, describeDay, todayISO } from './constants';
import { confirmar } from './confirmar';
import { atualizarPainel } from './painel';
import { imprimirFicha, resumoParaCopiar, somaDiasUteis } from './pedidos';
import { useToast } from './components/Toast';
import { openWhatsApp } from './whatsapp';

export const etapaDe = (id) => COLUMNS.find((c) => c.id === id);
export const proximaEtapa = (order) => COLUMNS[COLUMNS.findIndex((c) => c.id === order.status) + 1] || null;

// As datas que mais se usam, na ordem de sempre.
export const DATAS_RAPIDAS = [
  ['Hoje', () => todayISO()],
  ['Amanhã', () => addDaysISO(todayISO(), 1)],
  ['3 dias úteis', () => somaDiasUteis(todayISO(), 3)],
  ['5 dias úteis', () => somaDiasUteis(todayISO(), 5)]
];

// Pronto e Entregue podem avisar o cliente no WhatsApp: pergunta antes.
export const podeMover = (order, col) =>
  !col.whatsapp ||
  confirmar(
    `Mover ${order.order_number} para "${col.title}"?\n\n${order.customer_name}: se o aviso automático estiver ligado, o cliente recebe a mensagem no WhatsApp.`,
    { acao: `Mover para ${col.title}` }
  );

// Desfazer só existe quando voltar não manda nem deixa mensagem para trás: o cliente ainda
// não foi avisado e a etapa de origem não tem aviso automático.
export const daParaDesfazer = (de, para, notification) => Boolean(de) && de !== para && !etapaDe(de)?.whatsapp && !notification?.sent;

// Conta o que aconteceu com o WhatsApp e o que ficou faltando depois de mover.
// `volta`: { de: etapa anterior, desfazer: () => … }
export function useAvisarMovido() {
  const toast = useToast();
  return useCallback(
    ({ order, notification }, volta) => {
      const n = order.order_number;
      let acao = volta && daParaDesfazer(volta.de, order.status, notification) ? { rotulo: 'Desfazer', fazer: volta.desfazer } : null;
      const avisar = (texto, tipo, tempo) => {
        toast(texto, tipo, tempo, acao);
        acao = null; // um botão só, no primeiro aviso
      };
      if (notification?.sent) avisar(`WhatsApp enviado para o cliente do pedido ${n}.`, 'success');
      else if (notification?.error) avisar(`Pedido ${n}: falha no WhatsApp. ${notification.error}`, 'error', 8000);
      else if (notification?.reason && !notification.reason.includes('sem mensagem automática')) avisar(`Pedido ${n}: ${notification.reason}`, 'info');
      if (order.status === 'entregue') {
        const pendencias = [!order.has_invoice && 'nota fiscal', order.payment_status !== 'pago' && 'pagamento'].filter(Boolean);
        if (pendencias.length) avisar(`Pedido ${n} entregue com pendência: ${pendencias.join(' e ')}. Abra o pedido para resolver.`, 'info', 8000);
      }
      if (acao) avisar(`${order.customer_name} foi para ${etapaDe(order.status)?.title}.`, 'success');
    },
    [toast]
  );
}

const diaCurto = (iso) => {
  const { rel, weekday, dayMonth } = describeDay(iso);
  return rel ? rel.toLowerCase() : `${weekday.toLowerCase()}, ${dayMonth}`;
};

/**
 * aplicar(pedido): o pedido mudou (ou voltou) e a tela troca o que mostra.
 * tirar(id): saiu do quadro. mover(pedido, etapa): só o quadro tem o próprio.
 */
export function useAcoesPedido({ aplicar, tirar, mover: moverProprio, onAuthError }) {
  const toast = useToast();
  const avisarMovido = useAvisarMovido();
  return useMemo(() => {
    const tentar = async (fazer) => {
      try {
        await fazer();
        return true;
      } catch (err) {
        if (!onAuthError(err)) toast(err.message, 'error');
        return false;
      } finally {
        atualizarPainel();
      }
    };
    const mudar = (o, dados) => tentar(async () => aplicar(await api.updateOrder(o.id, dados)));
    const levar = (o, etapa, volta) =>
      tentar(async () => {
        const r = await api.moveOrder(o.id, etapa);
        aplicar(r.order);
        avisarMovido(r, volta ? { de: o.status, desfazer: () => levar(r.order, o.status, false) } : undefined);
      });
    return {
      mover: async (o, col) => {
        if (col.id === o.status) return;
        if (moverProprio) moverProprio(o, col);
        else if (await podeMover(o, col)) await levar(o, col.id, true);
      },
      remarcar: async (o, data) => {
        const antes = o.due_date || '';
        if (data === antes) return;
        if (await mudar(o, { due_date: data })) {
          toast(data ? `Entrega de ${o.customer_name}: ${diaCurto(data)}.` : `${o.customer_name} ficou sem data.`, 'success', 8000, { rotulo: 'Desfazer', fazer: () => mudar(o, { due_date: antes }) });
        }
      },
      pagar: async (o, situacao) => {
        const antes = o.payment_status || 'pendente';
        if (situacao === antes) return;
        if (await mudar(o, { payment_status: situacao })) {
          const nome = PAYMENT_STATUSES.find((p) => p.id === situacao).label.toLowerCase();
          toast(`Pagamento de ${o.customer_name}: ${nome}.`, 'success', 8000, { rotulo: 'Desfazer', fazer: () => mudar(o, { payment_status: antes }) });
        }
      },
      arquivar: async (o) => {
        const ok = await tentar(async () => {
          await api.archiveOrder(o.id, true);
          tirar(o.id);
        });
        if (ok) toast(`${o.customer_name} saiu do quadro: arquivado.`, 'success', 8000, { rotulo: 'Desfazer', fazer: () => tentar(async () => aplicar(await api.archiveOrder(o.id, false))) });
      },
      copiar: (o) => navigator.clipboard?.writeText(resumoParaCopiar(o)).then(() => toast('Resumo do pedido copiado.', 'success', 2500))
    };
  }, [aplicar, tirar, moverProprio, avisarMovido, onAuthError, toast]);
}

// As mesmas ações em lista, para a busca geral. Pedido arquivado só abre.
export function comandosDoPedido(o, acoes, { abrir, repetir }) {
  const comando = (id, titulo, Icone, fazer) => ({ id, titulo, Icone, fazer });
  const abertura = comando('abrir', 'Abrir o pedido', PanelRightOpen, () => abrir(o));
  const conversa = o.phone ? [comando('whats', 'Abrir no WhatsApp', MessageCircle, () => openWhatsApp(o.phone))] : [];
  const comuns = [
    comando('copiar', 'Copiar o resumo', Copy, () => acoes.copiar(o)),
    comando('ficha', 'Imprimir a ficha de produção', Printer, () => imprimirFicha(o)),
    comando('repetir', 'Repetir em um pedido novo', CopyPlus, () => repetir(o))
  ];
  if (o.archived) return [abertura, ...conversa, ...comuns];
  return [
    abertura,
    ...COLUMNS.filter((c) => c.id !== o.status).map((c) => comando(`mover-${c.id}`, `Mover para ${c.title}`, ArrowRight, () => acoes.mover(o, c))),
    ...PAYMENT_STATUSES.filter((p) => p.id !== (o.payment_status || 'pendente')).map((p) => comando(`pagar-${p.id}`, `Marcar pagamento: ${p.label.toLowerCase()}`, CircleDollarSign, () => acoes.pagar(o, p.id))),
    ...DATAS_RAPIDAS.filter(([, data]) => data() !== o.due_date).map(([nome, data]) => comando(`data-${nome}`, `Entregar: ${nome.toLowerCase()} (${describeDay(data()).dayMonth})`, CalendarDays, () => acoes.remarcar(o, data()))),
    ...conversa,
    ...comuns,
    comando('arquivar', 'Arquivar', Archive, () => acoes.arquivar(o))
  ];
}

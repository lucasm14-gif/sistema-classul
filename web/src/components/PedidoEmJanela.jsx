import React, { Suspense, lazy, useEffect, useState } from 'react';
import { api } from '../api';
import { useAvisarMovido } from '../acoesPedido';
import { atualizarPainel } from '../painel';
import { useToast } from './Toast';

const OrderModal = lazy(() => import('./OrderModal'));

// A janela do pedido fora do quadro (Hoje, Lista, Atendimento). `pedido` pode ser só o
// resumo com id: o resto é buscado. Sem `pedido`, abre um novo (`modelo` já preenche).
// `onCriado(pedido)` avisa quem abriu que um pedido novo foi salvo.
export default function PedidoEmJanela({ pedido, modelo, onFechar, onMudou, onCriado, onAuthError }) {
  const completo = !pedido || pedido.created_at !== undefined;
  const [ordem, setOrdem] = useState(completo ? pedido : null);
  const [pronto, setPronto] = useState(completo);
  const toast = useToast();
  const avisarMovido = useAvisarMovido();

  useEffect(() => {
    if (completo) return undefined;
    let vivo = true;
    api
      .getOrder(pedido.id)
      .then((o) => {
        if (!vivo) return;
        setOrdem(o);
        setPronto(true);
      })
      .catch((err) => {
        if (!vivo) return;
        if (!onAuthError(err)) toast(err.message, 'error');
        onFechar();
      });
    return () => {
      vivo = false;
    };
    // busca uma vez por pedido aberto
  }, [pedido?.id]);

  if (!pronto) return null;
  const mudou = () => {
    onMudou?.();
    atualizarPainel();
  };
  const terminar = (texto, tipo) => {
    onFechar();
    mudou();
    toast(texto, tipo);
  };
  return (
    <Suspense fallback={null}>
      <OrderModal
        order={ordem || null}
        modelo={modelo}
        onClose={() => {
          onFechar();
          mudou();
        }}
        onSaved={(o, novo) => {
          terminar(`Pedido ${o.order_number} ${novo ? 'criado' : 'atualizado'}.`, 'success');
          if (novo) onCriado?.(o);
        }}
        onMoved={(r) => {
          avisarMovido(r);
          mudou();
        }}
        onDeleted={(o) => terminar(`Pedido ${o.order_number} excluído.`, 'info')}
        onArchived={(o) => terminar(`Pedido ${o.order_number} ${o.archived ? 'arquivado' : 'de volta ao quadro'}.`, 'info')}
        onAuthError={onAuthError}
      />
    </Suspense>
  );
}

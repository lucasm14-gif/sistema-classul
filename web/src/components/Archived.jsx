import React, { useCallback, useEffect, useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { api } from '../api';
import { etapaDe } from '../acoesPedido';
import { confirmar } from '../confirmar';
import { formatBRL, formatDateBR } from '../constants';
import { atualizarPainel } from '../painel';
import { combina, resumoProduto } from '../pedidos';
import { Vazio } from '../ui';
import PedidoEmJanela from './PedidoEmJanela';
import { useToast } from './Toast';

// Fora do quadro, mas guardados: dá para abrir, voltar ao quadro ou excluir de vez.
export default function Archived({ onAuthError }) {
  const [orders, setOrders] = useState(null);
  const [modal, setModal] = useState(null);
  const [search, setSearch] = useState('');
  const toast = useToast();

  const load = useCallback(async () => {
    try {
      setOrders(await api.listOrders(true));
    } catch (err) {
      if (!onAuthError(err)) toast(err.message, 'error');
      setOrders((l) => l || []);
    }
  }, [onAuthError, toast]);
  useEffect(() => {
    load();
  }, [load]);

  const tirar = (order, texto, tipo) => {
    setOrders((prev) => prev.filter((o) => o.id !== order.id));
    atualizarPainel();
    toast(texto, tipo);
  };
  const restore = async (order) => {
    try {
      await api.archiveOrder(order.id, false);
      tirar(order, `Pedido ${order.order_number} de volta ao quadro.`, 'success');
    } catch (err) {
      if (!onAuthError(err)) toast(err.message, 'error');
    }
  };
  const remove = async (order) => {
    if (!(await confirmar(`Excluir o pedido ${order.order_number}, de ${order.customer_name}?\n\nNão dá para desfazer.`, { acao: 'Excluir', perigo: true }))) return;
    try {
      await api.deleteOrder(order.id);
      tirar(order, `Pedido ${order.order_number} excluído.`, 'info');
    } catch (err) {
      if (!onAuthError(err)) toast(err.message, 'error');
    }
  };

  const visiveis = (orders || []).filter((o) => combina(o, search));
  return (
    <>
      {orders?.length > 0 && (
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cliente, número, telefone ou descrição" aria-label="Buscar nos arquivados" className="campo !rounded-full !px-5 mb-4 md:max-w-md" />
      )}
      <div className="cartao overflow-hidden">
        {!visiveis.length ? (
          <Vazio titulo={!orders ? 'Carregando…' : orders.length ? 'Nenhum pedido encontrado' : 'Nenhum pedido arquivado'}>
            {orders && !orders.length && 'O que você arquiva sai do quadro e fica guardado aqui, com arquivos e histórico.'}
          </Vazio>
        ) : (
          <ul className="py-2">
            {visiveis.map((o) => (
              <li key={o.id} className="flex items-center gap-1 pr-3 hover:bg-black/[0.02] transition-colors">
                <button onClick={() => setModal(o)} className="flex-1 min-w-0 pl-5 py-2.5 text-left grid grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_9rem_7rem_8rem] gap-x-4 items-center">
                  <span className="min-w-0">
                    <span className="block text-[15px] font-bold text-brand-950 truncate">{o.customer_name}</span>
                    <span className="block text-[13px] text-slate-500 truncate">{[o.order_number, resumoProduto(o)].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className="hidden lg:block text-[13px] text-slate-600">{etapaDe(o.status)?.title}</span>
                  <span className="hidden lg:block text-[13px] text-slate-600 tabular-nums">{formatDateBR(o.due_date)}</span>
                  <span className="text-right text-[13px] text-brand-950 tabular-nums">{o.value && formatBRL(o.value)}</span>
                </button>
                <button onClick={() => restore(o)} title="Voltar ao quadro" aria-label={`Voltar o pedido de ${o.customer_name} ao quadro`} className="btn-icone ml-2"><RotateCcw size={16} /></button>
                <button onClick={() => remove(o)} title="Excluir" aria-label={`Excluir o pedido de ${o.customer_name}`} className="btn-icone perigo"><Trash2 size={16} /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {modal && <PedidoEmJanela pedido={modal} onFechar={() => setModal(null)} onMudou={load} onAuthError={onAuthError} />}
    </>
  );
}

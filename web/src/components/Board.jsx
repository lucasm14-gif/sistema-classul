import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { Archive, CloudOff, Plus, MessageCircle, RefreshCw, Search, X } from 'lucide-react';
import { api, getUser } from '../api';
import { COLUMNS, formatBRL, parseBRL } from '../constants';
import { FILTROS, combina, porEntrega, quitado, resolvido } from '../pedidos';
import { abrirPedido, animarMudancas, fecharPedido, fotografar } from '../movimento';
import { useCelular } from '../useCelular';
import { usePolling } from '../usePolling';
import Contador from './Contador';
import OrderCard from './OrderCard';
import OrderModal from './OrderModal';
import UpcomingDeliveries from './UpcomingDeliveries';
import { useToast } from './Toast';

const reais = (n) => formatBRL(n.toFixed(2).replace('.', ','));
const soma = (lista) => lista.reduce((s, o) => s + parseBRL(o.value), 0);

function CardsCarregando() {
  return [0, 1, 2].map((i) => (
    <div key={i} className="bg-white rounded-2xl p-3.5 border border-black/5 animate-pulse" aria-hidden="true">
      <div className="h-3 w-14 rounded bg-slate-200" />
      <div className="h-4 w-3/4 rounded bg-slate-200 mt-3" />
      <div className="h-3 w-1/2 rounded bg-slate-100 mt-2.5" />
    </div>
  ));
}

export default function Board({ onAuthError }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [falha, setFalha] = useState('');
  const [modal, setModal] = useState(null); // null | 'new' | order object
  const [search, setSearch] = useState('');
  const [filtro, setFiltro] = useState(null);
  const [etapa, setEtapa] = useState('novo'); // celular: uma etapa por vez
  const [arquivando, setArquivando] = useState(false);
  const celular = useCelular();
  const toast = useToast();
  const buscaRef = useRef(null);

  // Enquanto alguém arrasta ou grava, a atualização automática não pode trazer uma lista
  // velha por cima. `versao` descarta respostas pedidas antes da última mudança local.
  const ocupado = useRef(0);
  const versao = useRef(0);
  const conhecidos = useRef(null);

  // Movimento: guarda onde os cartões estavam antes da mudança e, com a lista nova na
  // tela, leva cada um até o lugar novo. Sem foto (arrastar, por exemplo), nada se move.
  const atuais = useRef(orders);
  atuais.current = orders;
  const foto = useRef(null);
  const arrastando = useRef(false);
  const prepararMovimento = useCallback((animar = true) => {
    foto.current = animar && !arrastando.current && conhecidos.current ? fotografar() : null;
  }, []);
  useLayoutEffect(() => {
    animarMudancas(foto.current);
    foto.current = null;
  }, [orders]);

  const load = useCallback(
    async ({ silent = false } = {}) => {
      if (silent && ocupado.current) return;
      const v = versao.current;
      if (!silent) setLoading(true);
      try {
        const lista = await api.listOrders();
        if (v !== versao.current || (silent && ocupado.current)) return;
        const novos = conhecidos.current ? lista.filter((o) => !conhecidos.current.has(o.id) && o.created_by !== getUser()) : [];
        if (JSON.stringify(atuais.current) !== JSON.stringify(lista)) {
          prepararMovimento();
          setOrders(lista);
        }
        conhecidos.current = new Set(lista.map((o) => o.id));
        setFalha('');
        if (novos.length === 1) toast(`Pedido novo: ${novos[0].order_number}, ${novos[0].customer_name}`, 'info', 8000);
        else if (novos.length) toast(`${novos.length} pedidos novos no quadro.`, 'info', 8000);
      } catch (err) {
        if (onAuthError(err)) return;
        if (!silent) toast(err.message, 'error');
        setFalha(err.message);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [onAuthError, prepararMovimento, toast]
  );
  usePolling(load, 20000);

  // Outra parte do sistema (busca geral) mexeu num pedido.
  useEffect(() => {
    const f = () => load({ silent: true });
    window.addEventListener('classul-orders-changed', f);
    return () => window.removeEventListener('classul-orders-changed', f);
  }, [load]);

  // Atalhos: N abre pedido novo, / vai para a busca do quadro.
  useEffect(() => {
    const f = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input, textarea, select, [contenteditable], [role="dialog"]')) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (e.key.toLowerCase() === 'n') setModal('new');
      else if (e.key === '/') buscaRef.current?.focus();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);

  // Troca o pedido na lista sem perder o que só a listagem traz (anexos e nota).
  const aplicar = useCallback((order, animar = true) => {
    versao.current += 1;
    prepararMovimento(animar);
    conhecidos.current?.add(order.id);
    setOrders((prev) => (prev.some((o) => o.id === order.id) ? prev.map((o) => (o.id === order.id ? { ...o, ...order } : o)) : [...prev, order]));
  }, [prepararMovimento]);
  const tirar = (id) => {
    versao.current += 1;
    prepararMovimento();
    setOrders((prev) => prev.filter((o) => o.id !== id));
  };

  const avisarMovido = useCallback(
    ({ order, notification }) => {
      const n = order.order_number;
      if (notification?.sent) toast(`WhatsApp enviado para o cliente do pedido ${n}.`, 'success');
      else if (notification?.error) toast(`Pedido ${n}: falha no WhatsApp. ${notification.error}`, 'error', 8000);
      else if (notification?.reason && !notification.reason.includes('sem mensagem automática')) toast(`Pedido ${n}: ${notification.reason}`, 'info');
      if (order.status !== 'entregue') return;
      const pendencias = [!order.has_invoice && 'nota fiscal', order.payment_status !== 'pago' && 'pagamento'].filter(Boolean);
      if (pendencias.length) {
        toast(`Pedido ${n} entregue com pendência: ${pendencias.join(' e ')}. Abra o card para resolver.`, 'info', 8000);
      }
    },
    [toast]
  );

  const mover = useCallback(
    async (order, status, animar = true) => {
      ocupado.current += 1;
      aplicar({ ...order, status }, animar);
      try {
        const resultado = await api.moveOrder(order.id, status);
        aplicar(resultado.order);
        avisarMovido(resultado);
      } catch (err) {
        aplicar(order);
        if (!onAuthError(err)) toast(err.message, 'error');
      } finally {
        ocupado.current -= 1;
      }
    },
    [aplicar, avisarMovido, onAuthError, toast]
  );

  const onDragEnd = ({ draggableId, destination, source }) => {
    ocupado.current -= 1;
    arrastando.current = false;
    if (!destination || destination.droppableId === source.droppableId) return;
    const order = orders.find((o) => o.id === Number(draggableId));
    if (order) mover(order, destination.droppableId, false); // a mão já levou o cartão
  };

  // No toque é fácil errar: confirma antes das etapas que avisam o cliente.
  const avancar = useCallback(
    (order, col) => {
      if (col.whatsapp && !confirm(`Mover ${order.order_number} (${order.customer_name}) para "${col.title}"?\n\nSe o aviso automático estiver ligado, o cliente recebe WhatsApp.`)) return;
      mover(order, col.id);
    },
    [mover]
  );

  const abrir = useCallback((order) => abrirPedido(order.id, () => setModal(order)), []);
  const fechar = () => fecharPedido(modal?.id, () => setModal(null));

  const handleSaved = (order, isNew) => {
    // a janela encolhe até o cartão, já no lugar certo
    fecharPedido(
      order.id,
      () => {
        setModal(null);
        aplicar(order, false);
      },
      { mostrar: isNew }
    );
    toast(isNew ? `Pedido ${order.order_number} criado.` : `Pedido ${order.order_number} atualizado.`, 'success');
  };

  const resolvidos = useMemo(() => orders.filter(resolvido), [orders]);
  const arquivarResolvidos = async () => {
    const n = resolvidos.length;
    if (!confirm(`Arquivar ${n} pedido${n > 1 ? 's' : ''} entregue${n > 1 ? 's' : ''}, pago${n > 1 ? 's' : ''} e com nota fiscal?\n\nEles saem do quadro e continuam na aba Arquivados.`)) return;
    setArquivando(true);
    ocupado.current += 1;
    let feitos = 0;
    try {
      for (const o of resolvidos) {
        await api.archiveOrder(o.id, true);
        tirar(o.id);
        feitos += 1;
      }
      toast(`${feitos} pedido${feitos > 1 ? 's arquivados' : ' arquivado'}.`, 'success');
    } catch (err) {
      if (!onAuthError(err)) toast(`Arquivei ${feitos} de ${n}. ${err.message}`, 'error', 8000);
    } finally {
      ocupado.current -= 1;
      setArquivando(false);
    }
  };

  const teste = FILTROS.find((f) => f.id === filtro)?.teste;
  const colunas = useMemo(() => {
    const visiveis = orders.filter((o) => (!teste || teste(o)) && combina(o, search)).sort(porEntrega);
    return COLUMNS.map((col) => ({ ...col, cards: visiveis.filter((o) => o.status === col.id) }));
  }, [orders, teste, search]);
  const filtrando = Boolean(teste || search.trim());
  const abertos = orders.filter((o) => o.status !== 'entregue').length;
  const devido = soma(orders.filter((o) => !quitado(o)));

  // Rola quando muda, mas não na primeira carga (a troca de `key` recomeça parado).
  const carregou = !loading || orders.length > 0;
  const numero = (n, texto) => <Contador key={carregou ? 'pronto' : 'carga'} n={n} texto={texto} />;

  const limpar = () => {
    setFiltro(null);
    setSearch('');
  };

  const vazio = (cards) =>
    loading && !orders.length ? (
      <CardsCarregando />
    ) : (
      !cards.length && <p className="text-xs font-medium text-slate-400 text-center py-8">{filtrando ? 'Nada com esse filtro' : 'Nenhum pedido'}</p>
    );

  const botaoArquivar = resolvidos.length > 0 && (
    <button
      onClick={arquivarResolvidos}
      disabled={arquivando}
      className="mx-2.5 mb-2.5 min-h-9 flex items-center justify-center gap-2 rounded-xl border border-dashed border-black/15 text-xs font-bold text-slate-600 hover:bg-white transition-colors disabled:opacity-60"
    >
      <Archive size={13} /> {arquivando ? 'Arquivando…' : `Arquivar resolvidos (${resolvidos.length})`}
    </button>
  );

  return (
    <div className="md:h-full flex flex-col animate-fade-up">
      <div className="px-4 sm:px-6 pt-2 sm:pt-4 pb-3 flex flex-wrap items-center gap-3">
        <div className="w-full md:w-auto">
          <h2 className="text-xl font-extrabold tracking-tight text-brand-950">Pedidos</h2>
          <p className="text-[13px] font-medium text-slate-500 tabular-nums">
            {carregou ? <>{numero(abertos)} em aberto</> : 'Carregando…'}
            {devido > 0 && <> · {numero(devido, reais(devido))} em pedidos não quitados</>}
          </p>
        </div>

        <div className="relative flex-1 min-w-[160px] max-w-xs md:ml-auto">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            ref={buscaRef}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && (setSearch(''), e.currentTarget.blur())}
            placeholder="Filtrar o quadro"
            aria-label="Filtrar o quadro"
            title="Atalho: /"
            className="w-full bg-white border border-black/5 rounded-full pl-9 pr-9 py-2.5 text-sm font-medium outline-none transition-colors focus:border-brand-400 shadow-sm"
          />
          {search && (
            <button onClick={() => setSearch('')} aria-label="Limpar busca" className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-brand-950">
              <X size={14} />
            </button>
          )}
        </div>
        <button
          onClick={() => load()}
          title="Atualizar agora (o quadro também se atualiza sozinho)"
          aria-label="Atualizar"
          className="hidden md:block p-2.5 rounded-full bg-white border border-black/5 text-slate-500 hover:text-brand-950 shadow-sm transition-colors"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
        </button>
        <button
          onClick={() => setModal('new')}
          title="Atalho: N"
          className="flex items-center gap-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-extrabold px-5 py-2.5 rounded-full shadow-lg shadow-brand-600/25 transition-colors"
        >
          <Plus size={16} strokeWidth={2.5} /> Novo<span className="hidden sm:inline -ml-1"> pedido</span>
        </button>
      </div>

      <div className="px-4 sm:px-6 pb-3 flex gap-1.5 overflow-x-auto shrink-0 [scrollbar-width:none]">
        {FILTROS.map((f) => {
          const n = orders.filter(f.teste).length;
          const ativo = filtro === f.id;
          return (
            <button
              key={f.id}
              onClick={() => setFiltro(ativo ? null : f.id)}
              aria-pressed={ativo}
              className={`shrink-0 min-h-9 px-3.5 rounded-full border text-xs font-bold whitespace-nowrap transition-colors ${
                ativo
                  ? 'bg-brand-600 text-white border-transparent'
                  : f.alerta && n
                  ? 'bg-flame-50 text-flame-700 border-flame-100 hover:border-flame-300'
                  : 'bg-white text-slate-600 border-black/5 hover:border-brand-300'
              }`}
            >
              {f.label} <span className="tabular-nums opacity-70">{numero(n)}</span>
            </button>
          );
        })}
        {filtrando && (
          <button onClick={limpar} className="shrink-0 min-h-9 px-3 text-xs font-bold text-slate-500 hover:text-brand-950 whitespace-nowrap">
            Limpar filtros
          </button>
        )}
      </div>

      {falha && (
        <div role="alert" className="mx-4 sm:mx-6 mb-3 flex items-center gap-3 rounded-2xl bg-flame-50 border border-flame-100 px-4 py-2.5 text-sm font-medium text-flame-700">
          <CloudOff size={16} className="shrink-0" />
          <span className="flex-1">{orders.length ? 'Sem conexão com o sistema. O quadro pode estar desatualizado.' : 'Não consegui carregar os pedidos.'}</span>
          <button onClick={() => load()} className="font-bold underline underline-offset-2">
            Tentar de novo
          </button>
        </div>
      )}

      {celular ? (
        <>
          <UpcomingDeliveries orders={orders} onOpen={abrir} />
          <div className="px-4 pb-3 grid grid-cols-4 gap-1.5" role="tablist" aria-label="Etapas">
            {colunas.map((col) => (
              <button
                key={col.id}
                role="tab"
                aria-selected={etapa === col.id}
                onClick={() => setEtapa(col.id)}
                className={`min-h-14 rounded-2xl border px-1 text-[11px] font-bold leading-tight transition-colors ${
                  etapa === col.id ? 'bg-brand-600 text-white border-transparent' : 'bg-white text-slate-600 border-black/5'
                }`}
              >
                <span className="block text-base font-extrabold tabular-nums">{numero(col.cards.length)}</span>
                {col.curto}
              </button>
            ))}
          </div>
          {colunas
            .filter((col) => col.id === etapa)
            .map((col) => (
              <div key={col.id} className="flex flex-col">
                {col.id === 'entregue' && botaoArquivar}
                <div className="px-4 pb-4 space-y-2.5">
                  {col.cards.map((order) => (
                    <OrderCard key={order.id} order={order} onOpen={abrir} onAvancar={avancar} />
                  ))}
                  {vazio(col.cards)}
                </div>
              </div>
            ))}
        </>
      ) : (
        <>
          <DragDropContext onDragStart={() => {
              ocupado.current += 1;
              arrastando.current = true;
            }} onDragEnd={onDragEnd}>
            <div className="flex-1 min-h-[24rem] overflow-x-auto px-4 sm:px-6 pb-4">
              <div className="grid grid-cols-4 gap-4 min-w-[1040px] h-full">
                {colunas.map((col) => (
                  <div key={col.id} className="flex flex-col min-h-0 bg-black/[0.03] border border-black/5 rounded-3xl max-h-full">
                    <div className="flex items-center gap-2 px-4 py-3.5">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${col.color}`} />
                      <h3 className="font-extrabold text-[13px] tracking-tight text-brand-950 truncate">{col.title}</h3>
                      <span className={`text-[11px] font-extrabold px-2 py-0.5 rounded-full tabular-nums ${col.badge}`}>{numero(col.cards.length)}</span>
                      {col.whatsapp && (
                        <span title="Ao soltar um pedido aqui, o cliente recebe o aviso automático no WhatsApp" className="text-slate-400">
                          <MessageCircle size={13} />
                        </span>
                      )}
                      {col.cards.length > 0 && col.id !== 'entregue' && (
                        <span className="ml-auto text-[11px] font-medium text-slate-400 tabular-nums whitespace-nowrap">{numero(soma(col.cards), reais(soma(col.cards)))}</span>
                      )}
                    </div>
                    {col.id === 'entregue' && botaoArquivar}
                    <Droppable droppableId={col.id}>
                      {(provided, snapshot) => (
                        <div
                          ref={provided.innerRef}
                          {...provided.droppableProps}
                          data-coluna={col.id}
                          className={`flex-1 overflow-y-auto px-2.5 pb-2.5 space-y-2.5 rounded-b-3xl transition-colors ${
                            snapshot.isDraggingOver ? 'bg-brand-100/60' : ''
                          }`}
                        >
                          {col.cards.map((order, index) => (
                            <Draggable key={order.id} draggableId={String(order.id)} index={index}>
                              {(prov, snap) => (
                                <div
                                  ref={prov.innerRef}
                                  {...prov.draggableProps}
                                  {...prov.dragHandleProps}
                                  style={prov.draggableProps.style}
                                  onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && abrir(order)}
                                >
                                  <OrderCard order={order} dragging={snap.isDragging} onOpen={abrir} />
                                </div>
                              )}
                            </Draggable>
                          ))}
                          {provided.placeholder}
                          {vazio(col.cards)}
                        </div>
                      )}
                    </Droppable>
                  </div>
                ))}
              </div>
            </div>
          </DragDropContext>
          <UpcomingDeliveries orders={orders} onOpen={abrir} />
        </>
      )}

      {modal && (
        <OrderModal
          order={modal === 'new' ? null : modal}
          onClose={() => {
            fechar();
            load({ silent: true }); // anexos incluídos dentro do pedido
          }}
          onSaved={handleSaved}
          onMoved={(resultado) => {
            aplicar(resultado.order);
            avisarMovido(resultado);
          }}
          onDeleted={(order) => {
            setModal(null);
            tirar(order.id);
            toast(`Pedido ${order.order_number} excluído.`, 'info');
          }}
          onArchived={(order) => {
            setModal(null);
            tirar(order.id);
            toast(`Pedido ${order.order_number} arquivado.`, 'info');
          }}
          onAuthError={onAuthError}
        />
      )}
    </div>
  );
}

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { Archive, CloudOff, Plus, MessageCircle, Search, X } from 'lucide-react';
import { api, getUser } from '../api';
import { podeMover, useAcoesPedido, useAvisarMovido } from '../acoesPedido';
import { confirmar } from '../confirmar';
import { COLUMNS, formatBRL, parseBRL } from '../constants';
import { FILTROS, combina, porEntrega, quitado, resolvido } from '../pedidos';
import { abrirPedido, animarMudancas, fecharPedido, fotografar } from '../movimento';
import { atualizarPainel } from '../painel';
import { irPara, useRota } from '../rota';
import { Segmento } from '../ui';
import { useCelular } from '../useCelular';
import { usePolling } from '../usePolling';
import AgendaPedidos from './AgendaPedidos';
import Archived from './Archived';
import Contador from './Contador';
import ListaPedidos from './ListaPedidos';
import { useMenuPedido } from './MenuPedido';
import OrderCard from './OrderCard';
import OrderModal from './OrderModal';
import { useToast } from './Toast';

const VISOES = [
  { id: 'quadro', label: 'Quadro' },
  { id: 'lista', label: 'Lista' },
  { id: 'agenda', label: 'Agenda' },
  { id: 'arquivados', label: 'Arquivados' }
];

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
  const [modal, setModal] = useState(null); // null | 'new' | { modelo } | pedido
  const [search, setSearch] = useState('');
  const [etapa, setEtapa] = useState('novo'); // celular: uma etapa por vez
  const [emAndamento, setEmAndamento] = useState(null); // ação em vários pedidos
  const celular = useCelular();
  const toast = useToast();
  const avisarMovido = useAvisarMovido();
  const buscaRef = useRef(null);
  // A visão e o filtro moram no endereço: #board/lista/atrasados.
  const rota = useRota();
  const visao = VISOES.some((v) => v.id === rota.sub) ? rota.sub : 'quadro';
  const filtro = FILTROS.some((f) => f.id === rota.item) ? rota.item : null;
  const setFiltro = (id) => irPara(`board/${visao}${id ? `/${id}` : ''}`, { trocar: true });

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
  const tirar = useCallback((id) => {
    versao.current += 1;
    prepararMovimento();
    setOrders((prev) => prev.filter((o) => o.id !== id));
  }, [prepararMovimento]);

  const mover = useCallback(
    async (order, status, animar = true, volta = false) => {
      ocupado.current += 1;
      aplicar({ ...order, status }, animar);
      try {
        const resultado = await api.moveOrder(order.id, status);
        aplicar(resultado.order);
        avisarMovido(resultado, volta ? undefined : { de: order.status, desfazer: () => mover(resultado.order, order.status, true, true) });
      } catch (err) {
        aplicar(order);
        if (!onAuthError(err)) toast(err.message, 'error');
      } finally {
        ocupado.current -= 1;
        atualizarPainel();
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

  // Pelo botão é fácil errar: confirma antes das etapas que avisam o cliente.
  const avancar = useCallback(
    async (order, col) => {
      if (await podeMover(order, col)) mover(order, col.id);
    },
    [mover]
  );

  const abrir = useCallback((order) => abrirPedido(order.id, () => setModal(order)), []);
  const acoes = useAcoesPedido({ aplicar, tirar, mover: avancar, onAuthError });
  const recarregar = useCallback(() => load({ silent: true }), [load]);
  const { elemento: menuAberto, noPedido, noBotao } = useMenuPedido({ acoes, onAbrir: abrir, onMudou: recarregar, onAuthError });
  const menu = useMemo(() => ({ noPedido, noBotao }), [noPedido, noBotao]);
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
    atualizarPainel();
    toast(isNew ? `Pedido ${order.order_number} criado.` : `Pedido ${order.order_number} atualizado.`, 'success');
  };

  // Uma ação em vários pedidos, um por vez. `fazer` devolve o pedido novo, ou nada se saiu do
  // quadro; `voltar` faz o contrário e liga o "Desfazer".
  const emLote = async (lista, fazer, aviso, voltar) => {
    setEmAndamento({ feitos: 0, total: lista.length });
    ocupado.current += 1;
    let feitos = 0;
    try {
      for (const o of lista) {
        const novo = await fazer(o);
        if (novo) aplicar(novo);
        else tirar(o.id);
        feitos += 1;
        setEmAndamento({ feitos, total: lista.length });
      }
      toast(aviso(feitos), 'success', 8000, voltar && { rotulo: 'Desfazer', fazer: () => emLote(lista, voltar, () => 'Desfeito.') });
      return true;
    } catch (err) {
      if (!onAuthError(err)) toast(`Fiz ${feitos} de ${lista.length} e parei. ${err.message}`, 'error', 8000);
      return false;
    } finally {
      ocupado.current -= 1;
      setEmAndamento(null);
      atualizarPainel();
    }
  };
  const arquivar = (lista) => emLote(lista, (o) => api.archiveOrder(o.id, true).then(() => null), (n) => `${n} pedido${n > 1 ? 's arquivados' : ' arquivado'}.`, (o) => api.archiveOrder(o.id, false));

  const resolvidos = useMemo(() => orders.filter(resolvido), [orders]);
  const arquivarResolvidos = async () => {
    const n = resolvidos.length;
    const s = n > 1 ? 's' : '';
    if (await confirmar(`Arquivar ${n} pedido${s} entregue${s}, pago${s} e com nota fiscal?\n\nSai do quadro e continua em Arquivados.`, { acao: 'Arquivar' })) arquivar(resolvidos);
  };

  const teste = FILTROS.find((f) => f.id === filtro)?.teste;
  const visiveis = useMemo(() => orders.filter((o) => (!teste || teste(o)) && combina(o, search)).sort(porEntrega), [orders, teste, search]);
  const colunas = useMemo(() => COLUMNS.map((col) => ({ ...col, cards: visiveis.filter((o) => o.status === col.id) })), [visiveis]);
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
      !cards.length && <p className="text-[13px] text-slate-500 text-center py-8">{filtrando ? 'Nada com esse filtro' : 'Nenhum pedido'}</p>
    );

  const botaoArquivar = resolvidos.length > 0 && (
    <button onClick={arquivarResolvidos} disabled={Boolean(emAndamento)} className="btn btn-claro btn-p mx-2.5 mb-2.5">
      <Archive size={13} /> {emAndamento ? 'Arquivando…' : `Arquivar resolvidos (${resolvidos.length})`}
    </button>
  );
  const segmento = <Segmento rotulo="Visão dos pedidos" valor={visao} onTrocar={(id) => irPara(`board/${id}${filtro && id !== 'arquivados' ? `/${filtro}` : ''}`, { trocar: true })} opcoes={VISOES} />;

  if (visao === 'arquivados') {
    return (
      <div className="px-3 md:px-6 pb-6">
        <div className="pb-4">{segmento}</div>
        <Archived onAuthError={onAuthError} />
      </div>
    );
  }

  return (
    <div className={`${visao === 'lista' ? 'min-h-full' : 'md:h-full'} flex flex-col`}>
      <div className="px-3 md:px-6 pb-3 flex flex-wrap items-center gap-2.5">
        <div className="max-md:w-full mr-auto">{segmento}</div>
        <div className="relative max-md:flex-1 md:w-40 lg:w-60">
          <Search size={16} strokeWidth={1.7} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
          <input
            ref={buscaRef}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && (setSearch(''), e.currentTarget.blur())}
            placeholder="Filtrar pedidos"
            aria-label="Filtrar pedidos"
            title="Atalho: /"
            className="campo !rounded-full !pl-11 !pr-10"
          />
          {search && (
            <button onClick={() => setSearch('')} aria-label="Limpar busca" className="btn-icone absolute right-0.5 top-1/2 -translate-y-1/2">
              <X size={15} />
            </button>
          )}
        </div>
        <button onClick={() => setModal('new')} title="Atalho: N" className="btn btn-tinta max-sm:!px-3.5">
          <Plus size={16} /> <span>Novo<span className="max-sm:sr-only"> pedido</span></span>
        </button>
      </div>

      <div className="px-3 md:px-6 pb-4 flex items-center gap-4">
        <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]" role="group" aria-label="Filtros">
          {FILTROS.map((f) => {
            const n = orders.filter(f.teste).length;
            const ativo = filtro === f.id;
            if (!n && !ativo) return null; // filtro sem nada dentro só ocupa espaço
            return (
              <button
                key={f.id}
                onClick={() => setFiltro(ativo ? null : f.id)}
                aria-pressed={ativo}
                className={`btn btn-p shrink-0 ${ativo ? 'btn-tinta' : f.alerta ? 'bg-flame-50 text-flame-700 hover:border-flame-300' : 'btn-claro'}`}
              >
                {f.label} <span className="tabular-nums opacity-70">{numero(n)}</span>
              </button>
            );
          })}
          {filtrando && <button onClick={limpar} className="btn btn-nu btn-p shrink-0">Limpar</button>}
        </div>
        <p className="hidden lg:block ml-auto shrink-0 text-[13px] text-slate-500 tabular-nums">
          {carregou ? <>{numero(abertos)} em aberto</> : 'Carregando…'}
          {devido > 0 && <> · {numero(devido, reais(devido))} a receber</>}
        </p>
      </div>

      {falha && (
        <div role="alert" className="mx-3 md:mx-6 mb-3 flex items-center gap-3 rounded-2xl bg-flame-50 px-4 py-2.5 text-sm text-flame-700">
          <CloudOff size={16} className="shrink-0" />
          <span className="flex-1">{orders.length ? 'Sem conexão com o sistema. O quadro pode estar desatualizado.' : 'Não consegui carregar os pedidos.'}</span>
          <button onClick={() => load()} className="font-bold underline underline-offset-2">
            Tentar de novo
          </button>
        </div>
      )}

      {visao === 'lista' ? (
        <ListaPedidos pedidos={visiveis} carregando={loading && !orders.length} filtrando={filtrando} emAndamento={emAndamento} menu={menu} onAbrir={abrir} onAvancar={avancar} onLote={emLote} onArquivar={arquivar} />
      ) : visao === 'agenda' ? (
        <AgendaPedidos
          pedidos={visiveis}
          celular={celular}
          menu={menu}
          onAbrir={abrir}
          onNovo={(due_date) => setModal({ modelo: { due_date } })}
          onRemarcar={acoes.remarcar}
          onArrastar={(sim) => {
            ocupado.current += sim ? 1 : -1;
          }}
        />
      ) : celular ? (
        <>
          <div className="px-3 pb-3 grid grid-cols-4 gap-1.5" role="tablist" aria-label="Etapas">
            {colunas.map((col) => (
              <button
                key={col.id}
                role="tab"
                aria-selected={etapa === col.id}
                onClick={() => setEtapa(col.id)}
                className={`min-h-14 rounded-2xl border px-1 text-xs leading-tight transition-colors ${
                  etapa === col.id ? 'bg-brand-600 text-white border-transparent' : 'bg-white text-slate-600 border-black/5'
                }`}
              >
                <span className="block text-lg tabular-nums">{numero(col.cards.length)}</span>
                {col.curto}
              </button>
            ))}
          </div>
          {colunas
            .filter((col) => col.id === etapa)
            .map((col) => (
              <div key={col.id} className="flex flex-col">
                {col.id === 'entregue' && botaoArquivar}
                <div className="px-3 pb-4 space-y-2.5">
                  {col.cards.map((order) => (
                    <OrderCard key={order.id} order={order} onOpen={abrir} onAvancar={avancar} menu={menu} grande />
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
            <div className="flex-1 min-h-[24rem] overflow-x-auto px-3 md:px-6 pb-4">
              <div className="grid grid-cols-4 gap-4 min-w-[1040px] h-full">
                {colunas.map((col) => (
                  <div key={col.id} className="flex flex-col min-h-0 bg-black/[0.03] border border-black/5 rounded-[1.5rem] max-h-full">
                    <div className="flex items-center gap-2 px-4 pt-3.5 pb-3">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${col.color}`} />
                      <h2 className="text-sm font-bold text-brand-950 truncate">{col.title}</h2>
                      <span className="text-sm text-slate-500 tabular-nums">{numero(col.cards.length)}</span>
                      {col.whatsapp && (
                        <span title="Ao soltar um pedido aqui, o cliente recebe o aviso automático no WhatsApp" className="text-slate-400">
                          <MessageCircle size={13} />
                        </span>
                      )}
                      {col.cards.length > 0 && col.id !== 'entregue' && (
                        <span className="ml-auto text-xs text-slate-500 tabular-nums whitespace-nowrap">{numero(soma(col.cards), reais(soma(col.cards)))}</span>
                      )}
                    </div>
                    {col.id === 'entregue' && botaoArquivar}
                    <Droppable droppableId={col.id}>
                      {(provided, snapshot) => (
                        <div
                          ref={provided.innerRef}
                          {...provided.droppableProps}
                          data-coluna={col.id}
                          className={`flex-1 overflow-y-auto px-2.5 pb-2.5 space-y-2.5 rounded-b-[1.5rem] transition-colors ${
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
                                  <OrderCard order={order} dragging={snap.isDragging} onOpen={abrir} onAvancar={avancar} menu={menu} />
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
        </>
      )}

      {menuAberto}
      {modal && (
        <OrderModal
          order={modal === 'new' || modal.modelo ? null : modal}
          modelo={modal.modelo}
          onClose={() => {
            fechar();
            load({ silent: true }); // anexos incluídos dentro do pedido
            atualizarPainel();
          }}
          onSaved={handleSaved}
          onMoved={(resultado) => {
            aplicar(resultado.order);
            avisarMovido(resultado);
            atualizarPainel();
          }}
          onDeleted={(order) => {
            setModal(null);
            tirar(order.id);
            atualizarPainel();
            toast(`Pedido ${order.order_number} excluído.`, 'info');
          }}
          onArchived={(order) => {
            setModal(null);
            tirar(order.id);
            atualizarPainel();
            toast(`Pedido ${order.order_number} arquivado.`, 'info');
          }}
          onAuthError={onAuthError}
        />
      )}
    </div>
  );
}

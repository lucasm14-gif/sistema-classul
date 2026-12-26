import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, CornerDownLeft, Keyboard, Moon, Package, Plus, Search, UserRound, Zap } from 'lucide-react';
import { comandosDoPedido, useAcoesPedido } from '../acoesPedido';
import { api } from '../api';
import { COLUMNS } from '../constants';
import { combina, normalizar, prazo, resumoProduto } from '../pedidos';
import { lembrar, recentes } from '../recentes';
import { toggleTheme } from '../theme';
import { ClientModal } from './Clients';
import PedidoEmJanela from './PedidoEmJanela';
import { useToast } from './Toast';

const MAX = 6;
// Fica entre uma abertura e outra: a lista aparece na hora e se atualiza por baixo.
let guardado = { pedidos: [], clientes: [] };

const avisarQuadro = () => window.dispatchEvent(new Event('classul-orders-changed'));

// Busca em todo o sistema (Ctrl/⌘ + K): pedidos (inclusive arquivados), clientes, telas e
// ações. Com a seta para a direita em um pedido, a lista vira o que dá para fazer com ele.
export default function BuscaGeral({ aberta, onFechar, telas, onIr, onAtalhos, onAuthError }) {
  const [termo, setTermo] = useState('');
  const [dados, setDados] = useState(guardado);
  const [carregando, setCarregando] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const [alvo, setAlvo] = useState(null); // pedido que vai receber a ação
  const [janela, setJanela] = useState(null); // { pedido } | { modelo } | {} (novo)
  const [cliente, setCliente] = useState(null);
  const listaRef = useRef(null);
  const campoRef = useRef(null);
  const toast = useToast();
  const acoes = useAcoesPedido({ aplicar: avisarQuadro, tirar: avisarQuadro, onAuthError });

  useEffect(() => {
    if (!aberta) return undefined;
    let cancelado = false;
    setTermo('');
    setAtivo(0);
    setAlvo(null);
    setCarregando(true);
    Promise.all([api.listOrders(), api.listOrders(true), api.listClients()])
      .then(([abertos, arquivados, clientes]) => {
        guardado = { pedidos: [...abertos.reverse(), ...arquivados.reverse()], clientes };
        if (!cancelado) setDados(guardado);
      })
      .catch((err) => {
        if (!cancelado && !onAuthError(err)) toast(err.message, 'error');
      })
      .finally(() => !cancelado && setCarregando(false));
    return () => {
      cancelado = true;
    };
  }, [aberta, onAuthError, toast]);

  const grupos = useMemo(() => {
    const t = normalizar(termo);
    if (alvo) {
      const comandos = comandosDoPedido(alvo, acoes, { abrir: (o) => setJanela({ pedido: o }), repetir: (o) => setJanela({ modelo: o }) });
      return [{ nome: 'O que fazer', itens: comandos.filter((c) => normalizar(c.titulo).includes(t)) }].filter((g) => g.itens.length);
    }
    const digitos = t.replace(/\D/g, '');
    const doPedido = (o) => ({
      id: `p-${o.id}`,
      titulo: o.customer_name,
      sub: [o.order_number, o.archived ? 'Arquivado' : COLUMNS.find((c) => c.id === o.status)?.title, resumoProduto(o), prazo(o)?.texto].filter(Boolean).join(' · '),
      Icone: Package,
      pedido: o,
      fazer: () => setJanela({ pedido: o })
    });
    const doCliente = (c) => ({
      id: `c-${c.id}`,
      titulo: c.name,
      sub: [c.company, c.phone, `${c.orders_count || 0} pedido${Number(c.orders_count) === 1 ? '' : 's'}`].filter(Boolean).join(' · '),
      Icone: UserRound,
      fazer: () => {
        lembrar('cliente', c.id);
        setCliente(c);
      }
    });
    const comandos = [
      { id: 'a-novo', titulo: 'Novo pedido', Icone: Plus, fazer: () => setJanela({}) },
      { id: 'a-tema', titulo: 'Trocar entre claro e escuro', Icone: Moon, fazer: toggleTheme },
      { id: 'a-atalhos', titulo: 'Atalhos do teclado', Icone: Keyboard, fazer: onAtalhos },
      ...telas.map((x) => ({ id: `t-${x.id}`, titulo: x.label, Icone: x.icon, fazer: () => onIr(x.id) }))
    ].filter((a) => normalizar(a.titulo).includes(t));
    if (!t) {
      const vistos = recentes()
        .map(({ tipo, id }) => {
          const x = (tipo === 'pedido' ? dados.pedidos : dados.clientes).find((y) => y.id === id);
          return x && (tipo === 'pedido' ? doPedido(x) : doCliente(x));
        })
        .filter(Boolean);
      return [
        { nome: 'Abertos há pouco', itens: vistos.slice(0, 4) },
        { nome: 'Ir para', itens: comandos }
      ].filter((g) => g.itens.length);
    }
    const clientes = dados.clientes.filter(
      (c) => normalizar(c.name).includes(t) || normalizar(c.company).includes(t) || (digitos.length >= 4 && !/[a-z]/.test(t) && String(c.phone || '').includes(digitos))
    );
    return [
      { nome: 'Pedidos', itens: dados.pedidos.filter((o) => combina(o, termo)).slice(0, MAX).map(doPedido) },
      { nome: 'Clientes', itens: clientes.slice(0, MAX).map(doCliente) },
      { nome: 'Ir para', itens: comandos }
    ].filter((g) => g.itens.length);
  }, [termo, alvo, dados, telas, acoes, onIr, onAtalhos]);

  const itens = grupos.flatMap((g) => g.itens);
  const escolhido = Math.min(ativo, Math.max(0, itens.length - 1));

  useEffect(() => {
    listaRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [escolhido, termo, alvo]);

  const executar = (item) => {
    if (!item) return;
    onFechar();
    item.fazer();
  };
  // Entra nas ações de um pedido, ou volta para a busca (null).
  const mirar = (o) => {
    setAlvo(o);
    setTermo('');
    setAtivo(0);
    campoRef.current?.focus();
  };

  const onKeyDown = (e) => {
    const { selectionStart, value } = e.currentTarget;
    const noFim = selectionStart === value.length;
    if (!alvo && itens[escolhido]?.pedido && ((e.key === 'ArrowRight' && noFim) || (e.key === 'Tab' && !e.shiftKey))) mirar(itens[escolhido].pedido);
    else if (alvo && !value && (e.key === 'Backspace' || e.key === 'ArrowLeft' || e.key === 'Escape')) mirar(null);
    else if (e.key === 'ArrowDown') setAtivo(itens.length ? (escolhido + 1) % itens.length : 0);
    else if (e.key === 'ArrowUp') setAtivo(itens.length ? (escolhido - 1 + itens.length) % itens.length : 0);
    else if (e.key === 'Enter' && !e.nativeEvent.isComposing) executar(itens[escolhido]);
    else if (e.key === 'Escape') onFechar();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <>
      {aberta &&
        createPortal(
          <div
            className="fixed inset-0 z-50 bg-brand-950/60 flex justify-center items-start p-2 sm:p-4 sm:pt-[12vh]"
            onMouseDown={(e) => e.target === e.currentTarget && onFechar()}
          >
            <div role="dialog" aria-modal="true" aria-label="Buscar em tudo" className="w-full max-w-xl max-h-[70dvh] flex flex-col bg-white rounded-3xl border border-black/5 shadow-2xl overflow-hidden">
              <div className="flex items-center gap-3 px-5 border-b border-black/5">
                {alvo ? (
                  <button onClick={() => mirar(null)} aria-label="Voltar para a busca" className="btn-icone -ml-2.5 !w-9 !h-9"><ArrowLeft size={17} /></button>
                ) : (
                  <Search size={17} className="text-slate-400 shrink-0" />
                )}
                {alvo && <span className="selo shrink-0 max-w-[45%] !py-1"><span className="truncate">{alvo.customer_name}</span></span>}
                <input
                  ref={campoRef}
                  autoFocus
                  role="combobox"
                  aria-expanded="true"
                  aria-controls="busca-geral-lista"
                  aria-activedescendant={itens[escolhido]?.id}
                  value={termo}
                  onChange={(e) => {
                    setTermo(e.target.value);
                    setAtivo(0);
                  }}
                  onKeyDown={onKeyDown}
                  placeholder={alvo ? 'O que fazer com ele?' : 'Cliente, pedido, telefone, código ou tela'}
                  className="busca-geral flex-1 min-w-0 py-4 text-base bg-transparent outline-none"
                />
                <button onClick={onFechar} className="text-xs font-bold text-slate-500 hover:text-brand-950 py-2">
                  Fechar
                </button>
              </div>
              <div ref={listaRef} id="busca-geral-lista" role="listbox" aria-label="Resultados" className="overflow-y-auto p-2">
                {grupos.map((g) => (
                  <div key={g.nome} role="group" aria-label={g.nome} className="mb-1">
                    <p className="px-3 pt-2 pb-1 text-xs font-medium text-slate-400">{g.nome}</p>
                    {g.itens.map((item) => {
                      const sel = item === itens[escolhido];
                      return (
                        <div
                          key={item.id}
                          id={item.id}
                          role="option"
                          aria-selected={sel}
                          onMouseMove={() => !sel && setAtivo(itens.indexOf(item))}
                          onClick={() => executar(item)}
                          className={`flex items-center gap-3 min-h-11 px-3 py-1.5 rounded-xl cursor-pointer ${sel ? 'bg-brand-100' : ''}`}
                        >
                          <item.Icone size={16} strokeWidth={1.7} className="shrink-0 text-slate-500" />
                          <span className="flex-1 min-w-0">
                            <span className="block text-sm font-bold text-brand-950 truncate">{item.titulo}</span>
                            {item.sub && <span className="block text-xs text-slate-500 truncate">{item.sub}</span>}
                          </span>
                          {item.pedido && (
                            <button
                              type="button"
                              tabIndex={-1}
                              onClick={(e) => {
                                e.stopPropagation();
                                mirar(item.pedido);
                              }}
                              aria-label={`Ações do pedido de ${item.titulo}`}
                              className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-2.5 min-h-8 text-xs text-slate-500 hover:text-brand-950 hover:bg-white ${sel ? '' : 'md:opacity-0'}`}
                            >
                              <Zap size={13} strokeWidth={1.8} /> Ações <kbd className="tecla hidden md:inline-flex">→</kbd>
                            </button>
                          )}
                          {sel && <CornerDownLeft size={14} className="hidden md:block text-slate-400 shrink-0" />}
                        </div>
                      );
                    })}
                  </div>
                ))}
                {!itens.length && (
                  <p className="text-sm text-slate-500 text-center py-10">{carregando ? 'Buscando…' : `Nada encontrado para "${termo}".`}</p>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {janela && <PedidoEmJanela {...janela} onFechar={() => setJanela(null)} onMudou={avisarQuadro} onAuthError={onAuthError} />}
      {cliente && (
        <ClientModal
          client={cliente}
          onClose={() => setCliente(null)}
          onSaved={(c) => {
            setCliente(null);
            toast(`Cliente "${c.name}" atualizado.`, 'success');
          }}
          onDeleted={(c) => {
            setCliente(null);
            toast(`Cliente "${c.name}" excluído.`, 'info');
          }}
          onAuthError={onAuthError}
        />
      )}
    </>
  );
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { api } from '../api';
import { etapaDe, proximaEtapa } from '../acoesPedido';
import { confirmar } from '../confirmar';
import { addDaysISO, formatBRL, parseBRL, todayISO } from '../constants';
import { atrasado, prazo, quitado, resumoProduto, textoParado } from '../pedidos';
import { Vazio } from '../ui';
import { BotaoMenu } from './MenuPedido';
import { Selos, TOM_PRAZO } from './OrderCard';

const reais = (lista) => formatBRL(lista.reduce((s, o) => s + parseBRL(o.value), 0).toFixed(2).replace('.', ','));
const contar = (n) => `${n} pedido${n > 1 ? 's' : ''}`;

// Em que grupo de prazo o pedido entra. A ordem aqui é a da tela.
function grupos() {
  const hoje = todayISO();
  const semana = addDaysISO(hoje, 7);
  const aberto = (o) => o.status !== 'entregue';
  return [
    ['Atrasados', atrasado],
    ['Hoje', (o) => aberto(o) && o.due_date === hoje],
    ['Próximos 7 dias', (o) => aberto(o) && o.due_date > hoje && o.due_date <= semana],
    ['Mais adiante', (o) => aberto(o) && o.due_date > semana],
    ['Sem data', (o) => aberto(o) && !o.due_date],
    ['Entregues', (o) => !aberto(o)]
  ];
}

function Marca({ marcado, parcial = false, onTrocar, rotulo }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current.indeterminate = parcial;
  }, [parcial]);
  return (
    <label className="shrink-0 w-11 h-11 flex items-center justify-center cursor-pointer">
      <input ref={ref} type="checkbox" checked={marcado} onChange={onTrocar} aria-label={rotulo} className="marca" />
    </label>
  );
}

// Os pedidos em linhas, por prazo, com ações em vários de uma vez. Pronto e Entregue ficam
// de fora do lote de propósito: cada um pode mandar WhatsApp para o cliente.
export default function ListaPedidos({ pedidos, carregando, filtrando, emAndamento, menu, onAbrir, onAvancar, onLote, onArquivar }) {
  const [marcados, setMarcados] = useState(() => new Set());
  const blocos = useMemo(
    () =>
      grupos()
        .map(([nome, teste]) => ({ nome, lista: pedidos.filter(teste) }))
        .filter((g) => g.lista.length),
    [pedidos]
  );
  // só vale o que está à vista: filtro trocado não deixa pedido marcado escondido
  const selecao = pedidos.filter((o) => marcados.has(o.id));
  const novos = selecao.filter((o) => o.status === 'novo');
  const devendo = selecao.filter((o) => !quitado(o));

  const trocar = (ids, ligar) =>
    setMarcados((s) => {
      const n = new Set(s);
      ids.forEach((id) => (ligar ? n.add(id) : n.delete(id)));
      return n;
    });
  const limpar = () => setMarcados(new Set());
  const lote = async (lista, fazer, aviso, voltar) => {
    if (await onLote(lista, fazer, aviso, voltar)) limpar();
  };
  const arquivar = async () => {
    const abertos = selecao.filter((o) => o.status !== 'entregue').length;
    const texto = `Arquivar ${contar(selecao.length)}?\n\n${abertos ? `${abertos === selecao.length ? 'Nenhum deles está' : `${abertos} não ${abertos > 1 ? 'estão' : 'está'}`} como Entregue. ` : ''}Sai do quadro sem mandar mensagem e continua em Arquivados.`;
    if (!(await confirmar(texto, { acao: 'Arquivar' }))) return;
    if (await onArquivar(selecao)) limpar();
  };

  if (!blocos.length) {
    return (
      <div className="px-3 md:px-6 pb-6">
        <div className="cartao">
          <Vazio titulo={carregando ? 'Carregando os pedidos…' : filtrando ? 'Nenhum pedido com esse filtro' : 'Nenhum pedido no quadro'} />
        </div>
      </div>
    );
  }

  return (
    <div className="px-3 md:px-6 pb-6">
      <div className="cartao overflow-clip">
        {blocos.map(({ nome, lista }) => {
          const n = lista.filter((o) => marcados.has(o.id)).length;
          return (
            <section key={nome} aria-label={nome} className="border-b border-black/5 last:border-0">
              <header className="flex items-center pl-1.5 pr-5 pt-2">
                <Marca marcado={n === lista.length} parcial={n > 0 && n < lista.length} onTrocar={() => trocar(lista.map((o) => o.id), n < lista.length)} rotulo={`Marcar todos em ${nome}`} />
                <h2 className={`text-sm font-bold ${nome === 'Atrasados' ? 'text-flame-600' : 'text-brand-950'}`}>{nome}</h2>
                <span className="ml-2 text-sm text-slate-500 tabular-nums">{lista.length}</span>
                <span className="ml-auto text-xs text-slate-500 tabular-nums">{reais(lista)}</span>
              </header>
              <ul className="pb-2">
                {lista.map((o) => {
                  const proxima = proximaEtapa(o);
                  const p = prazo(o);
                  const etapa = etapaDe(o.status);
                  return (
                    <li key={o.id} data-pedido={o.id} data-etapa={o.status} onContextMenu={menu.noPedido(o)} className={`flex items-center pl-1.5 pr-3 transition-colors ${marcados.has(o.id) ? 'bg-brand-50' : 'hover:bg-black/[0.02]'}`}>
                      <Marca marcado={marcados.has(o.id)} onTrocar={() => trocar([o.id], !marcados.has(o.id))} rotulo={`Marcar o pedido de ${o.customer_name}`} />
                      <button onClick={() => onAbrir(o)} className="flex-1 min-w-0 py-2.5 pr-3 text-left grid gap-x-4 gap-y-1 items-center grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_9rem_9rem_7rem_7.5rem]">
                        <span className="min-w-0">
                          <span className="block text-[15px] font-bold text-brand-950 truncate">{o.customer_name}</span>
                          <span className="block text-[13px] text-slate-500 truncate">{[o.order_number, resumoProduto(o), textoParado(o)].filter(Boolean).join(' · ')}</span>
                        </span>
                        <span className="hidden lg:flex items-center gap-2 text-[13px] text-slate-600"><i className={`w-2 h-2 rounded-full ${etapa.color}`} /> {etapa.title}</span>
                        <span className="justify-self-end lg:justify-self-start">{p && <span className={`selo ${TOM_PRAZO[p.tom]}`}>{p.texto}</span>}</span>
                        <span className="lg:text-right text-[13px] text-brand-950 tabular-nums">{o.value ? formatBRL(o.value) : <span className="text-slate-500">Sem valor</span>}</span>
                        <span className="flex gap-1 justify-self-end lg:justify-self-start"><Selos order={o} /></span>
                      </button>
                      {proxima && (
                        <button onClick={() => onAvancar(o, proxima)} aria-label={`Mover o pedido de ${o.customer_name} para ${proxima.title}`} className="btn btn-claro btn-p shrink-0 hidden sm:inline-flex w-32">
                          {proxima.title} <ArrowRight size={13} />
                        </button>
                      )}
                      <BotaoMenu pedido={o} onClick={menu.noBotao(o)} className="!w-9 !h-9 ml-0.5" />
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      {selecao.length > 0 && (
        <div role="region" aria-label="Ações nos pedidos marcados" className="ink border sticky bottom-3 z-10 mt-4 mx-auto w-fit max-w-full flex flex-wrap items-center gap-1.5 rounded-[1.6rem] p-2 pl-5 shadow-2xl">
          <p className="mr-3 text-[13px] text-brand-950 tabular-nums">
            {emAndamento ? `Fazendo ${emAndamento.feitos} de ${emAndamento.total}…` : <>{contar(selecao.length)} <span className="text-slate-500">{reais(selecao)}</span></>}
          </p>
          <fieldset disabled={Boolean(emAndamento)} className="contents">
            {novos.length > 0 && (
              <button onClick={() => lote(novos, (o) => api.moveOrder(o.id, 'producao').then((r) => r.order), (n) => `${contar(n)} em produção.`, (o) => api.moveOrder(o.id, 'novo').then((r) => r.order))} className="btn btn-claro btn-p">Mandar para produção</button>
            )}
            <label className="btn btn-claro btn-p relative overflow-hidden">
              Nova data
              <input
                type="date"
                min={todayISO()}
                aria-label="Nova data de entrega"
                onClick={(e) => e.currentTarget.showPicker?.()}
                onChange={(e) => e.target.value && lote(selecao, (o) => api.updateOrder(o.id, { due_date: e.target.value }), (n) => `Data nova em ${contar(n)}.`, (o) => api.updateOrder(o.id, { due_date: o.due_date || '' }))}
                className="absolute inset-0 opacity-0 cursor-pointer"
              />
            </label>
            {devendo.length > 0 && (
              <button
                onClick={async () => {
                  if (await confirmar(`Marcar ${contar(devendo.length)} como pago?\n\nSoma ${reais(devendo)}.`, { acao: 'Marcar como pago' })) lote(devendo, (o) => api.updateOrder(o.id, { payment_status: 'pago' }), (n) => `${contar(n)} como pago.`, (o) => api.updateOrder(o.id, { payment_status: o.payment_status || 'pendente' }));
                }}
                className="btn btn-claro btn-p"
              >
                Marcar pago
              </button>
            )}
            <button onClick={arquivar} className="btn btn-claro btn-p">Arquivar</button>
            <button onClick={limpar} aria-label="Desmarcar todos" title="Desmarcar todos" className="btn-icone !w-9 !h-9"><X size={16} /></button>
          </fieldset>
        </div>
      )}
    </div>
  );
}

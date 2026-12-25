import React, { Suspense, lazy, useCallback, useMemo, useState } from 'react';
import { ArrowRight, ChevronRight, Plus } from 'lucide-react';
import { api } from '../api';
import { COLUMNS, addDaysISO, describeDay, formatBRL, formatPickupTime, parseBRL, todayISO } from '../constants';
import { atrasado, porEntrega, prazo, quitado, resumoProduto } from '../pedidos';
import { etapaDe, podeMover, proximaEtapa, useAvisarMovido } from '../acoesPedido';
import { ACAO, assunto, demorando, quem, resumo } from '../fila';
import { atualizarPainel, usePainel } from '../painel';
import { irPara } from '../rota';
import { haQuanto } from '../ui';
import { usePolling } from '../usePolling';
import { Rolagem, seguirLuz } from './interativos';
import PedidoEmJanela from './PedidoEmJanela';
import { useToast } from './Toast';

const RevisaoPedidos = lazy(() => import('./RevisaoPedidos'));

const reais = (lista) => formatBRL(lista.reduce((s, o) => s + parseBRL(o.value), 0).toFixed(2).replace('.', ','));
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// Junta os trechos com vírgulas e um "e" no fim.
const frase = (partes) =>
  partes.map((p, i) => (
    <React.Fragment key={p.key}>
      {i > 0 && ' '}
      <span className="sm:whitespace-nowrap">{i > 0 && i === partes.length - 1 && 'e '}{p}{i < partes.length - 2 && ','}{i === partes.length - 1 && '.'}</span>
    </React.Fragment>
  ));

function PrecisaDeVoce({ fila }) {
  const mostra = fila.slice(0, 6);
  return (
    <section className="cartao overflow-hidden" aria-labelledby="precisa">
      <header className="flex items-center gap-3 px-5 sm:px-6 pt-5 pb-3">
        <h2 id="precisa" className="mr-auto text-[17px] font-bold text-brand-950">Precisa de você</h2>
        {fila.length > mostra.length && (
          <button onClick={() => irPara('atendimento/fila')} className="btn btn-nu btn-p -mr-3">
            Ver os {fila.length}
          </button>
        )}
      </header>
      {mostra.length ? (
        <ul className="px-2 sm:px-3 pb-3">
          {mostra.map((item) => (
            <li key={item.id}>
              <button
                onClick={() => irPara(`atendimento/fila/${item.id}`)}
                className="group w-full flex items-center gap-4 rounded-2xl px-3 py-3 text-left hover:bg-black/[0.035] transition-colors"
              >
                <span className="flex-1 min-w-0">
                  <span className="flex flex-col sm:flex-row sm:items-baseline sm:gap-2">
                    <span className="text-[15px] font-bold text-brand-950 truncate">{quem(item)}</span>
                    <span className="shrink-0 text-xs text-slate-500">{assunto(item)}</span>
                  </span>
                  <span className="mt-0.5 block text-[13px] leading-snug text-slate-500 truncate">{resumo(item)}</span>
                </span>
                <span className={`hidden sm:block shrink-0 text-xs tabular-nums ${demorando(item) ? 'font-bold text-flame-600' : 'text-slate-500'}`}>{haQuanto(item.desde)}</span>
                <span className="btn btn-claro btn-p shrink-0 group-hover:border-brand-400">{ACAO[item.tipo] || 'Abrir'}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 sm:px-6 pb-6 text-[13px] leading-relaxed text-slate-500 max-w-md">
          Nada esperando você. Dúvidas de clientes, artes e notas para aprovar aparecem aqui assim que chegam.
        </p>
      )}
    </section>
  );
}

function Linha({ o, onAbrir, onMover, movendo }) {
  const proxima = proximaEtapa(o);
  const p = prazo(o);
  return (
    <li className="group flex items-center gap-2 rounded-2xl hover:bg-white/[0.06] transition-colors">
      <button onClick={() => onAbrir(o)} className="flex-1 min-w-0 flex items-center gap-3.5 pl-3 py-2.5 text-left">
        <span className="w-11 shrink-0 font-mono text-xs text-slate-500">
          {atrasado(o) ? o.due_date.slice(5).split('-').reverse().join('/') : o.pickup_time ? formatPickupTime(o.pickup_time) : '–'}
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-bold text-brand-950 truncate">{o.customer_name}</span>
          <span className="block text-xs text-slate-500 truncate">
            {[resumoProduto(o), etapaDe(o.status)?.title, atrasado(o) && p?.texto.toLowerCase()].filter(Boolean).join(' · ')}
          </span>
        </span>
      </button>
      {proxima && (
        <button
          onClick={() => onMover(o, proxima)}
          disabled={movendo}
          title={`Mover para ${proxima.title}`}
          aria-label={`Mover o pedido de ${o.customer_name} para ${proxima.title}`}
          className="btn btn-claro btn-p shrink-0 mr-1.5"
        >
          {proxima.title} <ArrowRight size={13} />
        </button>
      )}
    </li>
  );
}

// Semana em faixa: o dia escolhido abre a lista embaixo. Atrasados têm lugar próprio.
function Entregas({ pedidos, dia, onDia, onAbrir, onMover, movendo, onRevisar }) {
  const hoje = todayISO();
  const pendentes = useMemo(() => pedidos.filter((o) => o.status !== 'entregue').sort(porEntrega), [pedidos]);
  const atrasados = pendentes.filter(atrasado);
  const dias = Array.from({ length: 7 }, (_, n) => {
    const iso = addDaysISO(hoje, n);
    return { iso, n: pendentes.filter((o) => o.due_date === iso).length, ...describeDay(iso) };
  });
  const lista = dia === 'atrasados' ? atrasados : pendentes.filter((o) => o.due_date === dia);
  const escolhido = dias.find((d) => d.iso === dia);
  const semData = pendentes.filter((o) => !o.due_date).length;

  return (
    <section className="ink border rounded-[1.75rem] p-3 sm:p-4 flex flex-col" aria-labelledby="entregas">
      <header className="flex items-center gap-3 px-2 pt-1 pb-3">
        <h2 id="entregas" className="mr-auto text-[17px] font-bold text-brand-950">Entregas</h2>
        {atrasados.length > 0 && (
          <button
            onClick={() => onDia('atrasados')}
            aria-pressed={dia === 'atrasados'}
            className={`btn btn-p ${dia === 'atrasados' ? 'bg-flame-600 text-[#0a0a0b]' : 'text-flame-600 border-flame-600/40 hover:border-flame-600'}`}
          >
            {plural(atrasados.length, 'atrasado', 'atrasados')}
          </button>
        )}
      </header>

      <div className="grid grid-cols-7 gap-1" role="group" aria-label="Dia da entrega">
        {dias.map((d) => {
          const sel = d.iso === dia;
          return (
            <button
              key={d.iso}
              onClick={() => onDia(d.iso)}
              aria-pressed={sel}
              aria-label={`${d.rel || d.weekday} ${d.dayMonth}, ${plural(d.n, 'entrega', 'entregas')}`}
              className={`flex flex-col items-center gap-1 rounded-2xl py-2.5 transition-colors ${sel ? 'bg-brand-600' : 'hover:bg-white/[0.07]'}`}
            >
              <span className={`text-[11px] ${sel ? '' : 'text-slate-500'}`}>{d.rel === 'Hoje' ? 'hoje' : d.weekday.slice(0, 3).toLowerCase()}</span>
              <span className={`text-lg leading-none tabular-nums ${d.n || sel ? 'font-bold' : 'text-slate-400'}`}>{Number(d.iso.slice(8))}</span>
              <span className="flex h-1.5 items-center gap-[3px]" aria-hidden="true">
                {Array.from({ length: Math.min(d.n, 4) }, (_, i) => (
                  <i key={i} className={`w-1 h-1 rounded-full ${sel ? 'bg-current' : 'bg-brand-600'}`} />
                ))}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-3 px-3 pt-4 pb-1.5">
        <p className="mr-auto text-xs text-slate-500">
          {dia === 'atrasados' ? 'Passaram da data' : `${escolhido?.rel || escolhido?.weekday}, ${escolhido?.dayMonth}`}
        </p>
        {dia === 'atrasados' && (
          <button onClick={() => onRevisar(atrasados)} className="btn btn-claro btn-p">Revisar um a um</button>
        )}
      </div>
      {lista.length ? (
        <ul className="max-h-[21rem] overflow-y-auto -mx-1">
          {lista.map((o) => (
            <Linha key={o.id} o={o} onAbrir={onAbrir} onMover={onMover} movendo={movendo === o.id} />
          ))}
        </ul>
      ) : (
        <p className="px-3 pt-1 pb-3 text-[13px] text-slate-500">Nenhuma entrega marcada para este dia.</p>
      )}
      {semData > 0 && (
        <button onClick={() => irPara('board/lista/sem-data')} className="mt-auto flex items-center gap-1 self-start px-3 pt-3 pb-1 text-xs text-slate-500 hover:text-brand-950 transition-colors">
          {plural(semData, 'pedido sem data', 'pedidos sem data')} <ChevronRight size={13} />
        </button>
      )}
    </section>
  );
}

function Caminho({ pedidos }) {
  const devendo = pedidos.filter((o) => !quitado(o) && parseBRL(o.value) > 0);
  return (
    <section onPointerMove={seguirLuz} className="cartao xl:col-span-2 grid grid-cols-2 sm:grid-cols-5 overflow-hidden" aria-label="Pedidos por etapa">
      {COLUMNS.map((c) => {
        const lista = pedidos.filter((o) => o.status === c.id);
        return (
          <button key={c.id} onClick={() => irPara('board')} className="luz px-5 py-4 text-left border-b sm:border-b-0 sm:border-r border-black/5">
            <span className="flex items-center gap-2 text-xs text-slate-500">
              <i className={`w-2 h-2 rounded-full ${c.color}`} /> {c.curto}
            </span>
            <span className="mt-1.5 block text-2xl leading-none text-brand-950 tabular-nums"><Rolagem texto={lista.length} /></span>
          </button>
        );
      })}
      <button onClick={() => irPara('board/lista/receber')} className="luz col-span-2 sm:col-span-1 px-5 py-4 text-left">
        <span className="block text-xs text-slate-500">A receber</span>
        <span className="mt-1.5 block text-lg leading-[1.35] text-brand-950 tabular-nums whitespace-nowrap"><Rolagem texto={reais(devendo)} /></span>
      </button>
    </section>
  );
}

export default function Hoje({ onAuthError }) {
  const [pedidos, setPedidos] = useState(null);
  const [dia, setDia] = useState(todayISO);
  const [modal, setModal] = useState(null); // null | 'new' | pedido
  const [revisar, setRevisar] = useState(null);
  const [movendo, setMovendo] = useState(null);
  const { painel, falha } = usePainel();
  const toast = useToast();
  const avisarMovido = useAvisarMovido();

  const load = useCallback(
    async ({ silent } = {}) => {
      try {
        setPedidos(await api.listOrders());
      } catch (err) {
        if (!onAuthError(err) && !silent) toast(err.message, 'error');
      }
    },
    [onAuthError, toast]
  );
  usePolling(load);

  const mudou = () => {
    load({ silent: true });
    atualizarPainel();
  };
  const mover = async (o, col) => {
    if (!(await podeMover(o, col))) return;
    setMovendo(o.id);
    try {
      const r = await api.moveOrder(o.id, col.id);
      setPedidos((l) => l.map((x) => (x.id === o.id ? { ...x, ...r.order } : x)));
      avisarMovido(r);
      atualizarPainel();
    } catch (err) {
      if (!onAuthError(err)) toast(err.message, 'error');
    } finally {
      setMovendo(null);
    }
  };

  const fila = painel?.fila || [];
  const lista = pedidos || [];
  const atrasados = lista.filter(atrasado);
  const paraHoje = lista.filter((o) => o.status !== 'entregue' && o.due_date === todayISO());
  const perguntas = fila.filter((i) => i.tipo === 'pergunta').length;
  const resto = fila.length - perguntas;
  const link = (key, texto, fazer, alerta) => (
    <button key={key} onClick={fazer} className={alerta ? 'alerta' : ''}>
      {texto}
    </button>
  );
  const partes = [
    perguntas > 0 && link('p', plural(perguntas, 'pergunta para responder', 'perguntas para responder'), () => irPara('atendimento/fila'), true),
    resto > 0 && link('r', plural(resto, 'item para conferir', 'itens para conferir'), () => irPara('atendimento/fila')),
    paraHoje.length > 0 && link('h', plural(paraHoje.length, 'entrega para hoje', 'entregas para hoje'), () => setDia(todayISO())),
    atrasados.length > 0 && link('a', plural(atrasados.length, 'pedido atrasado', 'pedidos atrasados'), () => setDia('atrasados'))
  ].filter(Boolean);
  const pronto = painel && pedidos;

  return (
    <div className="px-4 md:px-6 pb-6 animate-fade-up">
      <div className="flex flex-wrap items-end gap-x-8 gap-y-4 pb-6 pt-0.5">
        <p className="frase flex-1 min-w-[17rem] max-w-3xl">
          {!pronto ? (falha ? 'Não consegui carregar o dia. Confira a internet.' : 'Olhando o que chegou…') : partes.length ? <>Você tem {frase(partes)}</> : 'Tudo em dia. Nada esperando você agora.'}
        </p>
        <button onClick={() => setModal('new')} className="btn btn-tinta sm:ml-auto">
          <Plus size={16} /> Novo pedido
        </button>
      </div>

      {pronto && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <PrecisaDeVoce fila={fila} />
          <Entregas pedidos={lista} dia={dia} onDia={setDia} onAbrir={setModal} onMover={mover} movendo={movendo} onRevisar={setRevisar} />
          <Caminho pedidos={lista} />
        </div>
      )}

      {revisar && (
        <Suspense fallback={null}>
          <RevisaoPedidos
            pedidos={revisar}
            onFechar={() => {
              setRevisar(null);
              setDia(todayISO());
              mudou();
            }}
            onAuthError={onAuthError}
          />
        </Suspense>
      )}
      {modal && <PedidoEmJanela pedido={modal === 'new' ? null : modal} onFechar={() => setModal(null)} onMudou={() => load({ silent: true })} onAuthError={onAuthError} />}
    </div>
  );
}

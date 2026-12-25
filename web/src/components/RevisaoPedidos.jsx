import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Archive, ArrowLeft, CheckCheck, PackageCheck, SkipForward, X } from 'lucide-react';
import { api } from '../api';
import { addDaysISO, describeDay, formatBRL, todayISO } from '../constants';
import { etapaDe, podeMover, useAvisarMovido } from '../acoesPedido';
import { prazo, resumoProduto, somaDiasUteis } from '../pedidos';
import { useToast } from './Toast';

const DATAS = [
  ['Hoje', () => todayISO()],
  ['Amanhã', () => addDaysISO(todayISO(), 1)],
  ['3 dias úteis', () => somaDiasUteis(todayISO(), 3)],
  ['5 dias úteis', () => somaDiasUteis(todayISO(), 5)]
];

function Opcao({ icone: Icone, titulo, children, ...props }) {
  return (
    <button type="button" className="group w-full flex items-center gap-3.5 rounded-2xl border border-black/10 px-4 py-3 text-left hover:border-brand-400 transition-colors disabled:opacity-50" {...props}>
      <Icone size={18} strokeWidth={1.7} className="shrink-0 text-slate-500 group-hover:text-brand-950" />
      <span className="min-w-0">
        <span className="block text-sm font-bold text-brand-950">{titulo}</span>
        <span className="block text-xs text-slate-500">{children}</span>
      </span>
    </button>
  );
}

// Coloca o quadro em dia: um pedido por vez, uma pergunta só. Cada resposta já passa ao próximo.
export default function RevisaoPedidos({ pedidos, onFechar, onAuthError }) {
  const [lista] = useState(pedidos);
  const [i, setI] = useState(0);
  const [feitos, setFeitos] = useState(() => new Set());
  const [ocupado, setOcupado] = useState(false);
  const [pagos, setPagos] = useState(() => new Set());
  const janela = useRef(null);
  const toast = useToast();
  const avisarMovido = useAvisarMovido();
  const o = lista[i];
  const fim = i >= lista.length;

  useEffect(() => janela.current?.focus(), []);
  useEffect(() => {
    const f = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      onFechar();
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [onFechar]);

  const responder = async (fazer) => {
    if (ocupado) return;
    setOcupado(true);
    try {
      if ((await fazer()) === false) return;
      setFeitos((s) => new Set(s).add(o.id));
      setI((n) => n + 1);
    } catch (err) {
      if (!onAuthError(err)) toast(err.message, 'error');
    } finally {
      setOcupado(false);
    }
  };
  const remarcar = (data) => data && responder(() => api.updateOrder(o.id, { due_date: data }));
  const mover = (etapa) =>
    responder(async () => {
      if (!(await podeMover(o, etapaDe(etapa)))) return false;
      avisarMovido(await api.moveOrder(o.id, etapa));
      return true;
    });
  const pago = o && (o.payment_status === 'pago' || pagos.has(o.id));
  const marcarPago = async () => {
    try {
      await api.updateOrder(o.id, { payment_status: 'pago' });
      setPagos((s) => new Set(s).add(o.id));
    } catch (err) {
      if (!onAuthError(err)) toast(err.message, 'error');
    }
  };

  return createPortal(
    <div className="fixed inset-0 bg-brand-950/60 z-40 flex items-end sm:items-center justify-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onFechar()}>
      <div ref={janela} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Revisar pedidos atrasados" className="w-full max-w-lg max-h-[94dvh] overflow-y-auto bg-white rounded-t-[1.75rem] sm:rounded-[1.75rem] shadow-2xl outline-none animate-fade-up">
        <div className="sticky top-0 z-[1] bg-white px-5 sm:px-6 pt-4 pb-3">
          <div className="flex items-center gap-2">
            {i > 0 && !fim && (
              <button onClick={() => setI(i - 1)} aria-label="Voltar um pedido" className="btn-icone -ml-2.5"><ArrowLeft size={18} /></button>
            )}
            <p className="mr-auto text-[13px] text-slate-500 tabular-nums">{fim ? 'Revisão concluída' : `Pedido ${i + 1} de ${lista.length}`}</p>
            <button onClick={onFechar} aria-label="Fechar" className="btn-icone -mr-2.5"><X size={18} /></button>
          </div>
          <div className="mt-2 h-1 rounded-full bg-slate-100 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={lista.length} aria-valuenow={i} aria-label="Andamento">
            <div className="h-full w-full origin-left rounded-full bg-verde-500 transition-transform duration-500" style={{ transform: `scaleX(${lista.length ? i / lista.length : 1})` }} />
          </div>
        </div>

        {fim ? (
          <div className="px-6 pt-6 pb-8 text-center">
            <p className="text-2xl text-brand-950">Quadro em dia</p>
            <p className="mt-2 text-sm text-slate-500">
              {feitos.size === 1 ? '1 pedido atualizado' : `${feitos.size} pedidos atualizados`}
              {lista.length > feitos.size && `, ${lista.length - feitos.size} ${lista.length - feitos.size === 1 ? 'ficou' : 'ficaram'} para depois`}.
            </p>
            <button onClick={onFechar} className="btn btn-tinta mt-6">Fechar</button>
          </div>
        ) : (
          <div key={o.id} className="px-5 sm:px-6 pb-6 troca">
            <p className="mt-2 text-2xl leading-tight text-brand-950 [overflow-wrap:anywhere]">{o.customer_name}</p>
            <p className="mt-1 text-[13px] text-slate-500">{[o.order_number, resumoProduto(o), o.value && formatBRL(o.value)].filter(Boolean).join(' · ')}</p>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="selo vermelho">{prazo(o)?.texto}, era {describeDay(o.due_date).dayMonth}</span>
              <span className="selo">{etapaDe(o.status)?.title}</span>
              {pago ? <span className="selo verde">Pago</span> : <button onClick={marcarPago} className="btn btn-claro btn-p">Marcar como pago</button>}
            </div>
            {o.description && <p className="mt-3 text-[13px] leading-relaxed text-slate-600 whitespace-pre-line line-clamp-4">{o.description}</p>}

            <h3 className="mt-6 mb-2 text-sm font-bold text-brand-950">Ainda vamos fazer? Marque a nova data</h3>
            <div className="flex flex-wrap gap-1.5">
              {DATAS.map(([nome, data]) => (
                <button key={nome} disabled={ocupado} onClick={() => remarcar(data())} className="btn btn-claro btn-p">{nome}</button>
              ))}
              <label className="btn btn-claro btn-p relative overflow-hidden focus-within:border-brand-500">
                Outra data
                <input type="date" min={todayISO()} aria-label="Outra data" onClick={(e) => e.currentTarget.showPicker?.()} onChange={(e) => remarcar(e.target.value)} className="absolute inset-0 opacity-0 cursor-pointer" />
              </label>
            </div>

            <h3 className="mt-6 mb-2 text-sm font-bold text-brand-950">Ou já saiu da produção</h3>
            <div className="grid gap-2">
              {o.status !== 'pronto' && (
                <Opcao icone={PackageCheck} titulo="Está pronto" disabled={ocupado} onClick={() => mover('pronto')}>Espera o cliente buscar. Pode avisar no WhatsApp.</Opcao>
              )}
              <Opcao icone={CheckCheck} titulo="Já foi entregue" disabled={ocupado} onClick={() => mover('entregue')}>Vai para Entregue. Pode avisar no WhatsApp.</Opcao>
              <Opcao icone={Archive} titulo="Tirar do quadro" disabled={ocupado} onClick={() => responder(() => api.archiveOrder(o.id, true))}>Vai para Arquivados, sem mandar mensagem.</Opcao>
            </div>
            <button onClick={() => setI(i + 1)} disabled={ocupado} className="btn btn-nu mt-4 w-full"><SkipForward size={15} /> Pular este</button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Archive, Copy, CopyPlus, MessageCircle, MoreHorizontal, PanelRightOpen, Printer } from 'lucide-react';
import { DATAS_RAPIDAS } from '../acoesPedido';
import { COLUMNS, PAYMENT_STATUSES, todayISO } from '../constants';
import { imprimirFicha, resumoProduto } from '../pedidos';
import { useCelular } from '../useCelular';
import { openWhatsApp } from '../whatsapp';
import PedidoEmJanela from './PedidoEmJanela';

const MARGEM = 10;

// Menu rápido do pedido: abre com o botão direito em cima dele ou no botão "⋯".
// No celular vira uma folha que sobe de baixo.
function Menu({ pedido: o, ponto, acoes, onAbrir, onRepetir, onFechar }) {
  const caixa = useRef(null);
  const folha = useCelular();
  const [lugar, setLugar] = useState(null);

  // Mede antes de mostrar: perto da borda, abre para o outro lado.
  useLayoutEffect(() => {
    if (folha) return;
    const { offsetWidth: w, offsetHeight: h } = caixa.current;
    const x = ponto.x + w + MARGEM > window.innerWidth ? Math.max(MARGEM, ponto.x - w) : ponto.x;
    const y = ponto.y + h + MARGEM > window.innerHeight ? Math.max(MARGEM, window.innerHeight - h - MARGEM) : ponto.y;
    setLugar({ left: x, top: y, transformOrigin: `${ponto.x - x}px ${ponto.y - y}px` });
  }, [folha, ponto]);

  useEffect(() => {
    const antes = document.activeElement;
    caixa.current.focus({ preventScroll: true });
    const sumir = () => !folha && onFechar();
    window.addEventListener('resize', sumir);
    return () => {
      window.removeEventListener('resize', sumir);
      if (antes?.isConnected) antes.focus?.({ preventScroll: true });
    };
  }, [folha, onFechar]);

  const tecla = (e) => {
    if (e.key === 'Escape' || e.key === 'Tab') onFechar();
    else if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End') {
      const itens = [...caixa.current.querySelectorAll('button:not(:disabled)')];
      const i = itens.indexOf(document.activeElement);
      const passo = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1;
      const alvo = e.key === 'Home' ? 0 : e.key === 'End' ? itens.length - 1 : i < 0 ? (passo > 0 ? 0 : itens.length - 1) : (i + passo + itens.length) % itens.length;
      itens[alvo]?.focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const e = (fazer) => () => {
    onFechar();
    fazer();
  };

  const item = (Icone, nome, fazer, classe = '') => (
    <button key={nome} type="button" role="menuitem" onClick={e(fazer)} className={`menu-item ${classe}`}>
      <Icone size={16} strokeWidth={1.7} /> {nome}
    </button>
  );
  const datas = DATAS_RAPIDAS.map(([nome, data]) => ({ nome, data: data() }));

  // O fundo segura o clique de fora: fecha o menu sem abrir o pedido que está atrás.
  const fora = (ev) => {
    if (ev.target !== ev.currentTarget) return;
    ev.preventDefault();
    onFechar();
  };

  return createPortal(
    <div onClick={fora} onContextMenu={fora} onWheel={(ev) => !folha && fora(ev)} className={`fixed inset-0 z-[45] ${folha ? 'flex items-end bg-brand-950/60' : ''}`}>
      <div
        ref={caixa}
        role="menu"
        tabIndex={-1}
        aria-label={`Ações do pedido de ${o.customer_name}`}
        onKeyDown={tecla}
        onContextMenu={(ev) => ev.preventDefault()}
        className={`menu ${folha ? 'folha' : ''}`}
        style={folha ? undefined : lugar || { visibility: 'hidden', left: 0, top: 0 }}
      >
        <div className="px-2.5 pt-1.5 pb-2.5">
          <p className="truncate text-sm font-bold text-brand-950">{o.customer_name}</p>
          <p className="truncate text-xs text-slate-500">{[o.order_number, resumoProduto(o)].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="grid grid-cols-4 gap-0.5 rounded-xl bg-slate-100 p-0.5" role="group" aria-label="Etapa">
          {COLUMNS.map((c) => (
            <button key={c.id} type="button" role="menuitemradio" aria-checked={o.status === c.id} title={c.whatsapp ? `${c.title}: pode avisar o cliente no WhatsApp` : c.title} onClick={e(() => acoes.mover(o, c))} className="menu-etapa">
              <i className={`w-1.5 h-1.5 rounded-full ${c.color}`} /> {c.id === 'producao' ? 'Produção' : c.title}
            </button>
          ))}
        </div>
        <p className="menu-rotulo">Entrega</p>
        <div className="flex flex-wrap gap-1 px-1" role="group" aria-label="Data de entrega">
          {datas.map(({ nome, data }) => (
            <button key={nome} type="button" role="menuitemradio" aria-checked={o.due_date === data} onClick={e(() => acoes.remarcar(o, data))} className="menu-chip">{nome.replace('dias úteis', 'úteis')}</button>
          ))}
          <label className="menu-chip relative overflow-hidden cursor-pointer focus-within:border-brand-500">
            Outra
            <input type="date" min={todayISO()} aria-label="Outra data de entrega" onClick={(ev) => ev.currentTarget.showPicker?.()} onChange={(ev) => ev.target.value && e(() => acoes.remarcar(o, ev.target.value))()} className="absolute inset-0 opacity-0 cursor-pointer" />
          </label>
        </div>
        <p className="menu-rotulo">Pagamento</p>
        <div className="flex gap-1 px-1 pb-1.5" role="group" aria-label="Pagamento">
          {PAYMENT_STATUSES.map((p) => (
            <button key={p.id} type="button" role="menuitemradio" aria-checked={(o.payment_status || 'pendente') === p.id} onClick={e(() => acoes.pagar(o, p.id))} className="menu-chip flex-1">{p.label}</button>
          ))}
        </div>
        <div className="mt-1 border-t border-black/5 pt-1">
          {item(PanelRightOpen, 'Abrir o pedido', () => onAbrir(o))}
          {o.phone && item(MessageCircle, 'Abrir no WhatsApp', () => openWhatsApp(o.phone))}
          {item(Copy, 'Copiar o resumo', () => acoes.copiar(o))}
          {item(Printer, 'Imprimir a ficha', () => imprimirFicha(o))}
          {item(CopyPlus, 'Repetir em um pedido novo', () => onRepetir(o))}
          {item(Archive, 'Arquivar', () => acoes.arquivar(o))}
        </div>
      </div>
    </div>,
    document.body
  );
}

/**
 * const menu = useMenuPedido({ acoes, onAbrir, onMudou, onAuthError });
 * <li onContextMenu={menu.noPedido(o)}> … <BotaoMenu {...menu.botao(o)} /> … {menu.elemento}
 */
export function useMenuPedido({ acoes, onAbrir, onMudou, onAuthError }) {
  const [aberto, setAberto] = useState(null); // { pedido, ponto }
  const [copia, setCopia] = useState(null);
  const fechar = useCallback(() => setAberto(null), []);

  const noPedido = useCallback(
    (pedido) => (e) => {
      // texto selecionado ou link: vale o menu do navegador
      if (e.target.closest('a[href]') || String(window.getSelection?.() || '')) return;
      e.preventDefault();
      setAberto({ pedido, ponto: { x: e.clientX, y: e.clientY } });
    },
    []
  );
  const noBotao = useCallback(
    (pedido) => (e) => {
      e.stopPropagation();
      const r = e.currentTarget.getBoundingClientRect();
      setAberto({ pedido, ponto: { x: r.left, y: r.bottom + 4 } });
    },
    []
  );

  const elemento = (
    <>
      {aberto && <Menu key={aberto.pedido.id} {...aberto} acoes={acoes} onAbrir={onAbrir} onRepetir={setCopia} onFechar={fechar} />}
      {copia && <PedidoEmJanela modelo={copia} onFechar={() => setCopia(null)} onMudou={onMudou} onAuthError={onAuthError} />}
    </>
  );
  return { noPedido, noBotao, elemento };
}

export function BotaoMenu({ pedido, onClick, className = '' }) {
  return (
    <button type="button" onClick={onClick} aria-haspopup="menu" title="Ações rápidas (ou botão direito)" aria-label={`Ações do pedido de ${pedido.customer_name}`} className={`btn-icone ${className}`}>
      <MoreHorizontal size={17} strokeWidth={1.8} />
    </button>
  );
}

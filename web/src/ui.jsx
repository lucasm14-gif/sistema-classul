// Peças de tela usadas em várias abas. O estilo delas mora em index.css (.btn, .selo, .segmento…).
import React, { useEffect, useRef } from 'react';

export function formatPhoneBR(phone) {
  const d = String(phone || '').replace(/\D/g, '');
  const m = d.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : phone || '';
}

// "agora", "há 12 min", "há 3 h", "há 2 dias"
export function haQuanto(valor) {
  const min = Math.round((Date.now() - new Date(valor)) / 6e4);
  if (!Number.isFinite(min)) return '';
  if (min < 2) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return `há ${d} dia${d > 1 ? 's' : ''}`;
}

export function Segmento({ opcoes, valor, onTrocar, rotulo }) {
  const ref = useRef(null);
  // no celular as opções rolam de lado: a escolhida nunca fica escondida
  useEffect(() => {
    const caixa = ref.current;
    const b = caixa.querySelector('[aria-pressed="true"]');
    if (b) caixa.scrollLeft = b.offsetLeft - (caixa.clientWidth - b.offsetWidth) / 2;
  }, [valor]);
  return (
    <div ref={ref} className="segmento relative" role="group" aria-label={rotulo}>
      {opcoes.map(({ id, label, conta }) => (
        <button key={id} type="button" aria-pressed={valor === id} onClick={() => onTrocar(id)}>
          {label}
          {conta > 0 && <span className="conta">{conta}</span>}
        </button>
      ))}
    </div>
  );
}

// Texto de apoio + ações, logo abaixo do título da tela (que fica no topo do sistema).
export function Abertura({ children, acoes }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 mb-4">
      <p className="mr-auto max-w-2xl text-[13px] leading-relaxed text-slate-500">{children}</p>
      {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
    </div>
  );
}

export function Vazio({ titulo, children, acao }) {
  return (
    <div className="px-6 py-14 text-center">
      <p className="text-[15px] font-bold text-brand-950">{titulo}</p>
      {children && <p className="mt-1.5 mx-auto max-w-sm text-[13px] leading-relaxed text-slate-500">{children}</p>}
      {acao && <div className="mt-5">{acao}</div>}
    </div>
  );
}

// Interruptor com rótulo e explicação do que está valendo agora.
export function Chave({ ligado, onTrocar, disabled, titulo, children }) {
  return (
    <button type="button" role="switch" aria-checked={ligado} onClick={onTrocar} disabled={disabled} className="w-full flex items-center gap-3 rounded-2xl px-3 py-2 text-left hover:bg-black/[0.03] transition-colors disabled:opacity-60">
      <span className={`relative w-9 h-5 rounded-full shrink-0 transition-colors ${ligado ? 'bg-verde-500' : 'bg-slate-300'}`}>
        <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full shadow transition-transform ${ligado ? 'translate-x-4' : ''}`} style={{ background: '#fff' }} />
      </span>
      <span className="text-xs leading-snug">
        <span className="block font-bold text-brand-950">{titulo}</span>
        <span className="text-slate-500">{children}</span>
      </span>
    </button>
  );
}

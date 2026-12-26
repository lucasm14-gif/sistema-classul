import React, { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

const ToastContext = createContext(() => {});

// toast('Texto', 'success' | 'error' | 'info', duração em ms, { rotulo: 'Desfazer', fazer })
export function useToast() {
  return useContext(ToastContext);
}

const STYLES = {
  success: { bg: 'bg-brand-600', Icon: CheckCircle2 },
  error: { bg: 'bg-flame-600', Icon: AlertTriangle },
  info: { bg: 'bg-brand-950', Icon: Info }
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const tirar = useCallback((id) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);

  const push = useCallback(
    (message, type = 'info', duration = 4500, acao = null) => {
      const id = Date.now() + Math.random();
      const tempo = acao ? Math.max(duration, 8000) : duration; // dá tempo de se arrepender
      setToasts((prev) => [...prev, { id, message, type, acao, tempo }]);
      setTimeout(() => tirar(id), tempo);
    },
    [tirar]
  );

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div role="status" aria-live="polite" className="avisos fixed top-4 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-2 w-max max-w-[min(30rem,calc(100vw-1.5rem))]">
        {toasts.map(({ id, message, type, acao, tempo }) => {
          const { bg, Icon } = STYLES[type] || STYLES.info;
          return (
            <div key={id} className={`aviso ${bg} text-white relative overflow-hidden pl-4 pr-3.5 py-3 rounded-[1.4rem] shadow-2xl flex items-start gap-3 text-sm`}>
              <Icon size={18} className="shrink-0 mt-0.5" />
              <span className="whitespace-pre-line">{message}</span>
              {acao && (
                <button
                  onClick={() => {
                    tirar(id);
                    acao.fazer();
                  }}
                  className="ml-auto shrink-0 -my-1 rounded-full px-3 py-1 font-bold aviso-acao"
                >
                  {acao.rotulo}
                </button>
              )}
              <button onClick={() => tirar(id)} aria-label="Fechar aviso" className={`${acao ? '' : 'ml-auto'} mt-0.5 shrink-0 opacity-70 hover:opacity-100`}>
                <X size={16} />
              </button>
              {acao && <i aria-hidden="true" className="aviso-tempo" style={{ animationDuration: `${tempo}ms` }} />}
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

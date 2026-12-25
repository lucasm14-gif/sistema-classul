import React, { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

const ToastContext = createContext(() => {});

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

  const push = useCallback((message, type = 'info', duration = 4500) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), duration);
  }, []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div role="status" aria-live="polite" className="avisos fixed top-4 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-2 w-max max-w-[min(28rem,calc(100vw-1.5rem))]">
        {toasts.map(({ id, message, type }) => {
          const { bg, Icon } = STYLES[type] || STYLES.info;
          return (
            <div
              key={id}
              className={`${bg} text-white pl-4 pr-3.5 py-3 rounded-[1.4rem] shadow-2xl flex items-start gap-3 text-sm animate-[slideIn_.3s_cubic-bezier(.16,1,.3,1)]`}
            >
              <Icon size={18} className="shrink-0 mt-0.5" />
              <span className="whitespace-pre-line">{message}</span>
              <button
                onClick={() => setToasts((prev) => prev.filter((t) => t.id !== id))}
                aria-label="Fechar aviso"
                className="ml-auto opacity-70 hover:opacity-100"
              >
                <X size={16} />
              </button>
            </div>
          );
        })}
      </div>
      <style>{`@keyframes slideIn { from { transform: translateY(-16px); opacity: 0 } to { transform: none; opacity: 1 } }`}</style>
    </ToastContext.Provider>
  );
}

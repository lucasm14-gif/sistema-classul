import React, { useCallback, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Login from './components/Login';
import NotasCelular from './components/NotasCelular';
import { ToastProvider } from './components/Toast';
import { AuthError, clearToken, getToken, sairDoSistema } from './api';
import './index.css';
import { applyTheme, watchSystemTheme } from './theme';

// /notas: só as notas e o faturamento, para salvar na tela inicial do celular.
applyTheme();
watchSystemTheme();

function App() {
  const [entrou, setEntrou] = useState(() => Boolean(getToken()));
  const sair = useCallback(() => {
    sairDoSistema();
    setEntrou(false);
  }, []);
  const onAuthError = useCallback(
    (err) => {
      if (!(err instanceof AuthError)) return false;
      clearToken();
      setEntrou(false);
      return true;
    },
    []
  );
  if (!entrou) return <Login notas onSuccess={() => setEntrou(true)} />;
  return (
    <ToastProvider>
      <div className="mx-auto max-w-xl">
        <NotasCelular onAuthError={onAuthError} onSair={sair} textoSair="Sair" />
      </div>
    </ToastProvider>
  );
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

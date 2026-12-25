import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import { usePolling } from './usePolling';

// O que espera uma pessoa (dúvidas, artes, notas, sugestões, arquivos) e a situação dos
// prazos. Uma leitura só, dividida entre a tela Hoje, o Atendimento e os avisos do menu.
const Painel = createContext({ painel: null, falha: '', recarregar: () => {}, resolver: () => {} });
export const usePainel = () => useContext(Painel);

const EVENTO = 'classul-painel';
// Qualquer tela que mexeu num pedido ou respondeu algo chama isto.
export const atualizarPainel = () => window.dispatchEvent(new Event(EVENTO));

export function PainelProvider({ onAuthError, children }) {
  const [painel, setPainel] = useState(null);
  const [falha, setFalha] = useState('');
  const versao = useRef(0);

  const recarregar = useCallback(async () => {
    const v = ++versao.current;
    try {
      const novo = await api.painel();
      if (v !== versao.current) return;
      setPainel((antes) => (JSON.stringify(antes) === JSON.stringify(novo) ? antes : novo));
      setFalha('');
    } catch (err) {
      if (!onAuthError(err) && v === versao.current) setFalha(err.message);
    }
  }, [onAuthError]);
  usePolling(recarregar, 30000);

  useEffect(() => {
    let espera;
    const f = () => {
      clearTimeout(espera);
      espera = setTimeout(recarregar, 350); // várias mudanças seguidas viram uma leitura
    };
    window.addEventListener(EVENTO, f);
    window.addEventListener('classul-orders-changed', f);
    return () => {
      clearTimeout(espera);
      window.removeEventListener(EVENTO, f);
      window.removeEventListener('classul-orders-changed', f);
    };
  }, [recarregar]);

  // Tira da tela na hora o que acabou de ser resolvido; a leitura seguinte confirma.
  const resolver = useCallback(
    (id) => {
      versao.current += 1;
      setPainel((p) => p && { ...p, fila: p.fila.filter((i) => i.id !== id) });
      atualizarPainel();
    },
    []
  );

  const valor = useMemo(() => ({ painel, falha, recarregar, resolver }), [painel, falha, recarregar, resolver]);
  return <Painel.Provider value={valor}>{children}</Painel.Provider>;
}

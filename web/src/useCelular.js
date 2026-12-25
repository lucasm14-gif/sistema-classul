import { useEffect, useState } from 'react';

// Tela de celular: menu embaixo, uma etapa do quadro por vez e Notas em tela cheia.
const CELULAR = '(max-width: 767px), (pointer: coarse) and (max-height: 500px)';
// Celular ou tablet em pé: lista e conversa não cabem lado a lado, abre uma de cada vez.
const ESTREITA = '(max-width: 1023px)';

function useMedia(consulta) {
  const [vale, setVale] = useState(() => window.matchMedia(consulta).matches);
  useEffect(() => {
    const m = window.matchMedia(consulta);
    const f = () => setVale(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [consulta]);
  return vale;
}

export const useCelular = () => useMedia(CELULAR);
export const useTelaEstreita = () => useMedia(ESTREITA);

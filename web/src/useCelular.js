import { useEffect, useState } from 'react';

// Tela de celular: menu embaixo, uma etapa do quadro por vez e Notas em tela cheia.
const CELULAR = '(max-width: 767px), (pointer: coarse) and (max-height: 500px)';

export function useCelular() {
  const [cel, setCel] = useState(() => window.matchMedia(CELULAR).matches);
  useEffect(() => {
    const m = window.matchMedia(CELULAR);
    const f = () => setCel(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return cel;
}

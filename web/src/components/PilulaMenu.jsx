import React, { useLayoutEffect, useRef } from 'react';

// Fundo preto do item ativo do menu: um só elemento, que desliza até a aba escolhida.
export default function PilulaMenu({ aba }) {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const pilula = ref.current;
    const nav = pilula.parentElement;
    const posicionar = (deslizar) => {
      const ativo = nav.querySelector('[aria-current="page"]');
      if (!ativo?.offsetHeight) return;
      pilula.style.transition = deslizar && pilula.dataset.pronta ? '' : 'none';
      pilula.style.transform = `translateY(${ativo.offsetTop}px)`;
      pilula.style.opacity = 1;
      pilula.dataset.pronta = '1';
    };
    posicionar(true);
    // Janela mudou de tamanho (menu largo ou estreito): acompanha sem deslizar.
    let primeira = true;
    const obs = new ResizeObserver(() => {
      if (!primeira) posicionar(false);
      else if (!pilula.dataset.pronta) posicionar(false);
      primeira = false;
    });
    obs.observe(nav);
    return () => obs.disconnect();
  }, [aba]);

  return <span ref={ref} className="nav-pilula" aria-hidden="true" />;
}

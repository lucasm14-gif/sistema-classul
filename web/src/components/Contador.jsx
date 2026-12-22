import React, { useState } from 'react';

// Número que rola ao mudar: sobe quando aumenta, desce quando diminui.
// `texto` é o que aparece (ex.: "R$ 1.200,00"); `n` decide a direção.
export default function Contador({ n, texto = n }) {
  const [v, setV] = useState({ n, texto, sai: null, sobe: true });
  if (v.texto !== texto) setV({ n, texto, sai: v.texto, sobe: n >= v.n });
  return (
    <span className={`contador ${v.sobe ? '' : 'desce'}`}>
      <span key={texto} className={v.sai === null ? undefined : 'entra'}>
        {texto}
      </span>
      {v.sai !== null && (
        <span key={`sai-${v.sai}`} className="sai" aria-hidden="true" onAnimationEnd={() => setV((a) => ({ ...a, sai: null }))}>
          {v.sai}
        </span>
      )}
    </span>
  );
}

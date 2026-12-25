import React, { useMemo } from 'react';
import { corDe } from './base';
import { desenhos } from './dados/figuras';
import { figuraDa } from './dados/figurasEnem';

// Desenhos feitos dentro do app (SVG): os das palavras do HSK 1 e os das cartas do ENEM.
// São textos fixos do próprio código, por isso podem entrar como HTML.

export const temFigura = (hanzi) => Boolean(desenhos[hanzi]);

/** Figura de uma palavra. Sem `rotulo` é decorativa: a palavra já está escrita ao lado. */
export function Figura({ palavra, rotulo, className = '' }) {
  const svg = desenhos[palavra];
  if (!svg) return null;
  return <svg className={`est-fig ${className}`} viewBox="0 0 100 100" {...(rotulo ? { role: 'img', 'aria-label': rotulo } : { 'aria-hidden': true })} dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** Figura de uma carta do ENEM: na frente só a situação; virada, mostra o porquê. */
export function FiguraCarta({ carta, area, virada }) {
  const f = useMemo(() => figuraDa(carta), [carta]);
  const svg = f && (virada ? f.verso : f.frente);
  if (!svg) return null;
  return <svg key={virada ? 'v' : 'f'} className={`est-fig-carta cad-${corDe(area)}`} viewBox="0 0 240 150" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />;
}

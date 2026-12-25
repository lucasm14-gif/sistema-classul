// Endereço das telas: #aba/visão/item (ex.: #atendimento/fila/agente-12). Recarregar mantém
// a tela e o botão voltar funciona. Os endereços antigos continuam abrindo no lugar novo.
import { useSyncExternalStore } from 'react';

const ANTIGOS = {
  inbox: 'atendimento/conversas',
  agentes: 'atendimento/hermes',
  testes: 'atendimento/simulador',
  archived: 'board/arquivados'
};

const endereco = () => {
  const h = window.location.hash.slice(1);
  return ANTIGOS[h] || h;
};

const ouvir = (f) => {
  window.addEventListener('hashchange', f);
  return () => window.removeEventListener('hashchange', f);
};

export function useRota() {
  const [aba, sub = '', item = ''] = useSyncExternalStore(ouvir, endereco).split('/');
  return { aba, sub, item };
}

// `trocar`: muda o endereço sem criar um passo no botão voltar.
export function irPara(destino, { trocar = false } = {}) {
  if (endereco() === destino) return;
  if (!trocar) {
    window.location.hash = destino;
    return;
  }
  window.history.replaceState(null, '', `#${destino}`);
  window.dispatchEvent(new Event('hashchange'));
}

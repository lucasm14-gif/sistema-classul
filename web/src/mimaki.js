// Conversa com o Conector Mimaki, que roda no próprio computador ligado à máquina pelo USB.
// A arte vai do navegador direto para ele: não passa pela internet nem pelo servidor.
import { useCallback, useEffect, useRef, useState } from 'react';
import { preverFim } from './mimakiTempo';

const BASE = 'http://127.0.0.1:47042';

// O navegador não alcançou o conector (desligado, não instalado ou acesso negado).
export class SemConector extends Error {}

async function pedir(caminho, options) {
  let res;
  try {
    res = await fetch(BASE + caminho, options);
  } catch {
    throw new SemConector('O conector não respondeu. Ele está ligado neste computador?');
  }
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).erro || `Erro ${res.status} no conector`);
  return res;
}
const post = (caminho, body) =>
  pedir(caminho, { method: 'POST', body, headers: { 'Content-Type': 'application/octet-stream' } }).then((r) => r.json());

export const mimaki = {
  estado: () => pedir('/estado').then((r) => r.json()),
  enviarArte: (file) => post(`/arte?nome=${encodeURIComponent(file.name)}`, file),
  previa: (id) => pedir(`/previa?id=${id}`).then((r) => r.blob()),
  ajustar: (id, ajustes) => post(`/ajustes?id=${id}&${new URLSearchParams(ajustes)}`),
  imprimir: (id, revisao = '') => post(`/imprimir?id=${id}&revisao=${revisao}`),
  parar: () => post('/parar'),
  continuar: () => post('/continuar')
};

// O Chrome novo pergunta se o site pode acessar o computador. Se negaram, é preciso explicar.
async function acessoNegado() {
  for (const name of ['loopback-network', 'local-network-access']) {
    try {
      if ((await navigator.permissions.query({ name })).state === 'denied') return true;
    } catch {
      // este navegador não tem essa permissão
    }
  }
  return false;
}

const OCUPADO = ['abrindo', 'convertendo', 'enviando', 'imprimindo'];
export const ocupado = (fase) => OCUPADO.includes(fase);

// { ligacao: 'procurando' | 'ligado' | 'desligado' | 'negado', estado, restante (s ou null), atualizar }
export function useConector() {
  const [dados, setDados] = useState({ ligacao: 'procurando', estado: null, restante: null });
  const vivo = useRef(true);
  const marca = useRef(null);

  const atualizar = useCallback(async () => {
    try {
      const estado = await mimaki.estado();
      const prev = preverFim(marca.current, estado, Date.now());
      marca.current = prev.marca;
      if (vivo.current) setDados({ ligacao: 'ligado', estado, restante: prev.restante });
      return estado;
    } catch {
      const ligacao = (await acessoNegado()) ? 'negado' : 'desligado';
      if (vivo.current) setDados({ ligacao, estado: null, restante: null });
      return null;
    }
  }, []);

  useEffect(() => {
    vivo.current = true;
    let t;
    let trabalhando = false;
    // Uma pergunta por vez: a próxima só sai depois da resposta (ou da permissão do navegador).
    const ciclo = async () => {
      // Escondida, a aba descansa; mas durante uma impressão continua olhando, para anotar quando terminou.
      if (!document.hidden || trabalhando) trabalhando = ocupado((await atualizar())?.trabalho.fase);
      if (vivo.current) t = setTimeout(ciclo, trabalhando ? 600 : 2000);
    };
    ciclo();
    return () => {
      vivo.current = false;
      clearTimeout(t);
    };
  }, [atualizar]);

  return { ...dados, atualizar };
}

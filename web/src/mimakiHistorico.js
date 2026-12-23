// Anota cada impressão no sistema. O que ainda não foi encerrado ou enviado fica guardado neste
// navegador: recarregar a página ou ficar sem internet não perde a impressão.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthError, impressoesApi } from './api';
import { deitada, medir } from './mimakiMesa';

const CHAVE = 'classul_mimaki_impressoes';
const ACABOU_DE_COMECAR = 5000; // uma resposta do conector pedida antes do envio ainda pode chegar
const VISTA_AGORA = 70000; // o navegador deixa a aba escondida olhar só uma vez por minuto

function ler() {
  try {
    const l = JSON.parse(localStorage.getItem(CHAVE));
    return Array.isArray(l) ? l : [];
  } catch {
    return [];
  }
}
function guardar(lista) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(lista.slice(-20)));
  } catch {
    // sem espaço no navegador: a impressão segue, só pode faltar no histórico
  }
}
const trocar = (id, dados) => guardar(ler().map((i) => (i.id === id ? { ...i, ...dados } : i)));

// Desenha a peça como ela sai da máquina: corta, espelha e gira, na mesma ordem do conector.
export async function fazerMiniatura(url, arte, aj) {
  if (!url || !arte) return '';
  const img = new Image();
  img.src = url;
  await img.decode();
  const { corte, reta, peca } = medir(arte, aj);
  const s = 360 / Math.max(peca.l, peca.a);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(peca.l * s));
  c.height = Math.max(1, Math.round(peca.a * s));
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  g.translate(c.width / 2, c.height / 2);
  g.rotate((aj.giro * Math.PI) / 180);
  if (aj.espelho) g.scale(-1, 1);
  const px = img.naturalWidth / arte.l;
  const py = img.naturalHeight / arte.a;
  const [l, a] = deitada(aj) ? [c.height, c.width] : [c.width, c.height];
  if (reta.l > 0 && reta.a > 0) g.drawImage(img, aj.corteEsq * px, aj.corteCima * py, corte.l * px, corte.a * py, -l / 2, -a / 2, l, a);
  for (const q of [0.85, 0.6, 0.35]) {
    const d = c.toDataURL('image/webp', q);
    if (d.length <= 80000) return d;
  }
  return '';
}

// Como ficou esta impressão, pelo que o conector diz agora. null: ainda está em andamento.
export function desfecho(item, trabalho, vistaEm, agora) {
  if (agora - Date.parse(item.inicio) < ACABOU_DE_COMECAR) return null;
  if (trabalho.id !== item.trabalho) return { situacao: 'incerta' };
  if (trabalho.fase === 'enviando' || trabalho.fase === 'imprimindo') return null;
  if (trabalho.fase === 'erro') return { situacao: 'falhou', erro: trabalho.erro };
  if (trabalho.fase !== 'terminou') return { situacao: 'incerta' };
  // Só dá o tempo quem estava olhando quando acabou.
  const viu = vistaEm && agora - vistaEm < VISTA_AGORA;
  return { situacao: 'terminou', ...(viu ? { duracao: Math.round((agora - Date.parse(item.inicio)) / 1000) } : {}) };
}

// { atual, terminada, versao, anotar, fecharTerminada }. `versao` sobe quando o histórico do sistema muda.
export function useHistorico(estado, onAuthError) {
  const [atual, setAtual] = useState(() => ler().find((i) => i.situacao === 'imprimindo') || null);
  const [terminada, setTerminada] = useState(null);
  const [versao, setVersao] = useState(0);
  const vista = useRef({ id: null, em: 0 });
  const enviando = useRef(false);

  const enviar = useCallback(async () => {
    if (enviando.current) return;
    enviando.current = true;
    try {
      for (const item of ler().filter((i) => i.pendente)) {
        const { trabalho: _, pendente: __, ...dados } = item;
        await impressoesApi.salvar(dados);
        // Se terminou enquanto enviava o começo, o fim ainda está pendente.
        const agora = ler().find((i) => i.id === item.id);
        if (agora?.situacao === item.situacao) {
          if (item.situacao === 'imprimindo') trocar(item.id, { pendente: false });
          else guardar(ler().filter((i) => i.id !== item.id));
        }
        setVersao((v) => v + 1);
      }
    } catch (err) {
      if (err instanceof AuthError) onAuthError(err);
      // sem internet: tenta de novo daqui a pouco
    } finally {
      enviando.current = false;
    }
  }, [onAuthError]);

  useEffect(() => {
    enviar();
    const t = setInterval(enviar, 15000);
    return () => clearInterval(t);
  }, [enviar]);

  const anotar = useCallback((dados) => {
    const item = { ...dados, id: `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`, situacao: 'imprimindo', pendente: true };
    guardar([...ler(), item]);
    setAtual(item);
    enviar();
  }, [enviar]);

  useEffect(() => {
    const trabalho = estado?.trabalho;
    if (!trabalho) return;
    const agora = Date.now();
    let mudou = false;
    for (const item of ler().filter((i) => i.situacao === 'imprimindo')) {
      const fim = desfecho(item, trabalho, vista.current.id === item.id ? vista.current.em : 0, agora);
      if (!fim) {
        vista.current = { id: item.id, em: agora };
        continue;
      }
      trocar(item.id, { ...fim, pendente: true });
      if (fim.situacao === 'terminou') setTerminada({ ...item, ...fim });
      setAtual((a) => (a?.id === item.id ? null : a));
      mudou = true;
    }
    if (mudou) enviar();
  }, [estado, enviar]);

  const fecharTerminada = useCallback(() => setTerminada(null), []);
  return { atual, terminada, versao, anotar, fecharTerminada };
}

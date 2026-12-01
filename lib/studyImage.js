// Ilustrações dos conceitos das aulas do ENEM (dual coding: palavra + imagem).
//
// O Hermes gera com o gpt-image-2 da assinatura do Lucas (modo "imagem" vira uma
// tarefa de ~40 s na VPS). O PNG chega com ~2 MB; aqui vira JPEG de ~1024 px
// (~100 KB) em JS puro (pngjs + jpeg-js, sem binário nativo, roda na Vercel) e fica
// no banco. A tela pergunta a cada poucos segundos até ficar pronta.
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import { hermesFetch } from './quotes.js';

const MAX_W = 1024;

/** PNG (Buffer) → JPEG (Buffer) reduzido para no máximo MAX_W de largura. */
export function pngToJpeg(buf, quality = 80) {
  const src = PNG.sync.read(buf);
  const scale = Math.min(1, MAX_W / src.width);
  const w = Math.round(src.width * scale);
  const h = Math.round(src.height * scale);
  const out = Buffer.alloc(w * h * 4);
  // Redução por média de área (sem serrilhado).
  const fx = src.width / w;
  const fy = src.height / h;
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * fy);
    const y1 = Math.max(y0 + 1, Math.floor((y + 1) * fy));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * fx);
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * fx));
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let yy = y0; yy < y1; yy++) {
        let i = (yy * src.width + x0) * 4;
        for (let xx = x0; xx < x1; xx++, i += 4) {
          r += src.data[i];
          g += src.data[i + 1];
          b += src.data[i + 2];
          n++;
        }
      }
      const o = (y * w + x) * 4;
      out[o] = r / n;
      out[o + 1] = g / n;
      out[o + 2] = b / n;
      out[o + 3] = 255;
    }
  }
  return jpeg.encode({ data: out, width: w, height: h }, quality).data;
}

export function imagePrompt({ area, topic, desc }) {
  return [
    `Gere uma imagem: ilustração didática para uma aula de ENEM (${area || 'ENEM'}, tema "${topic}").`,
    `O que mostrar: ${desc}`,
    'Estilo: infográfico limpo de livro didático moderno, fundo grafite escuro, traço claro e preciso, cores sóbrias com poucos destaques, ' +
      'composição simples com um único foco, fácil de entender de relance. Cientificamente correto.',
    'Se usar rótulos: poucos (no máximo 6), curtos, em português do Brasil, com a grafia correta. Sem marca d’água, sem título grande.'
  ].join('\n');
}

/** Começa a imagem na VPS. Devolve o id da tarefa. */
export async function startImage(prompt) {
  const data = await hermesFetch('', { method: 'POST', body: JSON.stringify({ texto: prompt, modo: 'imagem' }) }, 30000);
  if (!data.tarefa) throw new Error('O Hermes não começou a imagem.');
  return String(data.tarefa);
}

/** { pending } enquanto processa; { jpeg: Buffer } pronta; lança se falhou. */
export async function checkImage(tarefa) {
  const data = await hermesFetch(`/tarefa/${encodeURIComponent(tarefa)}`, {}, 30000);
  if (data.status === 'processando') return { pending: true };
  const arq = (data.arquivos || []).find((a) => a?.base64);
  if (!arq) throw new Error(data.texto ? `Hermes: ${String(data.texto).slice(0, 160)}` : 'O Hermes não devolveu a imagem.');
  const buf = Buffer.from(arq.base64, 'base64');
  const isPng = buf.slice(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  return { jpeg: isPng ? pngToJpeg(buf) : buf };
}

// **negrito**, _itálico_ e os escapes \[ \* que vêm nas provas oficiais.
const MARCAS = /(\*\*[^*]+\*\*|_[^_\s](?:[^_]*[^_\s])?_|\*[^*\s](?:[^*]*[^*\s])?\*)/;
const LETRA = /[\p{L}\p{N}_*]/u;
const guarda = (_, c) => String.fromCharCode(0xe000 + c.charCodeAt(0));
const solta = (t) => t.replace(/[\uE000-\uE0FF]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xe000));

/** Parte a linha em [marca, texto]: marca é 'b', 'i' ou ''. */
export function partes(line) {
  const out = [];
  const p = (m, t) => t && (!m && out.length && !out.at(-1)[0] ? (out.at(-1)[1] += solta(t)) : out.push([m, solta(t)]));
  const l = String(line ?? '').replace(/\\([*_[\]().#>~-])/g, guarda).split(MARCAS);
  l.forEach((t, i) => {
    if (i % 2 === 0) return p('', t);
    if (t.startsWith('**')) return p('b', t.slice(2, -2));
    // 2*3*4 e a_b_c são conta e nome, não itálico
    const colado = LETRA.test(l[i - 1].slice(-1)) || LETRA.test(l[i + 1].slice(0, 1));
    return colado ? p('', t) : p('i', t.slice(1, -1));
  });
  return out;
}

const SOLTA = /(?:^|\s)(?:de|do|da|dos|das|o|a|os|as|e|em|no|na|nos|nas|que|com|por|para|um|uma|ao|à|se)$/i;

/**
 * As provas oficiais chegam com a quebra de linha do PDF no meio da frase. Junta o que é prosa;
 * verso (linha curta), lista e figura ficam como estão.
 */
export function juntar(text) {
  const out = [];
  let vazias = 0;
  for (const raw of String(text ?? '').split('\n')) {
    let l = raw.trim();
    // negrito aberto numa linha e fechado na outra
    if (l.split('**').length % 2 === 0) l = /^\*\*\s*\S/.test(l) ? `${l}**` : l.replace(/\*\*/g, '').trim();
    if (!l) {
      vazias++;
      continue;
    }
    const ant = out.at(-1) || '';
    const prosa = ant.length >= 45 && !/^(!\[|[-•*]\s)/.test(ant) && !/[.!?:;]["”’)*_]*$/.test(ant);
    if (prosa && ((!vazias && /^[\p{Ll}\d(“"_]/u.test(l)) || (SOLTA.test(ant) && !/^!\[/.test(l)))) out[out.length - 1] = `${ant} ${l}`;
    else out.push(l);
    vazias = 0;
  }
  return out;
}

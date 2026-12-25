// Pinyin: separar sílabas, ler o tom e conferir o que foi digitado.
const MARCAS = { 1: 'āēīōūǖ', 2: 'áéíóúǘ', 3: 'ǎěǐǒǔǚ', 4: 'àèìòùǜ' };
const BASE = 'aeiouü';
const VOG = 'aeiouüāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ';
const SILABA = new RegExp(`(zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?([${VOG}]+)(ng(?![${VOG}])|n(?![${VOG}])|r(?![${VOG}]))?`, 'g');
// "tiānqì" é uma sílaba só no "iā", mas "xī'ān" não: encontros que existem de verdade.
const FINAIS = new Set(['a', 'o', 'e', 'i', 'u', 'ü', 'ai', 'ei', 'ao', 'ou', 'ia', 'ie', 'ua', 'uo', 'üe', 'ue', 'iao', 'iu', 'uai', 'ui', 'io']);

const lerTom = (c) => Number(Object.keys(MARCAS).find((t) => MARCAS[t].includes(c)) || 0);
const semMarca = (s) => [...s].map((c) => (lerTom(c) ? BASE[MARCAS[lerTom(c)].indexOf(c)] : c)).join('');

/** "nǐ hǎo" → [{ s: 'nǐ', tone: 3 }, { s: 'hǎo', tone: 3 }] (5 = neutro). */
export function silabas(pinyin) {
  const out = [];
  const texto = String(pinyin || '').toLowerCase().normalize('NFC');
  for (const palavra of texto.split(/[^a-zü\u00c0-\u024f]+/).filter(Boolean)) {
    for (const m of palavra.matchAll(SILABA)) {
      const nua = semMarca(m[2]);
      if (!FINAIS.has(nua) && nua.length > 1) {
        // duas sílabas coladas (ex.: "piao" nunca cai aqui; "nüer" sim)
        for (let c = nua.length - 1; c > 0; c--) {
          if (FINAIS.has(nua.slice(0, c)) && FINAIS.has(nua.slice(c))) {
            for (const parte of [(m[1] || '') + m[2].slice(0, c), m[2].slice(c) + (m[3] || '')]) out.push({ s: parte, tone: [...parte].map(lerTom).find(Boolean) || 5 });
            break;
          }
        }
        continue;
      }
      out.push({ s: m[0], tone: [...m[0]].map(lerTom).find(Boolean) || 5 });
    }
  }
  return out;
}

export const numerado = (pinyin) => silabas(pinyin).map(({ s, tone }) => semMarca(s) + (tone === 5 ? '' : tone)).join('');

/** 'certo' | 'tom' (letras certas, tom errado) | 'errado'. Aceita número ou acento. */
export function conferirPinyin(digitado, certo) {
  const alvo = silabas(certo);
  const letras = alvo.map((x) => semMarca(x.s)).join('');
  const d = String(digitado || '').toLowerCase().normalize('NFC').replace(/v/g, 'ü').replace(/u:/g, 'ü').replace(/[\s'’\-.,!?]/g, '');
  if (semMarca(d).replace(/[0-5]/g, '') !== letras) return 'errado';
  // anda pelas sílabas certas: em cada uma, lê o acento ou o número que veio depois
  let i = 0;
  for (const { s, tone } of alvo) {
    let t = 0;
    for (let k = 0; k < [...s].length; k++) {
      t = lerTom(d[i]) || t;
      i++;
      if (/[0-5]/.test(d[i] || '')) t = Number(d[i++]) || 5;
    }
    if ((t || 5) !== tone) return 'tom';
  }
  return 'certo';
}

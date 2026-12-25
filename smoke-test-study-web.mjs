// Testa as peças do app de estudos que rodam no navegador, sem rede e sem banco:
// o vocabulário do HSK 1, as histórias, os baralhos e a leitura dos tons pela voz.
const D = new URL('./web/src/ideal/study/', import.meta.url).href;
const { palavras, frases, frasesCom, dicionario, ehPonto, pecas } = await import(`${D}dados/hsk1.js`);
const { historias } = await import(`${D}dados/historias.js`);
const { baralhos } = await import(`${D}dados/baralhos.js`);
const { desenhos, confunde, erradasDe } = await import(`${D}dados/figuras.js`);
const { figuras, figuraDa } = await import(`${D}dados/figurasEnem.js`);
const { contorno, trechoDeVoz, julgarTom, ditos, semelhanca } = await import(`${D}voz.js`);
const { juntar, partes } = await import(`${D}texto.js`);
const { silabas, conferirPinyin, numerado } = await import(`${D}pinyin.js`);

const check = (nome, ok, extra = '') => {
  console.log(`${ok ? '✅' : '❌'} ${nome}${extra ? ' — ' + extra : ''}`);
  if (!ok) process.exitCode = 1;
};

// ---- vocabulário
check('150 palavras do HSK 1 e as 4 de uso diário, sem repetir', palavras.length === 154 && new Set(palavras.map((p) => p.hanzi)).size === 154);
const semFrase = palavras.filter((p) => !frasesCom(p.hanzi).length).map((p) => p.hanzi);
check('toda palavra tem frase de exemplo', !semFrase.length, semFrase.join(' '));
const soltas = [...frases, ...historias.flatMap((h) => h.linhas)].flatMap((f) => f.tokens).filter((t) => !ehPonto(t) && !dicionario.has(t));
check('nenhuma palavra das frases e histórias fica sem tradução', !soltas.length, [...new Set(soltas)].join(' '));
// cada caractere é uma sílaba (o 儿 do fim gruda na anterior: nǎr, yìdiǎnr)
const erradas = [...dicionario.values()].filter((w) => {
  const n = [...w.hanzi].length - (/儿$/.test(w.hanzi) && /r$/.test(w.pinyin) && !/ér$/.test(w.pinyin) ? 1 : 0);
  return silabas(w.pinyin).length !== n;
});
check('o pinyin tem uma sílaba por caractere', !erradas.length, erradas.map((w) => `${w.hanzi} ${w.pinyin} ${JSON.stringify(silabas(w.pinyin))}`).join('; '));
check('as peças são de caracteres do vocabulário', [...pecas.keys()].every((c) => palavras.some((p) => p.hanzi.includes(c))));
check('histórias têm perguntas com resposta válida', historias.every((h) => h.perguntas.length >= 2 && h.perguntas.every((q) => q.opcoes[q.correta])));
const refs = baralhos.flatMap((b) => b.cartas.map((c) => c.ref));
check('cartas dos baralhos com código único e aceito pelo servidor', new Set(refs).size === refs.length && refs.every((r) => /^b:[a-z]{2,8}:\d{2}$/.test(r)), `${refs.length} cartas`);

// ---- pinyin digitado
check('aceita pinyin com número', conferirPinyin('ni3 hao3', 'nǐ hǎo') === 'certo');
check('aceita pinyin com acento e junto', conferirPinyin('nǐhǎo', 'nǐ hǎo') === 'certo');
check('tom neutro pode ser 5, 0 ou nada', ['xie4xie5', 'xie4xie0', 'xie4 xie'].every((x) => conferirPinyin(x, 'xièxie') === 'certo'));
check('avisa quando só o tom está errado', conferirPinyin('ni2hao3', 'nǐ hǎo') === 'tom');
check('v e u: valem por ü', conferirPinyin("nv3'er2", "nǚ'ér") === 'certo' && conferirPinyin('nü3er2', "nǚ'ér") === 'certo');
check('letra errada é errado', conferirPinyin('li3hao3', 'nǐ hǎo') === 'errado');
check('mostra o pinyin com número', numerado('Zhōngguó') === 'zhong1guo2');

// ---- tons pela voz: sons sintéticos com harmônicos, em voz grave e aguda
const sr = 44100;
const FALAS = {
  1: () => 8,
  2: (u) => 3 + 5.5 * Math.pow(u, 1.4),
  3: (u) => 3 - 4.5 * Math.sin(Math.PI * Math.min(1, u * 1.05)) + 1.2 * u,
  4: (u) => 8 - 8 * Math.pow(u, 1.1)
};
function falar(tom, base) {
  const dur = 0.45;
  const pad = 0.25;
  const x = new Float32Array(Math.round(sr * (dur + 2 * pad)));
  let f = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / sr - pad;
    if (t < 0 || t > dur) {
      x[i] = (Math.sin(i * 12.9898) * 43758.5453 % 1) * 0.002; // chiado do ambiente
      continue;
    }
    const u = t / dur;
    f += (2 * Math.PI * base * 2 ** (FALAS[tom](u) / 12)) / sr;
    const env = Math.min(1, t / 0.03, (dur - t) / 0.05);
    x[i] = 0.25 * env * (Math.sin(f) + 0.6 * Math.sin(2 * f) + 0.4 * Math.sin(3 * f) + 0.2 * Math.sin(5 * f));
  }
  return x;
}
for (const [voz, base] of [['grave', 95], ['aguda', 190]]) {
  for (const tom of [1, 2, 3, 4]) {
    const trecho = trechoDeVoz(contorno(falar(tom, base), sr));
    const semFaixa = trecho && julgarTom(trecho).tom;
    const st0 = 12 * Math.log2(base / 100);
    const comFaixa = trecho && julgarTom(trecho, { min: st0 - 2, max: st0 + 8 }).tom;
    check(`reconhece o ${tom}º tom em voz ${voz}`, semFaixa === tom && comFaixa === tom, `${semFaixa}/${comFaixa}`);
  }
}
const hz = trechoDeVoz(contorno(falar(1, 100), sr));
check('mede a altura certa (sem trocar de oitava)', Math.abs(hz[Math.floor(hz.length / 2)].st - 8) < 0.3, String(hz[Math.floor(hz.length / 2)].st));
check('silêncio não vira tom', trechoDeVoz(contorno(new Float32Array(sr), sr)) === null);
check('compara o que foi dito com a frase', semelhanca('我想喝水。', '我想水') === 0.75 && ditos('我想喝水', '我想水').join() === 'true,true,false,true');

// ---- marcas de texto das provas oficiais
const marcas = (t) => partes(t).map(([m, x]) => (m ? `<${m}>${x}</${m}>` : x)).join('');
check('itálico e negrito das provas', marcas('a _High Roller_, em **Las Vegas**.') === 'a <i>High Roller</i>, em <b>Las Vegas</b>.', marcas('a _High Roller_, em **Las Vegas**.'));
check('colchetes e asteriscos escapados', marcas('\\[...\\] 2\\*3') === '[...] 2*3', marcas('\\[...\\] 2\\*3'));
check('conta e lacuna não viram itálico', marcas('2*3*4 e a_b_c, ____ fim') === '2*3*4 e a_b_c, ____ fim', marcas('2*3*4 e a_b_c, ____ fim'));
const quebrado = 'Um segmento de reta está dividido em duas partes  \nna proporção áurea quando o todo está para uma das  \npartes na mesma razão em que essa parte está para a  \noutra. Essa constante é representada pela letra grega.\n\nAssim como a potência, as demais seguem a regra.';
check('frase quebrada pelo PDF volta a ser um parágrafo', juntar(quebrado).length === 2 && juntar(quebrado)[0].includes('duas partes na proporção'), JSON.stringify(juntar(quebrado)));
check('parágrafo cortado em "antes do" é emendado', juntar('foram a primeira coisa a aparecer no mundo, antes de Portugal invadir, antes do\n\nGetúlio Vargas mandar construir casas.').length === 1);
const poema = 'No meio do caminho tinha uma pedra\ntinha uma pedra no meio do caminho\ntinha uma pedra';
check('verso continua verso', juntar(poema).length === 3);
check('lista e figura não grudam', juntar('- um item comprido o bastante para parecer uma linha de prosa\n- outro item\n![](https://x.org/a.png)\nlegenda da figura').length === 4);
check('negrito que fecha na linha de baixo', JSON.stringify(juntar('**Negrinha  \n**\nNegrinha era uma pobre órfã.')) === JSON.stringify(['**Negrinha**', 'Negrinha era uma pobre órfã.']), JSON.stringify(juntar('**Negrinha  \n**\nNegrinha era uma pobre órfã.')));

// ---- figuras
/** SVG bem formado: toda etiqueta fecha e não sobrou conta quebrada no texto. */
const inteiro = (svg) => {
  const pilha = [];
  for (const [, fecha, nome, , so] of svg.matchAll(/<(\/?)(\w+)((?:\s+[\w-]+="[^"]*")*)\s*(\/?)>/g)) {
    if (fecha) {
      if (pilha.pop() !== nome) return false;
    } else if (!so) pilha.push(nome);
  }
  return !pilha.length && !/NaN|undefined|null|\[object/.test(svg) && (svg.match(/</g) || []).length === (svg.match(/>/g) || []).length;
};
const comFigura = palavras.filter((p) => desenhos[p.hanzi]);
check('todo desenho é de uma palavra do vocabulário', comFigura.length === Object.keys(desenhos).length, String(comFigura.length));
check('os desenhos das palavras estão inteiros', Object.values(desenhos).every(inteiro), Object.keys(desenhos).filter((k) => !inteiro(desenhos[k])).join(' '));
const misturar = (l) => [...l].sort(() => Math.random() - 0.5);
const ruins = comFigura.filter((w) => {
  for (let i = 0; i < 25; i++) {
    const o = [w, ...erradasDe(w, misturar)];
    if (o.length !== 4 || o.some((x, k) => o.some((y, j) => j > k && (x.hanzi === y.hanzi || x.pt === y.pt || confunde(x.hanzi, y.hanzi))))) return true;
  }
  return false;
});
check('as quatro figuras de cada exercício não se confundem', !ruins.length, ruins.map((w) => w.hanzi).join(' '));
check('toda figura de carta é de uma carta que existe', Object.keys(figuras).every((r) => refs.includes(r)), Object.keys(figuras).filter((r) => !refs.includes(r)).join(' '));
const semDesenho = baralhos.filter((b) => b.id !== 'red').flatMap((b) => b.cartas).filter((c) => !figuraDa(c.ref)?.verso).map((c) => c.ref);
check('fórmulas, ciências e datas têm figura no verso', !semDesenho.length, semDesenho.join(' '));
const cartasFig = baralhos.flatMap((b) => b.cartas).filter((c) => figuraDa(c.ref));
check('as figuras das cartas estão inteiras', cartasFig.every((c) => inteiro(figuraDa(c.ref).frente) && inteiro(figuraDa(c.ref).verso)));
// guarda os sinais de conta: mostrar "distância" e "tempo" pode, mostrar "distância ÷ tempo" não
const letras = (x) => x.replace(/<[^>]+>/g, ' ').toLowerCase().normalize('NFD').replace(/[^a-z0-9÷×=+]+/g, ' ').trim();
const entregam = cartasFig.filter((c) => letras(c.verso).length > 1 && ` ${letras(figuraDa(c.ref).frente)} `.includes(` ${letras(c.verso)} `)).map((c) => c.ref);
check('a frente da carta não entrega a resposta', !entregam.length, entregam.join(' '));

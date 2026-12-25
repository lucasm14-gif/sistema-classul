// Desenhos das palavras do HSK 1: a figura liga o caractere à coisa, sem passar pelo português.
// Recorte de papel em cores chapadas, feito à mão em SVG (100 × 100): abre na hora e não gasta IA.
// Palavra abstrata (的, 吗, 很…) fica sem figura de propósito: desenho forçado confunde.

import { palavras } from './hsk1.js';

const R = '#cf3520', Y = '#f5c61a', B = '#2c56e0', G = '#167a4e', P = '#f08bb0', K = '#17181b', W = '#fffdf6';
const T = '#dda176', N = '#1f2a44', C = '#f4ecd9', Z = '#bdb6a5', M = '#8a5a36', L = '#a9c7ee', O = '#ef8b2c', E = '#8f897c';

const c = (x, y, r, f, e = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" ${e}/>`;
const el = (x, y, a, b, f, e = '') => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${f}" ${e}/>`;
const r = (x, y, w, h, f, a = 0, e = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${a}" fill="${f}" ${e}/>`;
const p = (d, f, e = '') => `<path d="${d}" fill="${f}" ${e}/>`;
const l = (d, f = K, w = 4, e = '') => `<path d="${d}" fill="none" stroke="${f}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${e}/>`;
const g = (t, ...x) => `<g transform="${t}">${x.join('')}</g>`;
const t = (x, y, s, txt, f = K) => `<text x="${x}" y="${y}" font-size="${s}" font-weight="800" text-anchor="middle" fill="${f}" font-family="Archivo, Helvetica, Arial, sans-serif">${txt}</text>`;
const fig = (fundo, ...x) => r(0, 0, 100, 100, fundo) + x.join('');

/** Pessoa do peito para cima, com a cabeça no ponto dado. Sem cor = figurante. */
const gente = (x, y, s, roupa, cab = 'curto') => {
  const vivo = Boolean(roupa);
  const pele = vivo ? T : '#d6cdba', cabelo = vivo ? K : E, pano = roupa || Z;
  return g(
    `translate(${x} ${y}) scale(${s})`,
    cab === 'longo' ? p('M-14.5 0A14.5 14.5 0 0 1 14.5 0V18Q14.5 23 9 23H-9Q-14.5 23 -14.5 18Z', cabelo) : '',
    p('M-22 46V35Q-22 18 -6 16.5H6Q22 18 22 35V46Z', pano),
    r(-4.5, 7, 9, 13, pele, 4),
    c(0, 0, 11.5, pele),
    cab === 'curto' ? p('M-12.4 2Q-14.5 -14 0 -14.5Q14.5 -14 12.4 2Q10.5 -5 5 -7.5Q-3 -4 -9 -7Q-11.5 -4 -12.4 2Z', cabelo) : p('M-12.4 4Q-14 -14 0 -14.5Q14 -14 12.4 4Q10 -7 0 -9Q-10 -7 -12.4 4Z', cabelo),
    vivo ? c(-4.2, 1.5, 1.4, K) + c(4.2, 1.5, 1.4, K) + l('M-3.5 5.6Q0 8.2 3.5 5.6', K, 1.4) : ''
  );
};
const balao = (x, y, w, h, f, lado = 1) => r(x, y, w, h, f, 7) + p(`M${x + w / 2 - 5 * lado} ${y + h - 2}l${-7 * lado} 11l${15 * lado} -11z`, f);
const casa = (x, y, s, parede = R, teto = K) => g(`translate(${x} ${y}) scale(${s})`, r(-24, 0, 48, 36, parede), p('M-32 3L0 -26L32 3Z', teto), r(-7, 13, 14, 23, W), r(10, 9, 9, 9, Y), r(-19, 9, 9, 9, Y));
const maca = (x, y, s, f = R) => g(`translate(${x} ${y}) scale(${s})`, p('M0 -14C-8 -22 -27 -18 -27 3C-27 21 -13 31 -6 29C-3 28 3 28 6 29C13 31 27 21 27 3C27 -18 8 -22 0 -14Z', f), l('M0 -13Q0 -22 5 -28', M, 4), p('M5 -22Q12 -34 24 -30Q19 -18 5 -22Z', G), l('M-17 -4Q-18 6 -13 14', '#fff', 3.4, 'opacity=".55"'));
const vapor = (x, y, f = Z) => l(`M${x - 9} ${y}q-5 -6 0 -11t0 -11M${x} ${y - 2}q-5 -6 0 -11t0 -11M${x + 9} ${y}q-5 -6 0 -11t0 -11`, f, 3);
const relogio = (x, y, s, hx, hy, mx, my, cor = K) => c(x, y, s, W, `stroke="${K}" stroke-width="5"`) + [0, 90, 180, 270].map((a) => l(`M0 ${-s + 6}v4`, K, 3, `transform="translate(${x} ${y}) rotate(${a})"`)).join('') + l(`M${x} ${y}L${x + hx} ${y + hy}`, cor, 6) + l(`M${x} ${y}L${x + mx} ${y + my}`, K, 3.6) + c(x, y, 3.6, K);
const folha = (x, y, w, h, f, topo) => r(x, y, w, h, f, 4) + r(x, y, w, 9, topo, 4) + r(x, y + 5, w, 4, topo);
const pontos = (n) => {
  const F = { 1: [[50, 50]], 2: [[34, 50], [66, 50]], 3: [[50, 32], [32, 64], [68, 64]], 4: [[34, 34], [66, 34], [34, 66], [66, 66]], 5: [[30, 30], [70, 30], [50, 50], [30, 70], [70, 70]] };
  const linha = (k, y) => Array.from({ length: k }, (_, i) => [50 + (i - (k - 1) / 2) * 17, y]);
  const m = F[n] || { 6: [...linha(5, 40), ...linha(1, 60)], 7: [...linha(5, 40), ...linha(2, 60)], 8: [...linha(5, 40), ...linha(3, 60)], 9: [...linha(5, 40), ...linha(4, 60)], 10: [...linha(5, 40), ...linha(5, 60)] }[n];
  return fig(C, ...m.map(([x, y], i) => c(x, y, n < 6 ? 11 : 7.2, i < 5 ? R : K)));
};
/** Conversa: quem fala tem o balão; quem a palavra aponta fica vermelho. */
const conversa = (eu, voce, terceiro) => fig(C, balao(9, 10, 27, 17, eu ? R : Z, -1), terceiro ? gente(80, 33, 0.72, terceiro.cor, terceiro.cab) : '', gente(24, 54, 1, eu && R, 'curto'), gente(terceiro ? 58 : 73, 64, terceiro ? 0.86 : 1, voce && R, 'longo'));
const familia = (quem) => fig(C, gente(29, 32, 1.02, quem === 0 && R), gente(71, 34, 1, quem === 1 && R, 'longo'), gente(38, 70, 0.72, quem === 2 && R), gente(66, 71, 0.7, quem === 3 && R, 'longo'));
const caixa = (bola, atras = false) => {
  const b = c(bola[0], bola[1], 13, R);
  return fig(C, l('M10 86H90', Z, 4), atras ? b : '', p('M28 44L62 44L62 84L28 84Z', Y), p('M62 44L76 34L76 74L62 84Z', '#c79a08'), p('M28 44L42 34L76 34L62 44Z', '#fbe07a'), atras ? '' : b);
};
const tresDias = (q) => fig(C, ...[0, 1, 2].map((i) => folha(8 + i * 29, 34, 26, 32, i === q ? R : W, i === q ? '#8f2010' : Z) + (i === 1 ? c(21 + i * 29, 55, 4.5, i === q ? W : K) : '')), l(q === 0 ? 'M44 78H22m7 -7l-7 7l7 7' : q === 2 ? 'M56 78H78m-7 -7l7 7l-7 7' : 'M50 86V74m-6 6l6 -6l6 6', K, 4));
const solNoDia = (x, y, extra = '') => fig('#cfe3f7', l('M12 78Q50 -14 88 78', '#fff', 3, 'stroke-dasharray="1 8"'), c(x, y, 13, Y), ...Array.from({ length: 8 }, (_, i) => l('M0 -18V-23', Y, 4, `transform="translate(${x} ${y}) rotate(${i * 45})"`)), r(0, 78, 100, 22, G), extra);
const predio = (cor, topo) => r(16, 38, 68, 46, cor) + r(42, 62, 16, 22, K) + [22, 66].map((x) => r(x, 46, 12, 10, W) + r(x, 63, 12, 10, W)).join('') + topo;
const toldo = (cor) => r(16, 40, 68, 44, W) + r(24, 54, 26, 20, L) + r(58, 54, 17, 30, M) + Array.from({ length: 6 }, (_, i) => p(`M${10 + i * 13.4} 28h13.4v14a6.7 6.7 0 0 1 -13.4 0z`, i % 2 ? W : cor)).join('') + r(10, 20, 80, 9, cor);
const estrela = (x, y, s, f) => p(Array.from({ length: 10 }, (_, i) => { const a = (Math.PI / 5) * i - Math.PI / 2, q = i % 2 ? s * 0.4 : s; return `${i ? 'L' : 'M'}${(x + q * Math.cos(a)).toFixed(1)} ${(y + q * Math.sin(a)).toFixed(1)}`; }).join('') + 'Z', f);
const nuvem = (x, y, s, f) => g(`translate(${x} ${y}) scale(${s})`, c(-16, 4, 13, f), c(2, -6, 18, f), c(20, 4, 13, f), r(-17, 3, 38, 14, f, 6));
const mapa = (extra) => fig('#d9e8cf', l('M-4 34Q34 26 46 52T104 66', '#fff', 9), l('M30 -4Q26 40 46 52T52 104', '#fff', 7), p('M70 -2Q66 22 102 26V-2Z', L), extra);
const pino = (dentro) => p('M50 86Q24 54 24 38A26 26 0 0 1 76 38Q76 54 50 86Z', R) + dentro;

export const desenhos = {
  我: conversa(true, false),
  你: conversa(false, true),
  他: conversa(false, false, { cor: R, cab: 'curto' }),
  她: conversa(false, false, { cor: R, cab: 'longo' }),
  我们: conversa(true, true),
  你好: fig(Y, gente(46, 48, 1.15, B), l('M72 88Q82 72 80 52', B, 11), c(80, 44, 8, T), l('M77 38v-9M82 38v-10M87 41l3 -8M73 42l-5 -5', T, 4.4), l('M66 26q4 -8 11 -10M94 26q-1 -4 -4 -7', K, 3)),
  再见: fig('#f7b27a', c(50, 52, 21, Y), r(0, 60, 100, 40, G), p('M40 100L47 60H53L68 100Z', C), g('translate(50 62)', c(0, -16, 5, K), l('M0 -10V3M0 3L-5 14M0 3L5 14M0 -7L9 -17M0 -7L-6 1', K, 4.6))),
  人: fig(C, c(50, 23, 11, K), l('M50 42V60M50 60L37 86M50 60L63 86', K, 11), l('M50 42L30 56M50 42L70 56', K, 8)),
  谁: fig(C, gente(50, 40, 1.35, ''), t(50, 47, 24, '?', R)),
  朋友: fig(Y, gente(33, 48, 1.1, B), gente(67, 48, 1.1, G, 'longo'), l('M22 80Q50 66 78 80', T, 7), p('M50 28C44 18 33 22 37 31C39 36 50 42 50 42S61 36 63 31C67 22 56 18 50 28Z', R)),
  老师: fig(C, r(6, 10, 88, 52, G, 3, `stroke="${M}" stroke-width="4"`), l('M54 26H84M54 37H78M54 48H82', '#d8efe0', 3.4), gente(30, 44, 1.1, B, 'longo'), l('M46 80L64 52', M, 4)),
  学生: fig(C, r(24, 54, 52, 42, R, 12), gente(50, 36, 1.15, B), l('M34 60V84M66 60V84', R, 6), p('M32 76Q42 72 50 77Q58 72 68 76V94Q58 90 50 95Q42 90 32 94Z', W, `stroke="${K}" stroke-width="2.4"`), l('M50 77V95', K, 2.4)),
  同学: fig(C, gente(29, 38, 0.95, B), gente(71, 38, 0.95, B, 'longo'), r(6, 74, 88, 9, M, 2), r(12, 83, 7, 17, M), r(81, 83, 7, 17, M), r(20, 66, 20, 8, W), r(60, 66, 20, 8, W), l('M20 74H40M60 74H80', R, 2.4)),
  先生: fig('#d9dfe9', gente(50, 38, 1.35, N), p('M43 60L50 68L57 60L62 100H38Z', W), p('M47 66h6l4 24l-7 8l-7 -8z', R)),
  小姐: fig('#f9d9e4', gente(50, 38, 1.35, R, 'longo'), c(34.5, 47, 2.6, Y), c(65.5, 47, 2.6, Y), l('M41 63Q50 72 59 63', Y, 2.8)),

  名字: fig(C, r(14, 28, 72, 52, W, 6, `stroke="${K}" stroke-width="4"`), r(14, 28, 72, 15, R, 5), r(43, 18, 14, 15, K, 4), g('translate(33 60) scale(.42)', c(0, -8, 13, E), p('M-22 24Q-22 8 0 8T22 24Z', E)), l('M50 56H76', K, 5), l('M50 68H68', Z, 4)),
  高兴: fig(L, c(50, 50, 35, Y), l('M34 41q5 -7 10 0M56 41q5 -7 10 0', K, 4.4), p('M31 54H69Q66 74 50 74T31 54Z', K), p('M39 67Q50 60 61 67Q57 74 50 74T39 67Z', R)),
  中国: fig(C, r(8, 24, 84, 54, '#de2910', 2), estrela(25, 41, 10, '#ffde00'), estrela(41, 31, 3.4, '#ffde00'), estrela(47, 38, 3.4, '#ffde00'), estrela(47, 47, 3.4, '#ffde00'), estrela(41, 54, 3.4, '#ffde00')),
  巴西: fig(C, r(8, 24, 84, 54, '#009739', 2), p('M50 30L85 51L50 72L15 51Z', '#fedd00'), c(50, 51, 12.5, '#012169'), l('M38.5 48Q51 45 61 55', '#fff', 2.6)),
  北京: fig('#cfe3f7', r(10, 84, 80, 8, W), r(18, 77, 64, 8, '#e9e2d0'), r(31, 60, 38, 17, R), r(35, 46, 30, 8, R), r(39, 33, 22, 7, R), p('M20 62Q50 44 80 62Z', B), p('M27 48Q50 30 73 48Z', B), p('M32 34Q46 26 50 12Q54 26 68 34Z', B), c(50, 11, 4, Y), r(46, 63, 8, 14, K)),
  说: fig(C, gente(31, 50, 1.2, G), balao(50, 12, 42, 28, W, 1), l('M58 21H84M58 30H76', K, 3.6)),

  一: pontos(1), 二: pontos(2), 三: pontos(3), 四: pontos(4), 五: pontos(5), 六: pontos(6), 七: pontos(7), 八: pontos(8), 九: pontos(9), 十: pontos(10),
  几: fig(C, ...[[26, 62], [50, 74], [74, 62]].map(([x, y]) => c(x, y, 9, 'none', `stroke="${K}" stroke-width="3" stroke-dasharray="4 5"`)), t(50, 50, 42, '?', R)),
  岁: fig('#f9d9e4', el(50, 84, 38, 5, Z), r(20, 54, 60, 29, W, 5), p('M20 60Q20 52 28 52H72Q80 52 80 60V64Q74 72 68 64Q62 72 56 64Q50 72 44 64Q38 72 32 64Q26 72 20 64Z', R), ...[36, 50, 64].map((x) => r(x - 2.5, 34, 5, 18, B) + p(`M${x} 20Q${x + 6} 28 ${x} 32Q${x - 6} 28 ${x} 20Z`, O))),
  多: fig(C, ...Array.from({ length: 36 }, (_, i) => c(15 + (i % 6) * 14, 15 + Math.floor(i / 6) * 14, 5, R))),
  少: fig(C, ...Array.from({ length: 36 }, (_, i) => c(15 + (i % 6) * 14, 15 + Math.floor(i / 6) * 14, [14, 21].includes(i) ? 5 : 1.6, [14, 21].includes(i) ? R : Z))),

  家: fig('#cfe3f7', r(0, 84, 100, 16, G), casa(50, 48, 1.02)),
  爸爸: familia(0), 妈妈: familia(1), 儿子: familia(2), 女儿: familia(3),
  和: fig(C, maca(24, 52, 0.56), l('M50 43V61M41 52H59', K, 5), p('M76 32C70 34 71 44 67 50C59 62 66 74 77 74S95 62 87 50C83 44 82 34 76 32Z', Y), l('M76 33Q75 26 80 22', M, 3.6)),
  爱: fig('#f9d9e4', p('M50 82S16 62 16 39C16 20 40 15 50 33C60 15 84 20 84 39C84 62 50 82 50 82Z', R)),
  狗: fig(L, p('M28 30Q12 30 14 56Q16 68 27 62Z', '#5f3a20'), p('M72 30Q88 30 86 56Q84 68 73 62Z', '#5f3a20'), p('M50 20Q76 20 76 48Q76 82 50 82T24 48Q24 20 50 20Z', '#c98a52'), el(50, 63, 15, 13, W), c(39, 45, 3.6, K), c(61, 45, 3.6, K), p('M42 55H58Q57 63 50 64T42 55Z', K), l('M50 64V69M50 69Q45 74 41 70M50 69Q55 74 59 70', K, 2.6), p('M46.5 71.5h7v6a3.5 3.5 0 0 1 -7 0z', R)),
  猫: fig(Y, p('M23 52L22 16L43 30ZM77 52L78 16L57 30Z', K), p('M27 32L26.500 24L35 30ZM73 32L73.500 24L65 30Z', P), el(50, 54, 31, 28, K), p('M34 48Q40 42 46 48Q40 55 34 48ZM54 48Q60 42 66 48Q60 55 54 48Z', '#c9f05a'), r(39, 45, 2.2, 7, K, 1), r(59, 45, 2.2, 7, K, 1), p('M46 60H54L50 65Z', P), l('M50 65V69M50 69Q46 73 42 70M50 69Q54 73 58 70', W, 2), l('M26 60L10 57M26 66L11 69M74 60L90 57M74 66L89 69', K, 2)),

  这: fig(C, gente(24, 44, 1.02, ''), r(50, 62, 22, 22, R, 3), l('M38 58L47 68', K, 5), l('M47 58v10h-10', K, 5), l('M10 88H92', Z, 3)),
  那: fig(C, gente(22, 44, 1.02, ''), r(78, 30, 15, 15, R, 2), l('M38 60Q52 58 68 44', K, 5, 'stroke-dasharray="1 8"'), l('M60 42h10v10', K, 5), l('M10 88H92', Z, 3)),
  哪: fig(C, r(10, 58, 21, 21, R, 3), r(39.500, 58, 21, 21, Y, 3), r(69, 58, 21, 21, B, 3), t(50, 47, 38, '?')),
  书: fig(C, p('M50 28Q32 18 12 24V76Q32 70 50 80Q68 70 88 76V24Q68 18 50 28Z', R), p('M50 32Q34 23 17 27V71Q34 66 50 75Q66 66 83 71V27Q66 23 50 32Z', W), l('M50 32V75', K, 2.6), l('M24 38Q34 36 43 41M24 48Q34 46 43 51M24 58Q34 56 43 61M57 41Q66 36 76 38M57 51Q66 46 76 48M57 61Q66 56 76 58', Z, 2.8)),
  字: fig(W, r(14, 14, 72, 72, 'none', 0, `stroke="${R}" stroke-width="3"`), l('M50 14V86M14 50H86M14 14L86 86M86 14L14 86', '#e9a79c', 1.6, 'stroke-dasharray="4 4"'), l('M50 22V29M27 41V34H73V41M36 48H63L50 57M50 57V75Q50 80 42 77M26 62H74', K, 5.4)),
  东西: fig(C, l('M8 52H92M8 88H92', M, 5), r(16, 28, 22, 21.500, R, 2), l('M27 28V49M16 38H38', Y, 3), c(57, 38, 11.500, B), l('M46 38Q57 30 68 38', W, 2.6), p('M76 24h12v25h-12z', G), r(79, 18, 6, 7, G), p('M18 66H40V80Q40 85 34 85H24Q18 85 18 80Z', Y), l('M40 69Q49 69 47 75T40 79', Y, 4), r(56, 62, 30, 7, R, 1), r(58, 69, 28, 7, W, 1, `stroke="${K}" stroke-width="1.500"`), r(55, 76, 32, 9, N, 1)),
  桌子: fig(C, r(10, 40, 80, 10, M, 2), r(16, 50, 8, 38, M), r(76, 50, 8, 38, M), l('M24 60H76', '#6d4526', 4), p('M58 26h14v9q0 5 -5 5h-4q-5 0 -5 -5z', R), l('M8 88H92', Z, 3)),
  椅子: fig(C, r(28, 14, 8, 74, M, 3), r(30, 18, 36, 8, M, 3), r(30, 32, 34, 7, M, 3), r(60, 14, 8, 44, M, 3), p('M24 54H74L78 62H24Z', R), r(66, 62, 8, 26, M, 3), l('M12 88H88', Z, 3)),
  电脑: fig(L, r(20, 22, 60, 42, K, 4), r(24, 26, 52, 34, B), l('M31 35H52M31 43H62M31 51H47', W, 3.2), p('M10 66H90L84 78H16Z', Z), r(42, 69, 16, 4, E, 2)),
  电视: fig(C, l('M38 12L50 24L64 10', K, 4), r(10, 24, 80, 52, K, 6), r(16, 30, 68, 40, L, 2), p('M16 70V60Q32 44 46 58T84 54V70Z', G), c(68, 42, 6.500, Y), r(28, 78, 6, 9, K), r(66, 78, 6, 9, K)),

  吃: fig(C, r(24, 66, 18, 22, T, 6), p('M4 100V96Q6 82 24 81H42Q60 82 62 100Z', G), c(36, 46, 26, T), p('M10 42Q7 16 36 16T61 36Q50 26 37 29Q30 36 26 48Q22 58 14 58Q10 50 10 42Z', K), c(47, 42, 2.8, K), p('M49 54Q58 48 63 50Q64 60 58 64Q50 64 49 54Z', '#6b1a10'), l('M97 38L64 54M97 50L65 58', M, 3.8), r(60, 49, 13, 12, G, 4)),
  喝: fig(C, r(24, 66, 18, 22, T, 6), p('M4 100V96Q6 82 24 81H42Q60 82 62 100Z', B), c(36, 46, 26, T), p('M10 42Q7 16 36 16T61 36Q50 26 37 29Q30 36 26 48Q22 58 14 58Q10 50 10 42Z', K), l('M43 41q4 3 8 0', K, 2.4), g('translate(75 46) rotate(-62)', p('M-15 -14H15L11 20H-11Z', W, `stroke="${K}" stroke-width="3"`), p('M-13.200 2L14 -9L10.500 18.500H-10.500Z', L)), l('M56 58h5', '#8a3a2a', 3)),
  水: fig('#d5e6f9', p('M50 12Q78 48 78 62A28 28 0 0 1 22 62Q22 48 50 12Z', B), l('M34 62Q35 75 46 79', W, 5, 'opacity=".8"')),
  茶: fig('#dfe9cf', vapor(46, 36, '#9db58a'), p('M20 42H72Q72 78 46 78T20 42Z', W), el(46, 43, 26, 6, '#7fa03a'), l('M72 48Q86 48 83 58T66 66', W, 5), el(46, 83, 30, 5, W), p('M74 84Q74 68 92 66Q94 82 74 84Z', G), l('M75 83L88 71', '#bfe0a0', 2)),
  米饭: fig(R, p('M22 50Q26 26 50 26T78 50Z', W), ...[[36, 40], [44, 33], [52, 40], [60, 34], [66, 43], [45, 46]].map(([x, y]) => el(x, y, 3, 1.6, '#ddd3bb', `transform="rotate(${x * 7} ${x} ${y})"`)), p('M16 50H84Q82 80 60 82H40Q18 80 16 50Z', N), r(38, 81, 24, 6, N, 2), l('M62 28L90 10M66 33L93 17', Y, 3.6)),
  菜: fig(C, el(50, 64, 42, 19, W, `stroke="${Z}" stroke-width="3"`), p('M50 66Q22 66 26 42Q36 30 44 42Q46 24 58 30Q72 30 68 46Q80 48 74 60Q66 70 50 66Z', G), l('M50 64Q48 50 44 42M50 64Q54 48 58 36M50 64Q62 58 68 50', '#9ed39a', 3), c(38, 68, 5, O), c(63, 69, 5, O), c(51, 72, 5, O)),
  水果: fig(C, c(30, 62, 19, O), maca(66, 60, 0.72), ...[[38, 30], [48, 30], [58, 30], [43, 38], [53, 38], [48, 46]].map(([x, y]) => c(x, y, 5.600, '#6a3fa0')), l('M48 25Q48 16 54 12', M, 3.4), c(24, 56, 3, '#fbb96a')),
  苹果: fig(Y, maca(50, 52, 1.12)),
  杯子: fig(L, p('M24 26H68V72Q68 82 58 82H34Q24 82 24 72Z', R), el(46, 26, 22, 5.500, '#8f2010'), l('M68 38Q86 38 84 53T68 66', R, 7)),
  饭店: fig('#cfe3f7', r(0, 84, 100, 16, Z), toldo(R), g('translate(50 13) scale(.32)', c(0, 0, 40, Y), p('M-26 -4H26Q24 20 8 22H-8Q-24 20 -26 -4Z', K), l('M-8 -10L20 -30M0 -9L27 -26', K, 5))),
  想: fig(C, gente(32, 58, 1.12, B), c(52, 38, 3.600, W), c(59, 31, 5, W), nuvem(72, 22, 0.78, W), maca(73, 21, 0.3)),
  喜欢: fig(Y, gente(38, 46, 1.25, G), p('M78 50S60 40 60 28C60 18 73 15 78 25C83 15 96 18 96 28C96 40 78 50 78 50Z', R)),
  咖啡: fig('#e7d6c1', vapor(46, 36, '#a98a6b'), p('M18 42H72V62Q72 80 54 80H36Q18 80 18 62Z', W), el(45, 43, 27, 6.500, '#4a2a17'), l('M72 48Q88 48 85 58T70 68', W, 6), el(46, 85, 36, 5, W), el(80, 82, 6, 4, '#4a2a17', 'transform="rotate(-30 80 82)"')),

  买: fig(C, p('M40 38H88L92 88H36Z', R), l('M52 46V32Q52 22 64 22T76 32V46', K, 4), c(18, 40, 13, Y, `stroke="${K}" stroke-width="2.500"`), t(18, 46, 16, '¥'), l('M14 62Q18 74 30 72m-7 -6l7 6l-6 7', K, 4)),
  钱: fig(C, r(10, 22, 64, 34, '#d36a5c', 3, 'transform="rotate(-8 42 39)"'), r(16, 32, 66, 35, R, 3), c(49, 49.500, 11, '#f3b7ad'), t(49, 55, 16, '¥', R), el(70, 84, 17, 6, '#c79a08'), el(70, 78, 17, 6, Y), el(70, 72, 17, 6, '#c79a08'), el(70, 66.500, 17, 6, Y)),
  块: fig(C, c(50, 50, 35, '#c79a08'), c(50, 47, 35, Y), c(50, 47, 27, 'none', 'stroke="#c79a08" stroke-width="3"'), t(50, 62, 42, '¥')),
  多少: fig(C, g('rotate(-18 50 50)', p('M22 38L42 20H84V80H42L22 62Z', Y), c(38, 50, 5, C), t(63, 65, 42, '?', R)), l('M36 56Q14 64 10 90', K, 3)),
  商店: fig('#cfe3f7', r(0, 84, 100, 16, Z), toldo(B)),
  衣服: fig(C, p('M36 20Q50 32 64 20L88 34L78 52L70 48V84H30V48L22 52L12 34Z', B), l('M36 20Q50 32 64 20', W, 4), r(55, 46, 10, 11, W, 1)),
  大: fig(C, c(40, 50, 32, R), c(85, 74, 8, Z)),
  小: fig(C, c(40, 50, 32, Z), c(85, 74, 8, R)),
  漂亮: fig('#dff0dd', l('M50 56V94', G, 5), p('M50 84Q32 84 28 68Q46 66 50 84ZM50 78Q66 78 72 62Q54 60 50 78Z', G), ...Array.from({ length: 6 }, (_, i) => el(50, 22, 9.500, 14, P, `transform="rotate(${i * 60} 50 38)"`)), c(50, 38, 8.500, Y)),
  一点儿: fig(L, p('M28 16H72L66 88H34Z', W, `stroke="${K}" stroke-width="4"`), p('M36.300 74H63.700L62.700 85H37.300Z', B)),

  昨天: tresDias(0), 今天: tresDias(1), 明天: tresDias(2),
  现在: fig(C, relogio(50, 46, 32, 14, -10, 0, -22, R), p('M50 82l9 14h-18z', R)),
  点: fig(C, relogio(50, 50, 36, 19, 0, 0, -26, R)),
  分钟: fig(C, r(44, 6, 12, 10, K, 2), l('M78 22L84 16', K, 5), c(50, 54, 34, W, `stroke="${K}" stroke-width="5"`), p('M50 54V25A29 29 0 0 1 77.600 45Z', R), l('M50 54L77 45', K, 4), c(50, 54, 4, K)),
  年: fig(C, ...[[0, 0, '#f9d9e4', P], [50, 0, '#dff0dd', G], [0, 50, '#f7e3c4', O], [50, 50, '#d5e6f9', '#fff']].map(([x, y, f, k]) => r(x, y, 50, 50, f) + r(x + 23, y + 28, 4, 16, M) + c(x + 25, y + 20, 12, k) + c(x + 16, y + 25, 7, k) + c(x + 34, y + 25, 7, k)), l('M50 0V100M0 50H100', C, 3)),
  月: fig(N, p('M62 14A38 38 0 1 0 88 68A32 32 0 1 1 62 14Z', Y), estrela(74, 34, 5, W), estrela(86, 48, 3, W), c(60, 40, 1.6, W)),
  号: fig(C, folha(16, 16, 68, 70, W, R), r(28, 10, 5, 12, K, 2), r(67, 10, 5, 12, K, 2), ...Array.from({ length: 15 }, (_, i) => r(23 + (i % 5) * 11.400, 36 + Math.floor(i / 5) * 15, 8.500, 9, i === 7 ? R : '#e3dcc9', 1.500)), l('M50 55.500m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0', R, 2.600)),
  星期: fig(C, l('M7 30H93', K, 4), ...Array.from({ length: 7 }, (_, i) => r(7 + i * 12.500, 36, 10.500, 34, i > 4 ? R : N, 2))),
  上午: solNoDia(25, 42), 中午: solNoDia(50, 27), 下午: solNoDia(77, 48),

  在: mapa(pino(c(50, 38, 10, W))),
  哪儿: mapa(pino(t(50, 51, 36, '?', W))),
  里: fig(C, l('M10 86H90', Z, 4), r(24, 38, 52, 46, '#fbe07a'), c(50, 64, 14, R), l('M24 38V84H76V38', '#c79a08', 6)),
  上: caixa([52, 24]), 下: fig(C, l('M10 88H90', Z, 4), r(14, 34, 72, 9, M, 2), r(20, 43, 7, 45, M), r(73, 43, 7, 45, M), c(50, 74, 13, R)),
  前面: caixa([42, 74]), 后面: caixa([74, 38], true),
  学校: fig('#cfe3f7', r(0, 84, 100, 16, G), predio('#e9b44c', p('M10 40L50 16L90 40Z', R) + l('M50 16V4', K, 3) + p('M50 3h15l-4 4.500l4 4.500h-15z', R) + c(50, 31, 6, W, `stroke="${K}" stroke-width="2"`) + l('M50 28V31H53', K, 1.800))),
  医院: fig('#cfe3f7', r(0, 84, 100, 16, Z), predio(W, r(16, 32, 68, 7, G) + r(37, 8, 26, 26, G, 3) + r(47, 12, 6, 18, W) + r(41, 18, 18, 6, W))),
  去: fig(C, casa(22, 58, 0.62, Z, E), g('translate(52 74)', c(3, -29, 6.500, K), l('M2 -21L0 -5M0 -5L-8 9M0 -5L9 8M2 -18L11 -9M2 -18L-7 -9', K, 5)), l('M66 58H92m-9 -9l9 9l-9 9', R, 6), l('M6 86H94', Z, 3)),
  来: fig(C, gente(22, 47, 0.95, R), g('translate(78 74)', c(-3, -29, 6.500, K), l('M-2 -21L0 -5M0 -5L8 9M0 -5L-9 8M-2 -18L-11 -9M-2 -18L7 -9', K, 5)), l('M64 34H42m9 -9l-9 9l9 9', R, 6), l('M6 90H94', Z, 3)),
  回: fig(C, casa(28, 54, 0.86), l('M58 80H76Q90 80 90 62T76 44H62m9 -9l-9 9l9 9', R, 6), l('M4 86H56', Z, 3)),
  住: fig(N, r(0, 86, 100, 14, '#101728'), r(22, 46, 56, 40, R), p('M12 49L50 16L88 49Z', K), r(32, 54, 24, 22, Y), g('translate(44 65) scale(.42)', c(0, -6, 11, K), p('M-20 27Q-20 8 0 8T20 27Z', K)), r(63, 60, 11, 26, M), estrela(16, 18, 4, W), estrela(84, 14, 3, W)),

  看: fig(L, p('M8 50Q50 8 92 50Q50 92 8 50Z', W, `stroke="${K}" stroke-width="5"`), c(50, 50, 17, M), c(50, 50, 8.500, K), c(56, 44, 3.600, W)),
  听: fig(Y, p('M26 44Q26 14 52 14T76 42Q76 54 66 62Q60 68 58 78Q54 90 42 88Q32 86 32 76', T), l('M38 44Q38 27 52 27T64 42Q64 50 54 54Q46 58 50 66', '#a8693f', 5), l('M84 30Q92 42 84 56', K, 4), l('M16 30Q8 44 16 58', K, 4)),
  读: fig(C, gente(34, 34, 1.05, B, 'longo'), p('M34 66Q22 58 8 62V90Q22 86 34 93Q46 86 60 90V62Q46 58 34 66Z', W, `stroke="${K}" stroke-width="3"`), l('M34 66V93', K, 2.600), l('M62 30q6 7 0 14M71 24q11 13 0 26M80 18q16 19 0 38', R, 4)),
  写: fig(W, l('M12 78Q22 66 30 78T48 78', B, 4.600), l('M12 90H88', Z, 2.400), g('translate(50 78) rotate(45)', p('M0 0L-6 -14H6Z', T), p('M0 0L-2.400 -5.600H2.400Z', K), r(-6, -58, 12, 44, Y), r(-6, -64, 12, 8, Z), r(-6, -72, 12, 9, P, 3))),
  坐: fig(C, r(24, 34, 7, 54, M, 2), r(24, 58, 40, 7, M, 2), r(57, 62, 7, 26, M, 2), c(44, 22, 10, K), l('M43 38V54H64V80H74', B, 12), l('M44 40L60 48', T, 6), l('M10 88H92', Z, 3)),
  开: fig('#d9dfe9', r(26, 10, 48, 76, K), r(31, 15, 38, 71, Y), p('M31 15L58 24V94L31 86Z', R), c(52, 58, 2.800, Y), l('M8 86H26M74 86H92', E, 4)),
  学习: fig('#dfe5d3', gente(38, 32, 1.05, R), r(6, 74, 88, 8, M, 2), p('M38 74Q28 66 16 69V60Q28 57 38 64Q48 57 60 60V69Q48 66 38 74Z', W, `stroke="${K}" stroke-width="2.600"`), l('M82 74V50L70 36', K, 4), p('M60 40L72 28L80 38Z', Y), r(76, 70, 14, 4, K)),
  工作: fig('#d9dfe9', l('M38 34V26Q38 20 44 20H56Q62 20 62 26V34', K, 5), r(12, 32, 76, 50, M, 5), r(12, 52, 76, 5, '#5f3a20'), r(44, 48, 12, 13, Y, 2)),
  睡觉: fig(N, p('M80 10A12 12 0 1 0 90 28A10 10 0 1 1 80 10Z', Y), r(8, 36, 7, 50, M, 2), r(8, 66, 84, 12, M, 2), r(85, 58, 7, 28, M, 2), r(16, 52, 24, 14, W, 5), c(34, 49, 10, T), p('M24 48Q24 37 35 38Q42 38 44 44Q34 42 24 48Z', K), l('M35 50q3 2 6 0', K, 1.800), p('M42 66V56Q56 46 72 50Q85 52 85 66Z', R), t(56, 34, 15, 'z', W), t(66, 24, 11, 'z', W)),
  打电话: fig(G, g('rotate(-40 48 54)', p('M12 40Q12 30 24 30H74Q86 30 86 40V52H66V44H32V52H12Z', W)), l('M66 26Q80 34 82 50M72 14Q92 24 95 48', Y, 4.600)),
  电影: fig('#d9dfe9', r(12, 42, 76, 44, K, 4), g('rotate(-12 12 40)', r(12, 24, 76, 15, K, 2), ...[0, 1, 2, 3].map((i) => p(`M${18 + i * 19} 24h10l-7 15h-10z`, W))), p('M42 52L64 64L42 76Z', Y)),

  天气: fig('#cfe3f7', c(66, 34, 16, Y), ...Array.from({ length: 8 }, (_, i) => l('M0 -21V-27', Y, 4, `transform="translate(66 34) rotate(${i * 45})"`)), nuvem(40, 52, 1.05, W), l('M26 78l-4 10M42 78l-4 10M58 78l-4 10', B, 4)),
  冷: fig('#d5e6f9', ...[0, 60, 120].map((a) => l('M50 14V86M50 26L41 18M50 26L59 18M50 74L41 82M50 74L59 82', B, 5, `transform="rotate(${a} 50 50)"`))),
  热: fig('#f7b27a', c(62, 38, 20, Y), ...Array.from({ length: 10 }, (_, i) => l('M0 -26V-33', Y, 5, `transform="translate(62 38) rotate(${i * 36})"`)), r(18, 14, 14, 58, W, 7), r(22, 26, 6, 48, R, 3), c(25, 78, 12, W), c(25, 78, 8, R)),
  下雨: fig('#c4d2e3', nuvem(48, 26, 1.150, E), l('M20 52l-4 9M36 50l-4 9M76 52l-4 9M88 60l-4 9M14 72l-4 9', B, 4), p('M26 74Q30 50 54 50T82 74Q75 68 68 74Q61 68 54 74Q47 68 40 74Q33 68 26 74Z', R), l('M54 52V88Q54 95 47 93', K, 4)),
  喂: fig(C, gente(36, 48, 1.200, O, 'longo'), r(50, 40, 9, 20, K, 4, 'transform="rotate(12 54 50)"'), l('M56 66Q62 72 64 86', T, 8), balao(60, 10, 32, 23, W, 1), t(76, 27, 16, '!', R)),
  医生: fig('#cfe8dd', gente(50, 36, 1.350, W), p('M43 58L50 72L57 58L54 57H46Z', L), l('M38 60Q36 78 48 80M62 60V72', K, 3.400), c(50, 80, 4, K), c(62, 75, 4, E), r(66, 82, 10, 3.400, R), r(69.300, 78.700, 3.400, 10, R)),
  飞机: fig('#cfe3f7', nuvem(20, 84, 0.6, '#e6f1fb'), nuvem(82, 16, 0.5, '#e6f1fb'), g('rotate(-22 50 50)', p('M10 50Q10 42 24 42H78Q94 44 94 50T78 58H24Q10 58 10 50Z', W), p('M44 46L30 14H42L64 46ZM44 54L30 86H42L64 54Z', R), p('M14 46L6 28H16L28 44Z', R), ...[56, 64, 72].map((x) => c(x, 48, 2, B)))),
  出租车: fig(C, l('M4 78H96', Z, 4), r(40, 24, 20, 9, K, 2), t(50, 31.500, 7, 'TAXI', Y), p('M26 50L34 34H66L76 50Z', K), p('M36 48L41 38H49V48ZM53 48V38H63L69 48Z', L), p('M8 72V56Q8 50 16 50H82Q92 50 92 60V72Z', Y), ...Array.from({ length: 10 }, (_, i) => r(14 + i * 7, 59 + (i % 2) * 3.500, 7, 3.500, K)), c(28, 73, 9, K), c(28, 73, 3.600, W), c(74, 73, 9, K), c(74, 73, 3.600, W))
};

// Desenhos parecidos não podem ser alternativas um do outro.
const PARECIDOS = [
  ['人', '他', '她', '谁', '先生', '小姐', '老师', '学生', '同学', '朋友', '爸爸', '妈妈', '儿子', '女儿', '我', '你', '我们', '医生', '高兴', '说', '想', '喂', '你好', '再见', '来', '去'],
  ['家', '住', '回', '学校', '饭店', '商店', '医院', '买'], ['爱', '喜欢', '朋友'], ['水果', '苹果', '和', '想'], ['茶', '咖啡', '杯子', '喝', '水', '一点儿'], ['吃', '米饭', '菜', '饭店'],
  ['点', '现在', '分钟'], ['今天', '明天', '昨天', '号', '星期'], ['上午', '中午', '下午', '热', '天气'], ['天气', '下雨', '冷'], ['月', '睡觉', '住'], ['书', '读', '学习', '学生', '字', '写'],
  ['在', '哪儿'], ['钱', '块', '多少', '买'], ['打电话', '喂'], ['哪', '哪儿', '几', '谁', '多少'], ['椅子', '坐'], ['大', '小', '一', '多', '少'], ['说', '读', '听', '喂'], ['去', '来', '回'], ['电视', '电影', '电脑'], ['桌子', '学习', '下'], ['工作', '学习']
];
export const confunde = (a, b) => PARECIDOS.some((x) => x.includes(a) && x.includes(b));

/** Três figuras que não se confundem com a certa nem entre si. Assunto igual primeiro. */
export function erradasDe(w, mexer = (x) => x) {
  const perto = mexer(palavras.filter((p) => desenhos[p.hanzi] && p.hanzi !== w.hanzi)).sort((a, b) => (b.pacote === w.pacote) - (a.pacote === w.pacote));
  const out = [];
  for (const p of perto) {
    if (p.pt === w.pt || [w, ...out].some((x) => confunde(x.hanzi, p.hanzi))) continue;
    out.push(p);
    if (out.length === 3) break;
  }
  return out;
}

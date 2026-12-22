// Contas da mesa da Mimaki, em milímetros. O zero é o canto direito de baixo, como no RasterLink.
export const MESA = { l: 300, a: 420 };
export const PADRAO = {
  x: 0, y: 0, escalaX: 1, escalaY: 1, giro: 0, espelho: 0, colunas: 1, linhas: 1, entreX: 0, entreY: 0,
  corteCima: 0, corteBaixo: 0, corteEsq: 0, corteDir: 0
};
const FOLGA = 0.05; // arredondamento dos pontos da máquina

export const limitar = (v, min, max) => Math.min(max, Math.max(min, v));
export const redondo = (v, casas = 2) => Number(v.toFixed(casas));
export const deitada = (aj) => aj.giro === 90 || aj.giro === 270;
export const igual = (a, b) => Object.keys(PADRAO).every((k) => a[k] === b[k]);

// arte: { l, a } em 100%. Devolve o recorte (em 100%), a peça antes e depois do giro e o total ocupado desde o zero.
export function medir(arte, aj) {
  const corte = { l: arte.l - aj.corteEsq - aj.corteDir, a: arte.a - aj.corteCima - aj.corteBaixo };
  const reta = { l: corte.l * aj.escalaX, a: corte.a * aj.escalaY };
  const peca = deitada(aj) ? { l: reta.a, a: reta.l } : reta;
  const grupo = {
    l: aj.colunas * peca.l + (aj.colunas - 1) * aj.entreX,
    a: aj.linhas * peca.a + (aj.linhas - 1) * aj.entreY
  };
  const total = { l: aj.x + grupo.l, a: aj.y + grupo.a };
  return { corte, reta, peca, grupo, total, cabe: corte.l > 0 && corte.a > 0 && total.l <= MESA.l + FOLGA && total.a <= MESA.a + FOLGA };
}

// Muda a largura ou a altura final da peça ('l' ou 'a') para `mm`, com ou sem manter a proporção.
export function redimensionar(arte, aj, lado, mm, proporcao) {
  const { corte } = medir(arte, aj);
  const eixoX = (lado === 'l') !== deitada(aj);
  return escalar(aj, lado, mm / (eixoX ? corte.l : corte.a), proporcao);
}
export function escalar(aj, lado, fator, proporcao) {
  const f = limitar(redondo(fator, 4), 0.01, 10);
  if (proporcao) return { ...aj, escalaX: f, escalaY: f };
  return (lado === 'l') !== deitada(aj) ? { ...aj, escalaX: f } : { ...aj, escalaY: f };
}
export const escalaDe = (aj, lado) => ((lado === 'l') !== deitada(aj) ? aj.escalaX : aj.escalaY);

// Leva o grupo para (x, y) sem deixar sair da mesa.
export function mover(arte, aj, x, y) {
  const { grupo } = medir(arte, aj);
  return { ...aj, x: redondo(limitar(x, 0, Math.max(0, MESA.l - grupo.l))), y: redondo(limitar(y, 0, Math.max(0, MESA.a - grupo.a))) };
}
export function centralizar(arte, aj) {
  const { grupo } = medir(arte, aj);
  return mover(arte, aj, (MESA.l - grupo.l) / 2, (MESA.a - grupo.a) / 2);
}
// Quantas cópias cabem da posição atual até a borda da mesa.
export function encher(arte, aj) {
  const { peca } = medir(arte, aj);
  const n = (livre, tam, vao) => Math.max(1, Math.floor((livre + vao + FOLGA) / (tam + vao)));
  return { ...aj, colunas: n(MESA.l - aj.x, peca.l, aj.entreX), linhas: n(MESA.a - aj.y, peca.a, aj.entreY) };
}

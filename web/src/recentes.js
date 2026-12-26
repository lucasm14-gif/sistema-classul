// Os últimos pedidos e clientes abertos neste aparelho: a busca (⌘K) começa por eles.
const CHAVE = 'classul_recentes';
const MAX = 6;

export function recentes() {
  try {
    const l = JSON.parse(localStorage.getItem(CHAVE));
    return Array.isArray(l) ? l.filter((x) => x && (x.tipo === 'pedido' || x.tipo === 'cliente') && Number.isInteger(x.id)) : [];
  } catch {
    return [];
  }
}

export function lembrar(tipo, id) {
  if (!Number.isInteger(id)) return;
  localStorage.setItem(CHAVE, JSON.stringify([{ tipo, id }, ...recentes().filter((x) => x.tipo !== tipo || x.id !== id)].slice(0, MAX)));
}

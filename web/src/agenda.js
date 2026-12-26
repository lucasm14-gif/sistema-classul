// Contas da agenda de entregas (Pedidos, visão Agenda): semanas de segunda a domingo e em
// que lugar cada pedido aparece.
import { addDaysISO } from './constants.js';
import { atrasado, porEntrega } from './pedidos.js';

const diaDaSemana = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
};
export const segundaDe = (iso) => addDaysISO(iso, -((diaDaSemana(iso) + 6) % 7));
export const semanasDe = (inicio, quantas) => Array.from({ length: quantas }, (_, s) => Array.from({ length: 7 }, (_, d) => addDaysISO(inicio, s * 7 + d)));
export const fimDeSemana = (iso) => [0, 6].includes(diaDaSemana(iso));

// Cada pedido em um lugar só: atrasado e sem data ficam na bandeja; o resto, no dia dele.
export function distribuir(pedidos) {
  const dias = new Map();
  const atrasados = [];
  const semData = [];
  for (const o of [...pedidos].sort(porEntrega)) {
    if (!o.due_date) {
      if (o.status !== 'entregue') semData.push(o);
    } else if (atrasado(o)) atrasados.push(o);
    else dias.set(o.due_date, [...(dias.get(o.due_date) || []), o]);
  }
  return { dias, atrasados, semData };
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const mesCurto = (iso) => MESES[Number(iso.slice(5, 7)) - 1].slice(0, 3);

// "dezembro de 2026", "dezembro e janeiro", "dezembro de 2026 a fevereiro de 2027"
export function tituloDoPeriodo(de, ate) {
  const [a, b] = [de, ate].map((iso) => ({ mes: MESES[Number(iso.slice(5, 7)) - 1], ano: iso.slice(0, 4) }));
  if (a.mes === b.mes && a.ano === b.ano) return `${a.mes} de ${a.ano}`;
  return a.ano === b.ano ? `${a.mes} e ${b.mes} de ${a.ano}` : `${a.mes} de ${a.ano} e ${b.mes} de ${b.ano}`;
}

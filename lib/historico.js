// Histórico dos pedidos: quem criou, moveu, mudou ou arquivou, e quando. Alimenta a linha
// do tempo dentro do pedido e o "Enquanto você esteve fora" da tela Hoje (novidades.js).
import { q } from './db.js';

// Campos que valem uma linha no histórico quando mudam.
const CAMPOS = ['customer_name', 'phone', 'description', 'product_type', 'case_color', 'size', 'product', 'value', 'due_date', 'pickup_time', 'payment_status'];
const curto = (v) => (v === null || v === undefined || v === '' ? null : String(v).slice(0, 160));

// Nunca lança: um problema no registro não pode derrubar a mudança do pedido.
export async function registrar(pedidoId, tipo, autor, dados = {}) {
  try {
    await q('INSERT INTO order_events (order_id, tipo, autor, dados) VALUES ($1, $2, $3, $4)', [pedidoId, tipo, autor || null, JSON.stringify(dados)]);
  } catch (err) {
    console.error('histórico do pedido:', err.message);
  }
}

// { due_date: ['2026-12-28', '2027-01-04'] }: só o que mudou de verdade.
export function diferencas(antes, depois) {
  const mudou = {};
  for (const campo of CAMPOS) {
    const [a, b] = [antes[campo] ?? '', depois[campo] ?? ''].map(String);
    if (a !== b) mudou[campo] = [curto(a), curto(b)];
  }
  return mudou;
}

export function lerEvento(linha) {
  let dados = {};
  try {
    dados = JSON.parse(linha.dados || '{}');
  } catch {
    dados = {};
  }
  return { ...linha, dados };
}

// Quanto tempo o pedido ficou em cada etapa. `desde` nulo: entrou nela antes de o
// sistema guardar o histórico, então não dá para saber.
export function etapasDoPedido(pedido, eventos) {
  const mudancas = eventos.filter((e) => e.tipo === 'etapa');
  const criado = eventos.find((e) => e.tipo === 'criado');
  let etapa = mudancas.length ? mudancas[0].dados.de : pedido.status;
  let desde = criado || etapa === 'novo' ? (criado || pedido).created_at : null;
  if (!mudancas.length && !criado && etapa === 'entregue') desde = pedido.delivered_at;
  const etapas = [];
  for (const m of mudancas) {
    etapas.push({ etapa, desde, ate: m.created_at });
    etapa = m.dados.para;
    desde = m.created_at;
  }
  return [...etapas, { etapa, desde: desde || null, ate: null }];
}

export async function historicoDoPedido(pedido) {
  const [linhas, avisos, recados, anexos] = await Promise.all([
    q('SELECT * FROM order_events WHERE order_id = $1 ORDER BY created_at ASC, id ASC', [pedido.id]),
    q('SELECT * FROM message_log WHERE order_id = $1', [pedido.id]),
    q('SELECT * FROM order_comments WHERE order_id = $1', [pedido.id]),
    q('SELECT * FROM attachments WHERE order_id = $1', [pedido.id])
  ]).then((rs) => rs.map((r) => r.rows));
  const eventos = linhas.map(lerEvento);
  const itens = eventos.map((e) => ({ id: `e${e.id}`, tipo: e.tipo, quando: e.created_at, autor: e.autor, dados: e.dados }));

  // O que aconteceu antes de existir o registro, ou mora em outra tabela.
  if (!eventos.some((e) => e.tipo === 'criado')) itens.push({ id: 'criado', tipo: 'criado', quando: pedido.created_at, autor: pedido.created_by || null, dados: {} });
  if (pedido.delivered_at && !eventos.some((e) => e.tipo === 'etapa' && e.dados.para === 'entregue')) {
    itens.push({ id: 'entregue', tipo: 'etapa', quando: pedido.delivered_at, autor: null, dados: { para: 'entregue' } });
  }
  const comAutor = new Set(eventos.filter((e) => e.tipo === 'arquivo').map((e) => e.dados.anexo));
  for (const a of anexos) {
    if (!comAutor.has(a.id)) itens.push({ id: `a${a.id}`, tipo: 'arquivo', quando: a.created_at, autor: null, dados: { nome: a.name, categoria: a.category } });
  }
  for (const c of recados) itens.push({ id: `c${c.id}`, tipo: 'recado', quando: c.created_at, autor: c.author, dados: { texto: c.body } });
  for (const m of avisos) {
    itens.push({ id: `m${m.id}`, tipo: 'aviso', quando: m.created_at, autor: null, dados: { etapa: m.status_trigger, enviado: Boolean(Number(m.success)), texto: m.success ? m.body : m.error } });
  }
  itens.sort((a, b) => new Date(b.quando) - new Date(a.quando));
  return { itens, etapas: etapasDoPedido(pedido, eventos) };
}

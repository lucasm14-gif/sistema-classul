// "Enquanto você esteve fora": o que os outros (equipe, Hermes, clientes no site) fizeram
// desde a última vez que a pessoa disse "Ok, vi". O que ela mesma fez não entra, e o que
// espera decisão também não: isso já está na fila (painel.js). Só LÊ.
import { q } from './db.js';
import { parseValueBRL } from './orders.js';
import { formatOrderNumber } from './whatsapp.js';
import { ensureAgentesSchema } from './agentes.js';
import { ehTelefoneDeTeste } from './testes.js';
import { lerEvento } from './historico.js';

const DIA = 864e5;
const ETAPA = { novo: 'Novo', producao: 'Em produção', pronto: 'Pronto', entregue: 'Entregue' };
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const mesmo = (a, b) => Boolean(a && b) && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
const cortar = (s, max = 140) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

// "Marta, João e mais 2"
function nomes(lista) {
  const [a, b, c, ...resto] = [...new Set(lista.map((p) => p.nome))];
  if (!b) return a || '';
  if (!c) return `${a} e ${b}`;
  return resto.length ? `${a}, ${b} e mais ${resto.length + 1}` : `${a}, ${b} e ${c}`;
}

async function pessoa(nome) {
  if (!nome) return null;
  const { rows } = await q('SELECT id, novidades_ate FROM employees WHERE LOWER(name) = LOWER($1) AND active = 1 LIMIT 1', [nome]);
  return rows[0] || null;
}

const data = (v) => {
  const d = v ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

// `visto`: o que o aparelho lembra, para quem usa sem escolher o nome.
async function desdeQuando(usuario, visto) {
  const agora = Date.now();
  const marcas = [data((await pessoa(usuario))?.novidades_ate), data(visto)].filter((d) => d && d.getTime() <= agora);
  const ultima = marcas.length ? Math.max(...marcas.map((d) => d.getTime())) : agora - DIA;
  return new Date(Math.max(ultima, agora - 7 * DIA));
}

export async function novidades({ usuario = null, visto = null } = {}) {
  await ensureAgentesSchema();
  const ate = new Date();
  const desde = await desdeQuando(usuario, visto);
  const [eventos, avisos, recados, agentes, leads, placas, falhas] = await Promise.all([
    q('SELECT e.*, o.customer_name, o.phone, o.value FROM order_events e LEFT JOIN orders o ON o.id = e.order_id WHERE e.created_at > $1 ORDER BY e.id ASC LIMIT 600', [desde]),
    q('SELECT m.*, o.customer_name FROM message_log m JOIN orders o ON o.id = m.order_id WHERE m.created_at > $1 ORDER BY m.id ASC LIMIT 200', [desde]),
    q('SELECT c.*, o.customer_name FROM order_comments c JOIN orders o ON o.id = c.order_id WHERE c.created_at > $1 ORDER BY c.id ASC LIMIT 100', [desde]),
    q(
      `SELECT m.id, m.autor, m.tipo, m.texto, m.estado, m.resposta, m.referencia, m.respondido_por, m.respondido_em, m.created_at, m.dados, a.slug, a.nome
         FROM agente_mensagens m JOIN agentes a ON a.id = m.agente_id
        WHERE (m.created_at > $1 OR m.respondido_em > $1) AND m.autor <> 'lucas' ORDER BY m.id ASC LIMIT 300`,
      [desde]
    ),
    q('SELECT COUNT(*)::int AS n FROM leads WHERE created_at > $1', [desde]),
    q('SELECT COUNT(*)::int AS n FROM plate_designs WHERE created_at > $1', [desde]),
    q("SELECT COUNT(*)::int AS n FROM hermes_events WHERE direction = 'saida' AND ok = 0 AND created_at > $1", [desde])
  ]).then((rs) => rs.map((r) => r.rows));

  const linhas = [];
  const linha = (id, titulo, extra = {}) => linhas.push({ id, tom: 'feito', titulo, sub: '', ...extra });
  const pedido = (e) => ({ id: e.order_id, numero: formatOrderNumber(e.order_id), nome: e.customer_name || e.dados?.cliente || formatOrderNumber(e.order_id) });
  const ultimo = (lista) => lista.map((x) => x.created_at).sort((a, b) => new Date(b) - new Date(a))[0];
  const quem = (lista) => {
    const autores = [...new Set(lista.map((x) => x.autor).filter(Boolean))];
    return autores.length && autores.length < 3 ? `por ${autores.join(' e ')}` : '';
  };
  const juntar = (...partes) => partes.filter(Boolean).join(', ');

  // ---- o que deu errado ----
  const porAviso = new Map(); // vale a última tentativa de cada etapa de cada pedido
  for (const m of avisos) porAviso.set(`${m.order_id}-${m.status_trigger}`, m);
  const tentativas = [...porAviso.values()];
  for (const m of tentativas.filter((x) => !Number(x.success))) {
    linha(`aviso-${m.id}`, `O aviso no WhatsApp não chegou a ${m.customer_name}`, { tom: 'erro', sub: cortar(m.error), quando: m.created_at, pedidos: [pedido(m)] });
  }
  for (const m of agentes.filter((x) => x.estado === 'erro' && !ehTelefoneDeTeste(x.referencia))) {
    linha(`agente-${m.id}`, 'Uma nota fiscal não saiu', { tom: 'erro', sub: cortar(m.resposta), quando: m.respondido_em || m.created_at, ir: `atendimento/hermes/${m.slug}` });
  }
  if (falhas[0]?.n) linha('hermes', `O Hermes não recebeu ${plural(falhas[0].n, 'aviso', 'avisos')} do sistema`, { tom: 'erro', sub: 'O servidor dele pode ter ficado fora do ar', ir: 'settings' });

  // ---- pedidos, sem o que a própria pessoa fez ----
  const alheios = eventos.map(lerEvento).filter((e) => !mesmo(e.autor, usuario) && !ehTelefoneDeTeste(e.phone));
  const criados = alheios.filter((e) => e.tipo === 'criado');
  if (criados.length) {
    const p = criados.map(pedido);
    linha('criados', p.length === 1 ? `Pedido novo: ${p[0].nome}` : `${p.length} pedidos novos`, { sub: juntar(p.length > 1 && nomes(p), quem(criados)), quando: ultimo(criados), pedidos: p });
  }
  // O caminho inteiro de cada pedido conta uma vez, pela etapa em que ele parou.
  const caminho = new Map();
  for (const e of alheios.filter((x) => x.tipo === 'etapa')) caminho.set(e.order_id, { ...e, de: caminho.get(e.order_id)?.de || e.dados.de });
  for (const etapa of ['entregue', 'pronto', 'producao', 'novo']) {
    const movidos = [...caminho.values()].filter((e) => e.dados.para === etapa && e.de !== etapa);
    if (!movidos.length) continue;
    const p = movidos.map(pedido);
    const nome = etapa === 'novo' ? 'voltou para Novo' : `foi para ${ETAPA[etapa]}`;
    linha(`etapa-${etapa}`, p.length === 1 ? `${p[0].nome} ${nome}` : `${p.length} pedidos ${etapa === 'novo' ? 'voltaram para Novo' : `foram para ${ETAPA[etapa]}`}`, {
      sub: juntar(p.length > 1 && nomes(p), quem(movidos)),
      quando: ultimo(movidos),
      etapa,
      pedidos: p
    });
  }
  const editados = alheios.filter((e) => e.tipo === 'editado');
  const mudou = (campo, vale = () => true) => {
    const por = new Map();
    for (const e of editados) if (e.dados.campos?.[campo]) por.set(e.order_id, e);
    return [...por.values()].filter((e) => vale(e.dados.campos[campo][1]));
  };
  const pagos = mudou('payment_status', (v) => v === 'pago');
  if (pagos.length) {
    const p = pagos.map(pedido);
    const total = pagos.reduce((s, e) => s + parseValueBRL(e.value), 0);
    linha('pagos', p.length === 1 ? `${p[0].nome} pagou` : `${p.length} pedidos pagos`, {
      sub: juntar(p.length > 1 && nomes(p), total > 0 && total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }), quem(pagos)),
      quando: ultimo(pagos),
      pedidos: p
    });
  }
  const remarcados = mudou('due_date');
  if (remarcados.length) {
    const p = remarcados.map(pedido);
    const nova = remarcados[0].dados.campos.due_date[1];
    linha('remarcados', p.length === 1 ? (nova ? `Entrega de ${p[0].nome} agora é ${nova.slice(5).split('-').reverse().join('/')}` : `${p[0].nome} ficou sem data de entrega`) : `${p.length} entregas com data nova`, {
      sub: juntar(p.length > 1 && nomes(p), quem(remarcados)),
      quando: ultimo(remarcados),
      pedidos: p
    });
  }
  const arquivados = alheios.filter((e) => e.tipo === 'arquivado');
  if (arquivados.length) {
    const p = arquivados.map(pedido);
    linha('arquivados', p.length === 1 ? `${p[0].nome} foi arquivado` : `${p.length} pedidos arquivados`, { sub: juntar(p.length > 1 && nomes(p), quem(arquivados)), quando: ultimo(arquivados), pedidos: p });
  }
  for (const e of alheios.filter((x) => x.tipo === 'excluido')) {
    linha(`excluido-${e.id}`, `O pedido ${formatOrderNumber(e.order_id)}, de ${e.dados.cliente}, foi excluído`, { sub: quem([e]), quando: e.created_at });
  }
  for (const c of recados.filter((x) => !mesmo(x.author, usuario)).slice(-4)) {
    linha(`recado-${c.id}`, `${c.author || 'Alguém'} escreveu em ${c.customer_name}`, { sub: cortar(c.body), quando: c.created_at, pedidos: [pedido(c)] });
  }

  // ---- WhatsApp, Hermes e site ----
  // o aviso que saiu porque a própria pessoa moveu o pedido não é novidade para ela
  const meus = new Set(eventos.map(lerEvento).filter((e) => e.tipo === 'etapa' && mesmo(e.autor, usuario)).map((e) => `${e.order_id}-${e.dados.para}`));
  const enviados = tentativas.filter((m) => Number(m.success) && !meus.has(`${m.order_id}-${m.status_trigger}`));
  if (enviados.length) {
    const p = enviados.map(pedido);
    linha('avisos', p.length === 1 ? `${p[0].nome} recebeu o aviso no WhatsApp` : `${p.length} avisos enviados no WhatsApp`, { sub: p.length > 1 ? nomes(p) : `Etapa ${ETAPA[enviados[0].status_trigger] || enviados[0].status_trigger}`, quando: ultimo(enviados), pedidos: p });
  }
  const notas = agentes.filter((m) => m.estado === 'emitida' && !mesmo(m.respondido_por, usuario) && !ehTelefoneDeTeste(m.referencia));
  if (notas.length) linha('notas', plural(notas.length, 'nota fiscal emitida', 'notas fiscais emitidas'), { sub: `por ${[...new Set(notas.map((m) => m.respondido_por || 'Lucas'))].join(' e ')}`, quando: notas.at(-1).respondido_em, ir: 'notas' });
  const porAgente = new Map();
  for (const m of agentes.filter((x) => x.tipo === 'info' && !ehTelefoneDeTeste(x.referencia))) porAgente.set(m.slug, [...(porAgente.get(m.slug) || []), m]);
  for (const [slug, lista] of porAgente) {
    linha(`hermes-${slug}`, `${lista[0].nome}: ${plural(lista.length, 'recado', 'recados')} do Hermes`, { sub: cortar(lista.at(-1).texto), quando: lista.at(-1).created_at, ir: `atendimento/hermes/${slug}` });
  }
  if (placas[0]?.n) linha('placas', plural(placas[0].n, 'placa montada no site', 'placas montadas no site'), { ir: 'site-plates' });
  if (leads[0]?.n) linha('leads', plural(leads[0].n, 'clique no WhatsApp do site', 'cliques no WhatsApp do site'), { ir: 'leads' });

  return {
    desde: desde.toISOString(),
    ate: ate.toISOString(),
    erros: linhas.filter((l) => l.tom === 'erro').length,
    linhas
  };
}

// "Ok, vi": guarda no cadastro da pessoa, então vale em qualquer aparelho dela.
export async function marcarVisto(usuario, ate) {
  const quem = await pessoa(usuario);
  const quando = data(ate);
  if (!quem || !quando) return { salvo: false };
  const limite = new Date(Math.min(quando.getTime(), Date.now()));
  if (!quem.novidades_ate || new Date(quem.novidades_ate) < limite) await q('UPDATE employees SET novidades_ate = $1 WHERE id = $2', [limite, quem.id]);
  return { salvo: true };
}

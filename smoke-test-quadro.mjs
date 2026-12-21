// Quadro de pedidos: prazos, filtros, busca, dias úteis e as rotas que o quadro usa.
// Banco em memória (pg-mem); não toca em produção.
process.env.API_TOKEN = 'teste-token';
for (const k of ['DATABASE_URL', 'EVOLUTION_URL', 'EVOLUTION_APIKEY', 'EVOLUTION_INSTANCE']) process.env[k] = '';

import { newDb } from 'pg-mem';

const raiz = new URL('./', import.meta.url);
const { _setPoolForTests, q } = await import(new URL('lib/db.js', raiz));
const { default: app } = await import(new URL('api/index.js', raiz));
const { FILTROS, combina, porEntrega, prazo, resolvido, resumoProduto, somaDiasUteis } = await import(new URL('web/src/pedidos.js', raiz));
const { addDaysISO, todayISO } = await import(new URL('web/src/constants.js', raiz));

const check = (nome, ok, extra = '') => {
  console.log(`${ok ? '✅' : '❌'} ${nome}${extra ? ` — ${extra}` : ''}`);
  if (!ok) process.exitCode = 1;
};

// ---------- Regras puras ----------
const hoje = todayISO();
const dia = (n) => addDaysISO(hoje, n);
const p = (extra) => ({ id: 1, status: 'novo', payment_status: 'pendente', customer_name: 'José Ávila', order_number: '#0001', ...extra });

check('prazo de hoje com hora', prazo(p({ due_date: hoje, pickup_time: '14:30' })).texto === 'Hoje, 14h30');
check('prazo atrasado conta os dias', prazo(p({ due_date: dia(-2) })).texto === 'Atrasado 2 dias');
check('entregue nunca aparece atrasado', prazo(p({ status: 'entregue', due_date: dia(-2) })).tom === 'neutro');
check('sem data não tem prazo', prazo(p({})) === null);
check('busca ignora acento', combina(p({}), 'jose avila'));
check('busca por #número', combina(p({}), '#0001'));
check('busca por telefone formatado', combina(p({ phone: '5551999990000' }), '(51) 99999-0000'));
check('busca sem resultado', !combina(p({}), 'maria'));
check('sexta + 1 dia útil = segunda', somaDiasUteis('2026-12-18', 1) === '2026-12-21');
check('5 dias úteis = uma semana', somaDiasUteis('2026-12-21', 5) === '2026-12-28');
check('resumo do produto', resumoProduto({ product: 'Placa de Homenagem', size: '14x20', product_type: 'Jota' }) === 'Homenagem · 14x20 · Jota');
const ordem = [p({ id: 1 }), p({ id: 2, due_date: dia(3) }), p({ id: 3, due_date: hoje })].sort(porEntrega).map((o) => o.id);
check('entrega mais próxima em cima, sem data no fim', ordem.join() === '3,2,1', ordem.join());
const conta = (id, o) => FILTROS.find((f) => f.id === id).teste(o);
check('filtro atrasados', conta('atrasados', p({ due_date: dia(-1) })) && !conta('atrasados', p({ due_date: hoje })));
check('filtro sem NF só em entregues', conta('sem-nf', p({ status: 'entregue' })) && !conta('sem-nf', p({})));
check('resolvido exige pago e com nota', resolvido(p({ status: 'entregue', payment_status: 'pago', has_invoice: true })) && !resolvido(p({ status: 'entregue', payment_status: 'pago' })));

// ---------- API ----------
_setPoolForTests(new (newDb().adapters.createPg().Pool)());
const server = app.listen(0);
await new Promise((ok) => server.once('listening', ok));
const pedir = async (caminho, method = 'GET', body) => {
  const r = await fetch(`http://localhost:${server.address().port}/api${caminho}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer teste-token', 'X-Classul-User': 'Teste' },
    body: body && JSON.stringify(body)
  });
  return { status: r.status, dados: await r.json() };
};

const { dados: o } = await pedir('/orders', 'POST', { customer_name: 'Cliente Teste', value: '100,00', size: '14x20' });
await pedir(`/orders/${o.id}`, 'PUT', { value: '200,00' });
const { dados: parcial } = await pedir(`/orders/${o.id}`, 'PUT', { due_date: hoje });
check('salvar só o que mudou preserva o resto', parcial.value === '200,00' && parcial.size === '14x20' && parcial.due_date === hoje);
const { status: vazio } = await pedir(`/orders/${o.id}`, 'PUT', {});
check('salvar sem mudanças não dá erro', vazio === 200);

const { dados: cfg } = await pedir('/settings');
check('configurações padrão gravadas de uma vez', cfg.msg_pronto_enabled === '1' && cfg.bot_enabled === '0');

await pedir(`/orders/${o.id}/comments`, 'POST', { body: 'oi' });
const antes = (await q('SELECT * FROM order_comments')).rows.length;
await pedir(`/orders/${o.id}`, 'DELETE');
check('excluir pedido leva os comentários junto', antes === 1 && (await q('SELECT * FROM order_comments')).rows.length === 0);

server.close();
process.exit(process.exitCode || 0);

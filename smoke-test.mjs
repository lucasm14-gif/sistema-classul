// Smoke test da API serverless (Vercel) usando Postgres em memória (pg-mem).
process.env.API_TOKEN = 'teste-token';
process.env.EVOLUTION_URL = 'https://evolution.scalemidia.com.br';
process.env.EVOLUTION_APIKEY = 'fake';
process.env.EVOLUTION_INSTANCE = '';

import { newDb } from 'pg-mem';

const ROOT = decodeURIComponent(new URL('.', import.meta.url).pathname).replace(/\/$/, '');
const { _setPoolForTests } = await import(`file://${ROOT}/lib/db.js`);
const { default: app } = await import(`file://${ROOT}/api/index.js`);

const mem = newDb();
const pgAdapter = mem.adapters.createPg();
_setPoolForTests(new pgAdapter.Pool());

const server = app.listen(3111);
const B = 'http://localhost:3111/api';
const H = { 'Content-Type': 'application/json', Authorization: 'Bearer teste-token' };

const check = (name, cond, extra = '') => {
  console.log(`${cond ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!cond) process.exitCode = 1;
};

// health sem auth
let r = await fetch(`${B}/health`);
check('health', r.status === 200);

// 401 sem token
r = await fetch(`${B}/orders`);
check('401 sem token', r.status === 401);

// criar pedido
r = await fetch(`${B}/orders`, {
  method: 'POST',
  headers: H,
  body: JSON.stringify({
    customer_name: 'João da Silva',
    phone: '(51) 99999-8888',
    product_type: 'Maquina',
    value: '150,00',
    due_date: '2026-07-20'
  })
});
let order = await r.json();
check('criar pedido', r.status === 201 && order.order_number === '#0001', JSON.stringify(order).slice(0, 120));
check('telefone normalizado', order.phone === '5551999998888', order.phone);

// listar
r = await fetch(`${B}/orders`, { headers: H });
let list = await r.json();
check('listar pedidos', Array.isArray(list) && list.length === 1);

// editar
r = await fetch(`${B}/orders/1`, { method: 'PUT', headers: H, body: JSON.stringify({ value: '199,90', case_color: 'Azul' }) });
let edited = await r.json();
check('editar pedido', edited.value === '199,90' && edited.case_color === 'Azul');

// mover para producao (sem mensagem)
r = await fetch(`${B}/orders/1/status`, { method: 'PATCH', headers: H, body: JSON.stringify({ status: 'producao' }) });
let moved = await r.json();
check('mover p/ producao', moved.order.status === 'producao' && moved.notification.skipped === true);

// mover para pronto (tenta WhatsApp — Evolution não configurada => error registrado)
r = await fetch(`${B}/orders/1/status`, { method: 'PATCH', headers: H, body: JSON.stringify({ status: 'pronto' }) });
moved = await r.json();
check(
  'mover p/ pronto tenta WhatsApp',
  moved.order.status === 'pronto' && moved.notification.sent === false && /Evolution/.test(moved.notification.error || ''),
  moved.notification.error
);

// histórico de mensagens no pedido
r = await fetch(`${B}/orders/1`, { headers: H });
let full = await r.json();
check('log de mensagem registrado', full.messages.length === 1 && full.messages[0].success === 0);

// settings
r = await fetch(`${B}/settings`, { headers: H });
let settings = await r.json();
check('settings seed do env', settings.evolution_url === 'https://evolution.scalemidia.com.br');

r = await fetch(`${B}/settings`, { method: 'PUT', headers: H, body: JSON.stringify({ evolution_instance: 'classul Notion', chave_invalida: 'x' }) });
settings = await r.json();
check('salvar settings (e ignorar chave inválida)', settings.evolution_instance === 'classul Notion' && !('chave_invalida' in settings));

// arquivar
r = await fetch(`${B}/orders/1/archive`, { method: 'PATCH', headers: H, body: JSON.stringify({ archived: true }) });
let archived = await r.json();
check('arquivar', archived.archived === 1);
r = await fetch(`${B}/orders?archived=1`, { headers: H });
list = await r.json();
check('listar arquivados', list.length === 1);

// excluir
r = await fetch(`${B}/orders/1`, { method: 'DELETE', headers: H });
check('excluir', (await r.json()).ok === true);

// ---------- Clientes ----------

r = await fetch(`${B}/clients`, { headers: H });
let clientsList = await r.json();
check(
  'cliente auto-criado pelo pedido',
  clientsList.length === 1 && clientsList[0].name === 'João da Silva' && clientsList[0].phone === '5551999998888',
  clientsList.map((c) => c.name).join(', ')
);

// novo pedido com o mesmo telefone → vincula ao cliente existente
r = await fetch(`${B}/orders`, {
  method: 'POST',
  headers: H,
  body: JSON.stringify({ customer_name: 'Joao (obra nova)', phone: '51 99999-8888' })
});
const o2 = await r.json();
check('pedido vinculado ao cliente existente pelo telefone', o2.client_id === clientsList[0].id);

r = await fetch(`${B}/clients/${clientsList[0].id}`, { headers: H });
const detail = await r.json();
check('histórico de pedidos do cliente', detail.orders.length === 1 && detail.orders[0].id === o2.id);

// CRUD manual de cliente
r = await fetch(`${B}/clients`, {
  method: 'POST',
  headers: H,
  body: JSON.stringify({ name: 'Fulano Teste', phone: '(51) 98888-7777', company: 'ACME' })
});
const manual = await r.json();
check('criar cliente manual (telefone normalizado)', r.status === 201 && manual.phone === '5551988887777');

r = await fetch(`${B}/clients?search=acme`, { headers: H });
check('busca de cliente por empresa', (await r.json()).length === 1);

r = await fetch(`${B}/clients/${manual.id}`, { method: 'PUT', headers: H, body: JSON.stringify({ email: 'fulano@acme.com' }) });
check('editar cliente', (await r.json()).email === 'fulano@acme.com');

r = await fetch(`${B}/clients/${manual.id}`, { method: 'DELETE', headers: H });
check('excluir cliente', (await r.json()).ok === true);

// ---------- Google Drive / anexos ----------

r = await fetch(`${B}/google/status`, { headers: H });
const gs = await r.json();
check('drive status (não configurado)', gs.configured === false && gs.connected === false);

r = await fetch(`${B}/google/auth-url`, { headers: H });
check('auth-url exige credenciais', r.status === 400);

r = await fetch(`${B}/orders/${o2.id}/attachments/session`, {
  method: 'POST',
  headers: H,
  body: JSON.stringify({ name: 'arte-final.png', mimeType: 'image/png', size: 1234 })
});
check('upload exige Drive conectado', r.status === 400 && /Google Drive/.test((await r.json()).error || ''));

r = await fetch(`${B}/orders/${o2.id}`, { headers: H });
const withAtt = await r.json();
check('pedido devolve lista de anexos', Array.isArray(withAtt.attachments) && withAtt.attachments.length === 0);

r = await fetch(`${B}/orders`, { headers: H });
check('lista de pedidos tem attachments_count', (await r.json()).every((o) => 'attachments_count' in o));

// ---------- Faturamento / nota fiscal ----------

// entrega o pedido o2 → delivered_at registrado e has_invoice false
r = await fetch(`${B}/orders/${o2.id}/status`, { method: 'PATCH', headers: H, body: JSON.stringify({ status: 'entregue' }) });
const deliveredResp = await r.json();
check(
  'entregar registra delivered_at e has_invoice',
  Boolean(deliveredResp.order.delivered_at) && deliveredResp.order.has_invoice === false
);

// sessão de upload de NF exige categoria válida e Drive conectado
r = await fetch(`${B}/orders/${o2.id}/attachments/session`, {
  method: 'POST',
  headers: H,
  body: JSON.stringify({ name: 'nota.pdf', mimeType: 'application/pdf', size: 100, category: 'nota_fiscal' })
});
check('sessão NF sem Drive conectado → erro claro', r.status === 400 && /Google Drive/.test((await r.json()).error || ''));

// voltar o pedido para o quadro limpa delivered_at
r = await fetch(`${B}/orders/${o2.id}/status`, { method: 'PATCH', headers: H, body: JSON.stringify({ status: 'pronto' }) });
check('sair de entregue limpa delivered_at', (await r.json()).order.delivered_at === null);

// ---------- Status de pagamento ----------

r = await fetch(`${B}/orders/${o2.id}`, { headers: H });
check('pedido nasce com pagamento pendente', (await r.json()).payment_status === 'pendente');

r = await fetch(`${B}/orders/${o2.id}`, { method: 'PUT', headers: H, body: JSON.stringify({ payment_status: 'invalido' }) });
check('status de pagamento inválido → 400', r.status === 400);

r = await fetch(`${B}/orders/${o2.id}`, { method: 'PUT', headers: H, body: JSON.stringify({ payment_status: 'pago' }) });
check('marcar como pago', (await r.json()).payment_status === 'pago');

await fetch(`${B}/orders/${o2.id}/status`, { method: 'PATCH', headers: H, body: JSON.stringify({ status: 'entregue' }) });

// novo pedido com sinal entra no a receber
r = await fetch(`${B}/orders`, {
  method: 'POST',
  headers: H,
  body: JSON.stringify({ customer_name: 'Pedido Sinal', value: '100,00', payment_status: 'sinal' })
});
const sinalOrder = await r.json();
check('criar pedido com sinal', sinalOrder.payment_status === 'sinal');

// ---------- Código de retirada ----------

r = await fetch(`${B}/orders`, {
  method: 'POST',
  headers: H,
  body: JSON.stringify({ customer_name: 'Pedido Código', phone: '(51) 97777-6666' })
});
const codeOrder = await r.json();
check('pedido ganha código de retirada de 4 dígitos', /^\d{4}$/.test(codeOrder.pickup_code || ''), codeOrder.pickup_code);

// ---------- Venda de estojo avulso (sem placa) ----------

r = await fetch(`${B}/orders`, {
  method: 'POST',
  headers: H,
  body: JSON.stringify({
    customer_name: 'Cliente Estojo',
    case_only: 1,
    case_color: 'Azul',
    size: '14x20',
    value: '80,00'
  })
});
const caseOrder = await r.json();
check(
  'criar pedido só de estojo',
  r.status === 201 && caseOrder.case_only === 1 && caseOrder.case_color === 'Azul' && caseOrder.size === '14x20',
  JSON.stringify({ case_only: caseOrder.case_only, size: caseOrder.size })
);

// pedido comum nasce sem a marca de estojo avulso
check('pedido comum não é estojo avulso', codeOrder.case_only === 0, String(codeOrder.case_only));

// desmarcar volta a ser pedido normal
r = await fetch(`${B}/orders/${caseOrder.id}`, {
  method: 'PUT',
  headers: H,
  body: JSON.stringify({ case_only: false, product_type: 'Jota' })
});
const unCased = await r.json();
check('desmarcar "só estojo" volta a pedido normal', unCased.case_only === 0 && unCased.product_type === 'Jota');

// tamanho vale para placa comum também (não só para estojo avulso)
r = await fetch(`${B}/orders`, {
  method: 'POST',
  headers: H,
  body: JSON.stringify({ customer_name: 'Placa Com Tamanho', product_type: 'Maquina', size: '20x30', case_color: 'Preto' })
});
const sized = await r.json();
check(
  'placa comum guarda o tamanho',
  r.status === 201 && sized.case_only === 0 && sized.size === '20x30' && sized.product_type === 'Maquina',
  JSON.stringify({ size: sized.size, product_type: sized.product_type })
);

r = await fetch(`${B}/orders/${sized.id}`, { method: 'PUT', headers: H, body: JSON.stringify({ size: '16x25' }) });
check('editar o tamanho da placa', (await r.json()).size === '16x25');

// catálogo de produtos: a plaqueta militar tem tamanho único, então vai sem medida
r = await fetch(`${B}/orders`, {
  method: 'POST',
  headers: H,
  body: JSON.stringify({
    customer_name: 'Batalhão Teste',
    product: 'Plaqueta Militar (EB)',
    product_type: 'Maquina',
    value: '80,00'
  })
});
const militar = await r.json();
check(
  'criar pedido de plaqueta militar (tamanho único)',
  r.status === 201 && militar.product === 'Plaqueta Militar (EB)' && !militar.size && militar.case_only === 0,
  JSON.stringify({ product: militar.product, size: militar.size })
);

// produto sem medida (troféu) é aceito normalmente
r = await fetch(`${B}/orders`, {
  method: 'POST',
  headers: H,
  body: JSON.stringify({ customer_name: 'Cliente Troféu', product: 'Troféu', product_type: 'Jota' })
});
const trofeu = await r.json();
check('criar pedido de troféu (sem tamanho)', r.status === 201 && trofeu.product === 'Troféu' && !trofeu.size);

// trocar o produto de um pedido existente
r = await fetch(`${B}/orders/${trofeu.id}`, { method: 'PUT', headers: H, body: JSON.stringify({ product: 'Medalhas' }) });
check('trocar o produto do pedido', (await r.json()).product === 'Medalhas');

// estojo avulso continua marcado como tal
check('estojo avulso segue com case_only', caseOrder.case_only === 1);

r = await fetch(`${B}/orders/${codeOrder.id}/status`, { method: 'PATCH', headers: H, body: JSON.stringify({ status: 'pronto' }) });
await r.json();
r = await fetch(`${B}/orders/${codeOrder.id}`, { headers: H });
const codeFull = await r.json();
check(
  'mensagem de pronto renderiza {codigo}',
  (codeFull.messages[0]?.body || '').includes(codeOrder.pickup_code),
  (codeFull.messages[0]?.body || '').match(/Código de retirada: \d{4}/)?.[0] || 'não encontrado'
);

// ---------- Funcionários, comentários e atribuição ----------

const HU = { ...H, 'X-Classul-User': 'Lucas' };

// pedido criado registra o autor
r = await fetch(`${B}/orders`, { method: 'POST', headers: HU, body: JSON.stringify({ customer_name: 'Cliente Autor' }) });
const authored = await r.json();
check('pedido registra created_by/updated_by', authored.created_by === 'Lucas' && authored.updated_by === 'Lucas');

// mover por outro funcionário atualiza updated_by
r = await fetch(`${B}/orders/${authored.id}/status`, {
  method: 'PATCH',
  headers: { ...H, 'X-Classul-User': 'Maria' },
  body: JSON.stringify({ status: 'producao' })
});
check('mover atualiza updated_by', (await r.json()).order.updated_by === 'Maria');

// funcionários
r = await fetch(`${B}/employees`, { method: 'POST', headers: H, body: JSON.stringify({ name: 'Lucas', color: '#4a9c33' }) });
check('criar funcionário', (await r.json()).name === 'Lucas');
r = await fetch(`${B}/employees`, { method: 'POST', headers: H, body: JSON.stringify({ name: 'lucas' }) });
check('funcionário duplicado não cria outro', r.status === 200);
r = await fetch(`${B}/employees`, { headers: H });
check('listar funcionários', (await r.json()).length === 1);

// comentários
r = await fetch(`${B}/orders/${authored.id}/comments`, { method: 'POST', headers: HU, body: JSON.stringify({ body: 'Cliente quer entrega rápida' }) });
const comment = await r.json();
check('criar comentário com autor', comment.author === 'Lucas' && comment.body.includes('entrega'));
r = await fetch(`${B}/orders/${authored.id}`, { headers: H });
check('comentário aparece no pedido', (await r.json()).comments.length === 1);

// etiquetas de conversa
r = await fetch(`${B}/chats/5551999998888`, { method: 'PUT', headers: H, body: JSON.stringify({ employee: 'Lucas', status: 'atendendo' }) });
check('marcar conversa', (await r.json()).employee === 'Lucas');
r = await fetch(`${B}/chats/(51)99999-8888`, { headers: H });
check('ler etiqueta (telefone normalizado)', (await r.json()).employee === 'Lucas');
r = await fetch(`${B}/chats`, { headers: H });
check('listar etiquetas', (await r.json()).length === 1);
r = await fetch(`${B}/chats/5551999998888`, { method: 'DELETE', headers: H });
check('limpar etiqueta', (await r.json()).ok === true);

// etiqueta por nome (contato salvo, sem telefone) guarda o nome da conversa
r = await fetch(`${B}/chats/${encodeURIComponent('n_moises casa')}`, {
  method: 'PUT',
  headers: H,
  body: JSON.stringify({ employee: 'Maria', status: 'atendendo', name: 'moises casa' })
});
const named = await r.json();
check('etiqueta por nome guarda chat_name', named.employee === 'Maria' && named.chat_name === 'moises casa');
r = await fetch(`${B}/chats`, { headers: H });
const allChats = await r.json();
check('listagem inclui chat_name', allChats.some((c) => c.chat_name === 'moises casa'));
await fetch(`${B}/chats/${encodeURIComponent('n_moises casa')}`, { method: 'DELETE', headers: H });

// ---------- Leads do WhatsApp (cliques do site) ----------

// tracking é público (sem Bearer) e aceita form-urlencoded (sendBeacon), com UTMs
r = await fetch(`${B}/leads/track`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({
    page: '/produto/placa-de-homenagem',
    label: 'Chamar no WhatsApp',
    utm_source: 'instagram',
    utm_campaign: 'dia-das-maes'
  })
});
check('registrar lead sem Bearer (204)', r.status === 204);

// também aceita JSON; sem UTM mas com referrer externo → origem pelo domínio
await fetch(`${B}/leads/track`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ page: '/', label: 'Enviar mensagem', referrer: 'https://www.google.com/search?q=placa' })
});

r = await fetch(`${B}/leads`, { headers: H });
const leads = await r.json();
check('estatísticas de leads', leads.total === 2 && leads.today === 2 && leads.last30 === 2, JSON.stringify({ total: leads.total, today: leads.today }));
check('série tem 30 dias', Array.isArray(leads.series) && leads.series.length === 30);
check(
  'top_pages agrupa por página',
  leads.top_pages.some((p) => p.page === '/produto/placa-de-homenagem' && p.count === 1) &&
    leads.top_pages.some((p) => p.page === '/' && p.page_label === 'Página inicial'),
  JSON.stringify(leads.top_pages)
);
check(
  'top_sources: UTM com campanha e domínio do referrer',
  leads.top_sources.some((s) => s.source === 'instagram · dia-das-maes' && s.count === 1) &&
    leads.top_sources.some((s) => s.source === 'google.com' && s.count === 1),
  JSON.stringify(leads.top_sources)
);
check('recentes trazem os cliques com origem', leads.recent.length === 2 && leads.recent.some((r2) => r2.source));
r = await fetch(`${B}/leads`);
check('leads exige Bearer', r.status === 401);


// ---- Ideal (app do iPhone, área secreta com senha) ----

r = await fetch(`${B}/ideal/status`, { headers: H });
check('ideal: começa sem senha', (await r.json()).has_pin === false);

r = await fetch(`${B}/ideal/snapshot`, { headers: H });
check('ideal: sem senha a área fica trancada', r.status === 403 && (await r.json()).ideal_locked === true);

r = await fetch(`${B}/ideal/pin`, { method: 'POST', headers: H, body: JSON.stringify({ pin: '123' }) });
check('ideal: senha curta é recusada', r.status === 400);

r = await fetch(`${B}/ideal/pin`, { method: 'POST', headers: H, body: JSON.stringify({ pin: '4242' }) });
const idealToken = (await r.json()).token;
check('ideal: cria a senha e devolve token', r.status === 200 && Boolean(idealToken));

r = await fetch(`${B}/ideal/unlock`, { method: 'POST', headers: H, body: JSON.stringify({ pin: '0000' }) });
check('ideal: senha errada não destrava', r.status === 403);
r = await fetch(`${B}/ideal/unlock`, { method: 'POST', headers: H, body: JSON.stringify({ pin: '4242' }) });
check('ideal: senha certa destrava com o mesmo token', (await r.json()).token === idealToken);

const IH = { ...H, 'X-Ideal-Token': idealToken };
r = await fetch(`${B}/ideal/snapshot`, { headers: IH });
let idealBody = await r.json();
check('ideal: ainda sem dados nem iPhone ligado', r.status === 200 && idealBody.snapshot === null && idealBody.connected === false);

const SNAP = {
  generatedAt: 1795000000, deviceName: 'iPhone de Teste', userName: 'Teste', startDate: 1790000000,
  goals: { waterML: 3000, kcal: 2500, protein: 160, sleepMin: 480, weightKg: 80, steps: 10000 },
  days: [{ date: 1794960000, score: 0.85, waterML: 2500, kcal: 2100, protein: 150, sleepMin: 450, focusMin: 60, cardioMin: 20, cardioKcal: 180, mood: 4, workout: true, habitsDone: 4, habitsTotal: 5, steps: 9000 }],
  sessions: [], weights: [{ date: 1794960000, kg: 82.4, bodyFat: 18, waistCm: 88 }],
  objectives: [{ title: 'Correr 10 km', area: 'Corpo', progress: 0.4, done: false, why: 'saúde' }],
  streak: 3, ideas: [{ id: 'a1', date: 1794960000, text: 'ideia boa' }]
};
const PUT = (key, body = SNAP) => fetch(`${B}/ideal/snapshot`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Ideal-Key': key }, body: JSON.stringify(body) });

r = await PUT('qualquer');
check('ideal: iPhone sem chave válida é recusado', r.status === 401);

r = await fetch(`${B}/ideal/sync-key`, { method: 'POST', headers: H });
check('ideal: gerar chave do iPhone exige a senha', r.status === 403);
r = await fetch(`${B}/ideal/sync-key`, { method: 'POST', headers: IH });
const syncKey = (await r.json()).key;
check('ideal: gera chave do iPhone', /^ideal_[\w-]{20,}$/.test(syncKey || ''), syncKey);

r = await PUT(syncKey, { ...SNAP, days: 'x' });
check('ideal: snapshot quebrado é recusado', r.status === 400);
r = await PUT(syncKey);
check('ideal: iPhone envia com a chave (sem o login do sistema)', r.status === 200);
r = await PUT(syncKey, { ...SNAP, streak: 4, ideas: Array.from({ length: 900 }, (_, i) => ({ id: 'i' + i, date: 1794960000, text: 'x'.repeat(200) })) });
check('ideal: snapshot grande (>100 KB) também entra', r.status === 200);

r = await fetch(`${B}/ideal/snapshot`, { headers: IH });
idealBody = await r.json();
check('ideal: painel lê o último snapshot', idealBody.snapshot?.streak === 4 && idealBody.device === 'iPhone de Teste' && idealBody.connected === true && Boolean(idealBody.received_at));

// alterações feitas na web → fila → iPhone aplica e confirma
const ACT = (type, payload) => fetch(`${B}/ideal/actions`, { method: 'POST', headers: IH, body: JSON.stringify({ type, payload }) });
const PHONE = { 'Content-Type': 'application/json', 'X-Ideal-Key': syncKey };
r = await ACT('apagar.tudo', {});
check('ideal: tipo de alteração desconhecido é recusado', r.status === 400);
r = await fetch(`${B}/ideal/actions`, { method: 'POST', headers: H, body: JSON.stringify({ type: 'water.add', payload: { ml: 250 } }) });
check('ideal: alteração exige a senha', r.status === 403);
const a1 = await (await ACT('goal.save', { title: 'Meta nova', progress: 0.2 })).json();
const a2 = await (await ACT('goal.save', { id: `pending:${a1.id}`, title: 'Meta nova editada', progress: 0.5 })).json();
const a3 = await (await ACT('water.add', { ml: 500 })).json();
check('ideal: web enfileira alterações', a1.id && a2.id && a3.id);
idealBody = await (await fetch(`${B}/ideal/snapshot`, { headers: IH })).json();
check('ideal: painel recebe as pendentes junto', idealBody.actions.filter((x) => !x.applied_at).length === 3);
r = await fetch(`${B}/ideal/actions/${a3.id}`, { method: 'DELETE', headers: IH });
check('ideal: dá para desfazer a pendente', r.status === 200);
r = await fetch(`${B}/ideal/actions/pending`, { headers: { 'X-Ideal-Key': 'errada' } });
check('ideal: fila do iPhone exige a chave', r.status === 401);
let pend = await (await fetch(`${B}/ideal/actions/pending`, { headers: PHONE })).json();
check('ideal: iPhone recebe as pendentes em ordem', pend.map((x) => x.id).join() === `${a1.id},${a2.id}` && pend[1].payload.id === `pending:${a1.id}`);
r = await fetch(`${B}/ideal/actions/ack`, { method: 'POST', headers: PHONE, body: JSON.stringify({ results: [{ id: a1.id, ok: true, result: 'REAL123' }] }) });
check('ideal: iPhone confirma', r.status === 200);
pend = await (await fetch(`${B}/ideal/actions/pending`, { headers: PHONE })).json();
check('ideal: item criado ganha o id real nas pendentes seguintes', pend.length === 1 && pend[0].payload.id === 'REAL123');
await fetch(`${B}/ideal/actions/ack`, { method: 'POST', headers: PHONE, body: JSON.stringify({ results: [{ id: a2.id, ok: false, error: 'Objetivo não encontrado' }] }) });
idealBody = await (await fetch(`${B}/ideal/snapshot`, { headers: IH })).json();
check('ideal: falha volta para a web com o motivo', idealBody.actions.some((x) => x.id === a2.id && x.ok === false && /não encontrado/.test(x.error)) && !idealBody.actions.some((x) => !x.applied_at));
r = await fetch(`${B}/ideal/actions/${a1.id}`, { method: 'DELETE', headers: IH });
check('ideal: aplicada não dá mais para desfazer', r.status === 409);

r = await fetch(`${B}/ideal/sync-key`, { method: 'POST', headers: IH });
r = await PUT(syncKey);
check('ideal: chave nova invalida a antiga', r.status === 401);

r = await fetch(`${B}/settings`, { headers: H });
const settingsAfter = await r.json();
check('ideal: senha e chave não vazam nas configurações', settingsAfter.lucas_pin_hash === undefined && settingsAfter.ideal_sync_key_hash === undefined);

r = await fetch(`${B}/ideal/snapshot`, { headers: { 'Content-Type': 'application/json', 'X-Ideal-Token': idealToken } });
check('ideal: token da senha não substitui o login', r.status === 401);

// ---------- Conteúdo da extensão ----------

r = await fetch(`${B}/extension/config`, { headers: H });
const cfg = await r.json();
check(
  'config da extensão traz mensagens semeadas',
  cfg.quick_messages.length === 7 && cfg.quick_messages.some((m) => m.title === 'Dados Cadastrais'),
  `${cfg.quick_messages.length} mensagens`
);
check(
  'config traz o catálogo com a plaqueta militar',
  cfg.catalog.products.length === 11 &&
    cfg.catalog.products.find((p) => p.name === 'Plaqueta Militar (EB)')?.has_size === false &&
    cfg.catalog.products.find((p) => p.name === 'Estojo avulso')?.is_case === true,
  `${cfg.catalog.products.length} produtos`
);
check('config traz cores e tamanhos', cfg.catalog.case_colors.length === 3 && cfg.catalog.plate_sizes.length === 5);
r = await fetch(`${B}/extension/config`);
check('config da extensão exige Bearer', r.status === 401);

// mensagens: criar, editar, reordenar e apagar
r = await fetch(`${B}/quick-messages`, {
  method: 'POST',
  headers: H,
  body: JSON.stringify({ title: 'Prazo', body: 'O prazo de produção é de 5 dias úteis.' })
});
const qm = await r.json();
check('criar mensagem rápida', r.status === 201 && qm.title === 'Prazo' && qm.sort_order === 7);

r = await fetch(`${B}/quick-messages/${qm.id}`, {
  method: 'PUT',
  headers: H,
  body: JSON.stringify({ body: 'O prazo de produção é de 7 dias úteis.' })
});
check('editar mensagem rápida', (await r.json()).body.includes('7 dias'));

r = await fetch(`${B}/quick-messages`, { headers: H });
const allQm = await r.json();
r = await fetch(`${B}/quick-messages-order`, {
  method: 'PUT',
  headers: H,
  body: JSON.stringify({ ids: [qm.id, ...allQm.filter((m) => m.id !== qm.id).map((m) => m.id)] })
});
check('reordenar mensagens', (await r.json())[0].id === qm.id);

r = await fetch(`${B}/quick-messages/${qm.id}`, { method: 'DELETE', headers: H });
check('apagar mensagem rápida', (await r.json()).ok === true);

// catálogo: novo produto aparece na config da extensão
r = await fetch(`${B}/catalog`, {
  method: 'POST',
  headers: H,
  body: JSON.stringify({ name: 'Chaveiro Personalizado', short_label: 'Chaveiro', has_size: false })
});
const novoProduto = await r.json();
check('criar produto no catálogo', r.status === 201 && novoProduto.name === 'Chaveiro Personalizado');

r = await fetch(`${B}/extension/config`, { headers: H });
check(
  'produto novo já aparece para a extensão',
  (await r.json()).catalog.products.some((p) => p.name === 'Chaveiro Personalizado')
);

r = await fetch(`${B}/catalog/${novoProduto.id}`, { method: 'DELETE', headers: H });
await r.json();
r = await fetch(`${B}/extension/config`, { headers: H });
check(
  'produto desativado some da config (mas não é apagado)',
  !(await r.json()).catalog.products.some((p) => p.name === 'Chaveiro Personalizado')
);

// conjuntos de fotos
r = await fetch(`${B}/photo-sets`, { method: 'POST', headers: H, body: JSON.stringify({ name: 'Placa de Homenagem' }) });
const set = await r.json();
check('criar conjunto de fotos', r.status === 201 && set.name === 'Placa de Homenagem' && set.photos.length === 0);

r = await fetch(`${B}/photo-sets/${set.id}/photos/session`, {
  method: 'POST',
  headers: H,
  body: JSON.stringify({ name: 'foto.jpg', mimeType: 'image/jpeg', size: 1000 })
});
check('upload de foto exige Drive conectado', r.status === 400 && /Google Drive/.test((await r.json()).error || ''));

r = await fetch(`${B}/photo-sets/${set.id}/photos/session`, {
  method: 'POST',
  headers: H,
  body: JSON.stringify({ name: 'arquivo.pdf', mimeType: 'application/pdf' })
});
check('upload recusa arquivo que não é imagem', r.status === 400 && /imagem/.test((await r.json()).error || ''));

r = await fetch(`${B}/photos/99999`);
check('foto inexistente devolve 404 (rota pública)', r.status === 404);

// ---------- Observador de conversas (watcher) ----------

r = await fetch(`${B}/settings`, { headers: H });
const secret = (await r.json()).bot_webhook_secret;

const upsert = (phone, message, extra = {}) =>
  fetch(`${B}/bot/webhook?secret=${secret}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      event: 'messages.upsert',
      data: {
        key: { remoteJid: `${phone}@s.whatsapp.net`, id: `m-${Math.random().toString(16).slice(2)}`, fromMe: false },
        pushName: 'Cliente Observado',
        message,
        ...extra
      }
    })
  });

// conversa NÃO acompanhada é ignorada (é isso que segura o custo)
r = await upsert('5551911112222', { conversation: 'oi, quero um orçamento' });
let hook = await r.json();
check('mensagem de conversa não acompanhada é ignorada', /não acompanhada/.test(hook.watcher?.ignored || ''), JSON.stringify(hook.watcher));

// marcar a conversa
r = await fetch(`${B}/watched-chats/5551911112222`, {
  method: 'PUT',
  headers: H,
  body: JSON.stringify({ name: 'Cliente Observado' })
});
check('marcar conversa para acompanhar', (await r.json()).watched === true);

// agora a mensagem é capturada — mesmo com o bot desligado
r = await upsert('5551911112222', { conversation: 'preciso de 3 placas 14x20' });
hook = await r.json();
check(
  'mensagem capturada mesmo com o bot desligado',
  hook.watcher?.watched === true && /desligado/.test(hook.bot?.ignored || ''),
  JSON.stringify(hook)
);

r = await fetch(`${B}/watched-chats/5551911112222`, { headers: H });
const watched = await r.json();
check(
  'histórico da conversa guardado',
  watched.watched === true && watched.messages.length === 1 && /3 placas/.test(watched.messages[0].body),
  `${watched.messages.length} mensagem(ns)`
);

// legenda de foto entra como texto e o tipo de mídia é registrado
r = await upsert('5551911112222', { imageMessage: { caption: 'a arte é essa', mimetype: 'image/jpeg' } });
hook = await r.json();
check('foto registrada como mídia', hook.watcher?.media === 'imagem', JSON.stringify(hook.watcher));
check(
  'falha ao baixar mídia não derruba o webhook',
  Boolean(hook.watcher?.file?.error),
  hook.watcher?.file?.error?.slice(0, 60)
);

r = await fetch(`${B}/watched-chats`, { headers: H });
const watchedList = await r.json();
check('listar conversas acompanhadas', watchedList.length === 1 && watchedList[0].messages_count === 2);

// caixa de entrada de arquivos
r = await fetch(`${B}/inbox-files`, { headers: H });
check('caixa de entrada começa vazia', (await r.json()).length === 0);

// deixar de acompanhar
r = await fetch(`${B}/watched-chats/5551911112222`, { method: 'DELETE', headers: H });
check('parar de acompanhar', (await r.json()).ok === true);
r = await upsert('5551911112222', { conversation: 'mais uma' });
check('depois de desmarcar volta a ignorar', /não acompanhada/.test((await r.json()).watcher?.ignored || ''));

// pedidos de um contato (painel da extensão no WhatsApp)
const mk = (data) =>
  fetch(`${B}/orders`, { method: 'POST', headers: H, body: JSON.stringify(data) }).then((x) => x.json());
const p1 = await mk({ customer_name: 'Contato Painel', phone: '5551988887777', product: 'Troféu' });
const p2 = await mk({ customer_name: 'Contato Painel', phone: '51 8888-7777' }); // sem o nono dígito
await mk({ customer_name: 'Contato Painel', phone: '5511977776666' }); // homônimo, outro telefone
const p4 = await mk({ customer_name: 'Só Pelo Nome' });
await fetch(`${B}/orders/${p2.id}/archive`, { method: 'PATCH', headers: H, body: JSON.stringify({ archived: true }) });
r = await fetch(`${B}/contact-orders?phone=5551988887777&name=Contato%20Painel`, { headers: H });
let co = await r.json();
check(
  'pedidos do contato casam pelo telefone (com e sem nono dígito) e ignoram homônimo',
  co.orders.length === 2 && co.orders.every((o) => o.matched_by === 'phone'),
  co.orders.map((o) => o.phone).join(',')
);
check('pedido ativo vem antes do arquivado', co.orders[0].id === p1.id && co.orders[1].archived === 1);
check('cliente do contato vem junto', co.client?.name === 'Contato Painel');
r = await fetch(`${B}/contact-orders?name=s%C3%B3%20pelo%20nome`, { headers: H });
co = await r.json();
check('sem telefone, acha pelo nome', co.orders.length === 1 && co.orders[0].id === p4.id && co.orders[0].matched_by === 'name');
r = await fetch(`${B}/contact-orders?name=contato%20painel`, { headers: H });
co = await r.json();
check('só pelo nome, devolve o cliente com o telefone salvo no sistema', co.client?.phone === '5551988887777');
r = await fetch(`${B}/chat-contacts`, { method: 'PUT', headers: H, body: JSON.stringify({ name: 'Apelido no Zap', phone: '+55 51 98888-7777' }) });
check('guarda o número descoberto de uma conversa', (await r.json()).ok === true);
r = await fetch(`${B}/contact-orders?name=apelido%20no%20zap`, { headers: H });
co = await r.json();
check('conversa com nome diferente acha os pedidos pelo número guardado', co.phone === '5551988887777' && co.orders.some((o) => o.id === p1.id));
r = await fetch(`${B}/order-flags`, { headers: H });
const flags = await r.json();
check(
  'etiquetas: só pedidos em aberto, com chave do telefone e mapa de conversas',
  flags.orders.some((o) => o.id === p1.id && o.phone_key === '5188887777') &&
    !flags.orders.some((o) => o.id === p2.id) &&
    flags.contacts['apelido no zap'] === '5188887777'
);
r = await fetch(`${B}/contact-orders`, { headers: H });
check('sem telefone nem nome responde 400', r.status === 400);

server.close();
console.log('\nFim dos testes.');

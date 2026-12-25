// Painel (telas Hoje e Atendimento): o que entra na fila, em que ordem, de quem é e quando sai.
// Banco em memória (pg-mem); não toca em produção.
process.env.API_TOKEN = 'teste-token';
for (const k of ['DATABASE_URL', 'EVOLUTION_URL', 'EVOLUTION_APIKEY', 'EVOLUTION_INSTANCE']) process.env[k] = '';

import { newDb } from 'pg-mem';

const raiz = new URL('./', import.meta.url);
const { _setPoolForTests, q } = await import(new URL('lib/db.js', raiz));
const { default: app } = await import(new URL('api/index.js', raiz));
const { ensureAgentesSchema, postar } = await import(new URL('lib/agentes.js', raiz));
const { addDaysISO, todayISO } = await import(new URL('web/src/constants.js', raiz));

const check = (nome, ok, extra = '') => {
  console.log(`${ok ? '✅' : '❌'} ${nome}${extra ? ` — ${extra}` : ''}`);
  if (!ok) process.exitCode = 1;
};

_setPoolForTests(new (newDb().adapters.createPg().Pool)());
const server = app.listen(0);
await new Promise((ok) => server.once('listening', ok));
const pedir = async (caminho, method = 'GET', body, token = 'teste-token') => {
  const r = await fetch(`http://localhost:${server.address().port}/api${caminho}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }), 'X-Classul-User': 'Teste' },
    body: body && JSON.stringify(body)
  });
  return { status: r.status, dados: await r.json() };
};
const painel = async () => (await pedir('/painel')).dados;

check('sem senha não abre', (await pedir('/painel', 'GET', undefined, '')).status === 401);
const vazio = await painel();
check('sistema vazio: fila vazia e contas zeradas', vazio.fila.length === 0 && vazio.pedidos.abertos === 0 && vazio.pedidos.atrasados === 0, JSON.stringify(vazio));

const hoje = todayISO();
const novo = async (extra) => (await pedir('/orders', 'POST', { product: 'Placa de Homenagem', size: '14x20', ...extra })).dados;
const marta = await novo({ customer_name: 'Marta Teste', phone: '5551990010001', due_date: addDaysISO(hoje, -1) });
await novo({ customer_name: 'João Teste', phone: '5551990010002', due_date: hoje });
const entregue = await novo({ customer_name: 'Já Entregue', phone: '5551990010003', due_date: addDaysISO(hoje, -5) });
await q("UPDATE orders SET status = 'entregue' WHERE id = $1", [entregue.id]);
const { pedidos } = await painel();
check('conta abertos, atrasados e de hoje', pedidos.abertos === 2 && pedidos.atrasados === 1 && pedidos.hoje === 1, JSON.stringify(pedidos));

// Chegam na ordem contrária à da importância.
await q("INSERT INTO chat_files (phone, chat_name, drive_file_id, name) VALUES ('5551990020002','Doutor','f1','logo.pdf'),('5551990020002','Doutor','f2','texto.docx')");
await q("INSERT INTO order_suggestions (phone, chat_name, kind, stage, summary, data) VALUES ('5551990020001','Paula','novo_pedido','orcamento','Quer uma placa.','{\"tamanho\":\"14x20\"}'),('5551990020009','Quebrada','novo_pedido','orcamento','Dados ilegíveis.','{oops')");
await q("INSERT INTO order_suggestions (phone, chat_name, order_id, kind, stage, summary, data) VALUES ('5551990010001','Marta WhatsApp',$1,'arte_aprovada','aprovado','Aprovou.','{}')", [marta.id]);
await ensureAgentesSchema();
await postar({ agente: 'artes', texto: 'Arte da Marta.', tipo: 'aprovacao', referencia: '555190010001' }); // sem o nono dígito
await postar({ agente: 'duvidas', texto: 'Grava foto no aço?', tipo: 'pergunta', referencia: `#${String(marta.id).padStart(4, '0')}` });
await postar({ agente: 'orcamentos', texto: 'Só um aviso.' });

const { fila } = await painel();
check('ordem da fila: quem trava alguém vem antes', fila.map((i) => i.tipo).join() === 'pergunta,arte_aprovada,aprovacao,novo_pedido,novo_pedido,arquivo', fila.map((i) => i.tipo).join());
check('aviso sem pendência não entra', !fila.some((i) => /Só um aviso/.test(i.mensagem?.texto || '')));
check('pergunta acha o pedido pelo número', fila[0].pessoa.pedido?.id === marta.id && fila[0].pessoa.nome === 'Marta Teste');
check('telefone sem o nono dígito acha a mesma pessoa', fila[2].pessoa.pedido?.id === marta.id);
check('sugestão traz os dados lidos e a etapa', fila[3].sugestao.data.tamanho === '14x20' && Boolean(fila[3].sugestao.stage_label));
check('sugestão com dados quebrados não derruba a tela', fila[4].pessoa.nome === 'Quebrada' && Object.keys(fila[4].sugestao.data).length === 0);
check('arquivos do mesmo contato são um item só', fila[5].arquivos.length === 2);

const linhas = async () => JSON.stringify([(await q('SELECT * FROM agente_mensagens ORDER BY id')).rows, (await q('SELECT * FROM order_suggestions ORDER BY id')).rows, (await q('SELECT * FROM chat_files ORDER BY id')).rows, (await q('SELECT * FROM orders ORDER BY id')).rows]);
const antes = await linhas();
await painel();
check('abrir o painel não muda nada no banco', antes === (await linhas()));

await q("UPDATE order_suggestions SET status = 'dispensada' WHERE kind = 'arte_aprovada'");
await q('UPDATE chat_files SET attached_order_id = $1', [marta.id]);
const depois = (await painel()).fila.map((i) => i.tipo);
check('o que foi resolvido sai da fila', depois.join() === 'pergunta,aprovacao,novo_pedido,novo_pedido', depois.join());

server.close();

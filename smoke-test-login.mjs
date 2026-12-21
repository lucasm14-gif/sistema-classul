// Login por nome + PIN: sessões, bloqueio de tentativas e quem administra o acesso.
// Banco em memória (pg-mem); não toca em produção.
process.env.API_TOKEN = 'senha-geral-teste';
for (const k of ['DATABASE_URL', 'EVOLUTION_URL', 'EVOLUTION_APIKEY', 'EVOLUTION_INSTANCE']) process.env[k] = '';

import { newDb } from 'pg-mem';

const raiz = new URL('./', import.meta.url);
const { _setPoolForTests, q } = await import(new URL('lib/db.js', raiz));
const { default: app } = await import(new URL('api/index.js', raiz));
_setPoolForTests(new (newDb().adapters.createPg().Pool)());
const server = app.listen(0);
await new Promise((ok) => server.once('listening', ok));

const check = (nome, ok, extra = '') => {
  console.log(`${ok ? '✅' : '❌'} ${nome}${extra ? ` — ${extra}` : ''}`);
  if (!ok) process.exitCode = 1;
};
const GERAL = 'senha-geral-teste';
const pedir = async (caminho, { method = 'GET', token = GERAL, body, user } = {}) => {
  const r = await fetch(`http://localhost:${server.address().port}/api${caminho}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(user ? { 'X-Classul-User': user } : {}) },
    body: body && JSON.stringify(body)
  });
  return { status: r.status, dados: await r.json() };
};
const entrar = (nome, pin) => pedir('/login', { method: 'POST', token: null, body: { nome, pin } });

const { dados: ana } = await pedir('/employees', { method: 'POST', body: { name: 'Ana' } });
const { dados: beto } = await pedir('/employees', { method: 'POST', body: { name: 'Beto' } });

check('sem PIN criado não entra', (await entrar('Ana', '482913')).status === 401);
check('PIN em sequência é recusado', (await pedir(`/employees/${ana.id}/pin`, { method: 'PUT', body: { pin: '123456' } })).status === 400);
check('PIN repetido é recusado', (await pedir(`/employees/${ana.id}/pin`, { method: 'PUT', body: { pin: '777777' } })).status === 400);
check('PIN curto é recusado', (await pedir(`/employees/${ana.id}/pin`, { method: 'PUT', body: { pin: '4829' } })).status === 400);
check('senha geral cria PIN', (await pedir(`/employees/${ana.id}/pin`, { method: 'PUT', body: { pin: '482913' } })).status === 200);

const lista = await pedir('/employees');
check('lista diz quem tem PIN sem mostrar o hash', lista.dados.find((e) => e.name === 'Ana').tem_pin === true && !JSON.stringify(lista.dados).includes('pin_hash'));
const guardado = (await q('SELECT pin_hash FROM employees WHERE id = $1', [ana.id])).rows[0].pin_hash;
check('PIN não fica em texto no banco', !guardado.includes('482913'));
check('lista de nomes exige login', (await pedir('/employees', { token: null })).status === 401);

const s1 = await entrar('ana', '482913');
check('entra com nome sem ligar para maiúscula', s1.status === 200 && s1.dados.nome === 'Ana' && s1.dados.token.startsWith('cls_'));
const T = s1.dados.token;
check('token não fica em texto no banco', !JSON.stringify((await q('SELECT * FROM employee_sessions')).rows).includes(T));
check('sessão abre o sistema', (await pedir('/orders', { token: T })).status === 200);
check('token inventado não abre', (await pedir('/orders', { token: 'cls_inventado' })).status === 401);

const ped = await pedir('/orders', { method: 'POST', token: T, user: 'Beto', body: { customer_name: 'Cliente' } });
check('ação sai no nome de quem entrou, não no do cabeçalho', ped.dados.created_by === 'Ana', ped.dados.created_by);
const ped2 = await pedir('/orders', { method: 'POST', user: 'Beto', body: { customer_name: 'Cliente' } });
check('com a senha geral o nome escolhido continua valendo', ped2.dados.created_by === 'Beto');

check('sessão não cria PIN de outro', (await pedir(`/employees/${beto.id}/pin`, { method: 'PUT', token: T, body: { pin: '590274' } })).status === 403);
check('sessão não tira acesso de outro', (await pedir(`/employees/${ana.id}/pin`, { method: 'DELETE', token: T, body: { senha: 'errada' } })).status === 403);
check('sessão + senha geral cria', (await pedir(`/employees/${beto.id}/pin`, { method: 'PUT', token: T, body: { pin: '590274', senha: GERAL } })).status === 200);

const erros = [];
for (let i = 0; i < 5; i++) erros.push((await entrar('Beto', '000001')).status);
check('5 erros bloqueiam', erros.join() === '401,401,401,401,429', erros.join());
check('bloqueado, nem o PIN certo entra', (await entrar('Beto', '590274')).status === 429);
check('bloqueio de um não afeta o outro', (await entrar('Ana', '482913')).status === 200);
await q('UPDATE employees SET pin_locked_until = $1 WHERE id = $2', [new Date(Date.now() - 1000), beto.id]);
check('depois da espera entra e zera a contagem', (await entrar('Beto', '590274')).status === 200 && Number((await q('SELECT pin_fails FROM employees WHERE id = $1', [beto.id])).rows[0].pin_fails) === 0);
const junto = await Promise.all(Array.from({ length: 20 }, () => entrar('Beto', '000002')));
check('20 chutes simultâneos não passam de 5 conferidos', junto.filter((r) => r.status === 401).length <= 4);

await pedir('/login/sair', { method: 'POST', token: T });
check('sair encerra a sessão', (await pedir('/orders', { token: T })).status === 401);
const t2 = (await entrar('Ana', '482913')).dados.token;
await pedir(`/employees/${ana.id}/pin`, { method: 'PUT', body: { pin: '730518' } });
check('trocar o PIN derruba os aparelhos', (await pedir('/orders', { token: t2 })).status === 401 && (await entrar('Ana', '482913')).status === 401);
const t3 = (await entrar('Ana', '730518')).dados.token;
await pedir(`/employees/${ana.id}/pin`, { method: 'DELETE' });
check('tirar o acesso corta na hora', (await pedir('/orders', { token: t3 })).status === 401 && (await entrar('Ana', '730518')).status === 401);
await pedir(`/employees/${ana.id}/pin`, { method: 'PUT', body: { pin: '730518' } });
const t4 = (await entrar('Ana', '730518')).dados.token;
await q('UPDATE employee_sessions SET expires_at = $1', [new Date(Date.now() - 1000)]);
check('sessão vencida não vale', (await pedir('/orders', { token: t4 })).status === 401);
await pedir(`/employees/${ana.id}`, { method: 'DELETE' });
await pedir('/employees', { method: 'POST', body: { name: 'Ana' } });
check('funcionário recriado não volta com o PIN antigo', (await entrar('Ana', '730518')).status === 401);

server.close();
process.exit(process.exitCode || 0);

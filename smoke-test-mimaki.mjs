// Aba Mimaki: pacote do conector guardado em partes conferidas. Banco em memória; não toca em produção.
process.env.API_TOKEN = 'senha-geral-teste';
for (const k of ['DATABASE_URL', 'EVOLUTION_URL', 'EVOLUTION_APIKEY', 'EVOLUTION_INSTANCE']) process.env[k] = '';

import crypto from 'crypto';
import { newDb } from 'pg-mem';

const raiz = new URL('./', import.meta.url);
const { PACOTE } = await import(new URL('lib/mimaki-pacote.js', raiz));
// Pacote de mentira: o de verdade não está no repositório.
const partes = [crypto.randomBytes(3 * 1024 * 1024), crypto.randomBytes(1000)];
PACOTE.partes = partes.map((p) => crypto.createHash('sha256').update(p).digest('hex'));
const { _setPoolForTests, q } = await import(new URL('lib/db.js', raiz));
const { default: app } = await import(new URL('api/index.js', raiz));
_setPoolForTests(new (newDb().adapters.createPg().Pool)());
const server = app.listen(0);
await new Promise((ok) => server.once('listening', ok));

const check = (nome, ok, extra = '') => {
  console.log(`${ok ? '✅' : '❌'} ${nome}${extra ? ` — ${extra}` : ''}`);
  if (!ok) process.exitCode = 1;
};
const pedir = (caminho, { token = 'senha-geral-teste', ...o } = {}) =>
  fetch(`http://localhost:${server.address().port}/api/mimaki/conector${caminho}`, { ...o, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...o.headers } });
const guardar = (n, body, o = {}) => pedir(`/${n}`, { method: 'PUT', body, headers: { 'Content-Type': 'application/octet-stream' }, ...o });
const tem = async () => (await (await pedir('')).json()).partes.join();

check('exige login para ver', (await pedir('', { token: null })).status === 401);
check('exige login para baixar', (await pedir('/0', { token: null })).status === 401);
check('exige login para guardar', (await guardar(0, partes[0], { token: null })).status === 401);
check('começa sem o pacote', (await tem()) === 'false,false');
check('parte que falta dá 404', (await pedir('/0')).status === 404);
const trocada = Buffer.from(partes[0]);
trocada[5] ^= 1;
check('arquivo adulterado é recusado', (await guardar(0, trocada)).status === 400);
check('parte fora do lugar é recusada', (await guardar(1, partes[0])).status === 400);
check('parte que não existe é recusada', (await guardar(9, partes[0])).status === 400);
check('nada disso ficou guardado', (await tem()) === 'false,false');
await q('INSERT INTO mimaki_conector (sha256, dados) VALUES ($1, $2)', ['versao-antiga', 'eA==']);
check('guarda parte de 3 MB', (await guardar(0, partes[0])).status === 200);
check('versão antiga fica até a nova estar inteira', (await q('SELECT 1 FROM mimaki_conector')).rows.length === 2);
check('guarda a última parte', (await guardar(1, partes[1])).status === 200 && (await tem()) === 'true,true');
check('versão antiga sai', (await q('SELECT 1 FROM mimaki_conector')).rows.length === 2);
check('guardar de novo não duplica', (await guardar(0, partes[0])).status === 200 && (await q('SELECT 1 FROM mimaki_conector')).rows.length === 2);
const volta = Buffer.concat(await Promise.all([0, 1].map(async (n) => Buffer.from(await (await pedir(`/${n}`)).arrayBuffer()))));
check('o que baixa é igual ao que foi guardado', volta.equals(Buffer.concat(partes)));
server.close();
process.exit();

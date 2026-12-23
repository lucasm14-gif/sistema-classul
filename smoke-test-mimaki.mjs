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

// ---- histórico ----
const hist = (caminho = '', o = {}) => fetch(`http://localhost:${server.address().port}/api/mimaki/impressoes${caminho}`, {
  ...o, headers: { ...(o.token === null ? {} : { Authorization: 'Bearer senha-geral-teste' }), 'Content-Type': 'application/json', 'X-Classul-User': 'João' }
});
const base = { nome: 'placa 100%.eps', situacao: 'imprimindo', inicio: new Date().toISOString(), largura: 63.9, altura: 69.2, copias: 4, ajustes: { x: 10, colunas: 2, invasor: 'x' }, miniatura: 'data:image/webp;base64,AAAA' };
const por = (id, d = {}) => hist(`/${id}`, { method: 'PUT', body: JSON.stringify({ ...base, ...d }) });
const lista = async (c = '') => (await hist(c)).json();
check('histórico exige login', (await hist('', { token: null })).status === 401 && (await hist('/impressao-0001', { method: 'PUT', body: '{}', token: null })).status === 401);
check('histórico começa vazio', (await lista()).itens.length === 0);
check('registra a impressão', (await por('impressao-0001')).status === 200);
let [um] = (await lista()).itens;
check('guarda quem, tamanho e ajustes', um.usuario === 'João' && um.largura === 63.9 && um.ajustes.x === 10 && !('invasor' in um.ajustes) && um.miniatura.length > 10);
await por('impressao-0001', { situacao: 'terminou', duracao: 180 });
await por('impressao-0001', { situacao: 'falhou', erro: 'atrasado' });
await por('impressao-0001');
const depois = await lista();
[um] = depois.itens;
check('termina uma vez e não volta atrás', depois.itens.length === 1 && um.situacao === 'terminou' && um.duracao === 180 && um.erro === '');
await por('impressao-0002', { situacao: 'falhou', erro: 'Envio parado.', miniatura: '"><script>' });
const r = await lista();
check('falha aparece mas não conta', r.itens.length === 2 && r.resumo.hoje.impressoes === 1 && r.resumo.hoje.pecas === 4);
check('miniatura estranha é descartada', r.itens.find((i) => i.id === 'impressao-0002').miniatura === '');
await por('impressao-0003', { inicio: new Date(Date.now() - 40 * 86400000).toISOString(), nome: 'antiga.pdf' });
const v = await lista();
check('esquecida há dias vira sem confirmação', v.itens.at(-1).situacao === 'incerta' && v.resumo.mes.impressoes === 1);
check('busca pelo nome', (await lista('?busca=ANTIGA')).itens.length === 1 && (await lista('?busca=placa')).itens.length === 2);
for (const [n, d] of [['sem nome', { nome: '' }], ['tamanho errado', { largura: '1' }], ['situação errada', { situacao: 'x' }], ['data errada', { inicio: 'x' }]]) check(`recusa ${n}`, (await por('impressao-0009', d)).status === 400);
await por('impressao-0004', { inicio: new Date(Date.now() + 9e8).toISOString() });
check('relógio adiantado não vai para o futuro', new Date((await lista()).itens[0].inicio) <= new Date());
for (let i = 10; i < 34; i++) await por(`impressao-00${i}`, { inicio: new Date(Date.now() - i * 3600000).toISOString() });
const p1 = await lista();
const p2 = await lista(`?antes=${encodeURIComponent(p1.itens.at(-1).inicio)}`);
check('página de 24 e continua sem repetir', p1.itens.length === 24 && p1.mais && !p2.mais && new Set([...p1.itens, ...p2.itens].map((i) => i.id)).size === 28);
server.close();
process.exit();

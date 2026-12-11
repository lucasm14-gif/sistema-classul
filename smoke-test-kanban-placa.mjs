// Testa tools/kanban-placa.mjs (placa aprovada -> pedido do Kanban) contra o sistema
// local com banco em memória e Google Drive falso. Nada sai para a internet.
process.env.API_TOKEN = 'teste-token';
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { newDb } from 'pg-mem';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const { _setPoolForTests, setSettings, ensureSchema, q } = await import(`file://${ROOT}/lib/db.js`);
_setPoolForTests(new (newDb().adapters.createPg().Pool)());
const { default: app } = await import(`file://${ROOT}/api/index.js`);

const drive = new Map();
let seq = 0;
let apagados = 0;
const up = http.createServer((req, res) => {
  const partes = [];
  req.on('data', (c) => partes.push(c));
  req.on('end', () => {
    const id = req.url.slice(1);
    drive.get(id).buffer = Buffer.concat(partes);
    res.end(JSON.stringify({ id }));
  });
});
await new Promise((r) => up.listen(0, r));
const realFetch = globalThis.fetch;
const resp = (obj, location) => ({ ok: true, status: 200, headers: { get: () => location || null }, json: async () => obj, text: async () => JSON.stringify(obj) });
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes('oauth2.googleapis.com')) return resp({ access_token: 't', expires_in: 3600 });
  if (u.startsWith('https://www.googleapis.com/')) {
    if (opts.method === 'DELETE') { apagados++; return resp({}); }
    if (opts.method === 'POST') {
      const id = `f${++seq}`;
      drive.set(id, { name: JSON.parse(opts.body).name });
      return resp({ id }, `http://localhost:${up.address().port}/${id}`);
    }
    const id = /files\/([^?]+)/.exec(u)[1];
    return resp({ id, name: drive.get(id).name, mimeType: 'image/svg+xml', size: '10' });
  }
  if (u.startsWith('http://localhost')) return realFetch(url, opts);
  throw new Error('rede bloqueada no teste: ' + u);
};

await ensureSchema();
await setSettings({ hermes_enabled: '0', muse_enabled: '1', muse_token: 'muse', google_client_id: 'a', google_client_secret: 'b', google_refresh_token: 'c' });
const server = app.listen(0);
const URL_ = `http://localhost:${server.address().port}`;
const muse = async (tool, args) => (await (await realFetch(`${URL_}/api/hermes/call`, {
  method: 'POST', headers: { Authorization: 'Bearer muse', 'Content-Type': 'application/json' }, body: JSON.stringify({ tool, args })
})).json());
const rodar = (...args) => new Promise((r) => execFile(process.execPath, [`${ROOT}/tools/kanban-placa.mjs`, ...args],
  { env: { ...process.env, SISTEMA_URL: URL_ } }, (e, out, err) => r({ ok: !e, txt: out + err })));
const total = async () => Number((await q('SELECT COUNT(*) AS n FROM orders')).rows[0].n);
let falhas = 0;
const check = (nome, cond, extra = '') => {
  console.log(`${cond ? '✅' : '❌'} ${nome}${cond ? '' : ' — ' + extra}`);
  if (!cond) falhas++;
};

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kanban-placa-'));
const arq = (n, c) => { fs.writeFileSync(path.join(dir, n), c); return path.join(dir, n); };
const svg = arq('placa.svg', '<svg><path d="M0 0"/></svg>');
const pdf = arq('placa.pdf', '%PDF');

const p1 = (await muse('criar_pedido', { customer_name: 'José Ação', phone: '555190001111', size: '14x20' })).result;
let r = await rodar('enviar', svg, '--telefone', '51990001111');
check('sem --confirmar mostra o pedido e não grava', r.ok && /#0001/.test(r.txt) && drive.size === 0, r.txt);
r = await rodar('enviar', svg, pdf, '--telefone', '51990001111', '--confirmar');
check('anexa no pedido da Muse mesmo com o nono dígito', r.ok && (await total()) === 1, r.txt);
let o = (await muse('buscar_pedido', { id: p1.id })).result;
check('SVG e PDF no pedido, como arte', o.anexos.some((a) => a.name === '0001 - placa.svg') && o.anexos.length === 2 && o.anexos.every((a) => a.category === 'arte'), JSON.stringify(o.anexos));
check('o conteúdo enviado é o do arquivo', [...drive.values()].some((f) => f.name === '0001 - placa.svg' && f.buffer.equals(fs.readFileSync(svg))));
check('comentário diz à Muse o que falta', /Muse: complete/.test(o.comentarios[0]?.body || ''));
check('não mexeu na etapa', o.status === 'novo');
r = await rodar('enviar', svg, '--cliente', 'jose acao', '--confirmar');
o = (await muse('buscar_pedido', { id: p1.id })).result;
check('reenviar vira v2 e não apaga a anterior', r.ok && apagados === 0 && o.anexos.length === 3 && o.anexos.some((a) => a.name === '0001 - placa v2.svg'), r.txt);

r = await rodar('enviar', svg, '--cliente', 'Ana', '--telefone', '51988887777', '--confirmar');
check('sem pedido e sem --criar: para', !r.ok && (await total()) === 1, r.txt);
r = await rodar('enviar', svg, '--cliente', 'Ana', '--telefone', '51988887777', '--tamanho', '16x25', '--descricao', 'x', '--criar', '--confirmar');
check('cria o pedido com o SVG', r.ok && (await total()) === 2, r.txt);
check('a Muse acha pelo telefone sem o nono dígito', (await muse('buscar_pedido', { telefone: '555188887777' })).result?.customer_name === 'Ana');
check('a Muse não acha outro DDD', (await muse('buscar_pedido', { telefone: '554888887777' })).ok === false);
r = await rodar('enviar', svg, '--cliente', 'Ana', '--telefone', '51977776666', '--tamanho', '16x25', '--descricao', 'x', '--criar', '--confirmar');
check('mesmo nome, outro telefone: para em vez de duplicar', !r.ok && (await total()) === 2, r.txt);
await muse('criar_pedido', { customer_name: 'Ana', phone: '5551988887777' });
r = await rodar('enviar', svg, '--telefone', '51988887777', '--confirmar');
check('dois pedidos do cliente: pede para escolher', !r.ok && /--pedido/.test(r.txt), r.txt);
await q("UPDATE orders SET status = 'entregue' WHERE customer_name = 'Ana'");
r = await rodar('enviar', svg, '--telefone', '51988887777', '--confirmar');
check('pedido já entregue não recebe a placa nova', !r.ok, r.txt);
for (const [n, c] of [['t.svg', '<svg><text>a</text></svg>'], ['i.svg', '<svg><image href="x"/></svg>']]) {
  r = await rodar('enviar', arq(n, c), '--pedido', '1', '--confirmar');
  check(`recusa vetor ruim (${n})`, !r.ok, r.txt);
}
r = await rodar('enviar', pdf, '--pedido', '1', '--confirmar');
check('sem SVG não envia', !r.ok);
await muse('criar_pedido', { customer_name: 'Sem Arte' });
r = await rodar('pendentes');
check('pendentes lista só quem não tem SVG', r.ok && /Sem Arte/.test(r.txt) && !/José/.test(r.txt), r.txt);

fs.rmSync(dir, { recursive: true });
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo');
process.exit(falhas ? 1 : 0);

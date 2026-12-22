// Testa a caixa de e-mails com servidores IMAP e SMTP de mentira, na própria máquina.
// Nada sai para a internet; o banco é o pg-mem.
process.env.API_TOKEN = 'teste-token';
import { createRequire } from 'node:module';
import { newDb } from 'pg-mem';
import { SMTPServer } from 'smtp-server';
const hoodiecrow = createRequire(import.meta.url)('hoodiecrow-imap');

const { _setPoolForTests, q } = await import('./lib/db.js');
_setPoolForTests(new (newDb().adapters.createPg().Pool)());
const { default: app } = await import('./api/index.js');
const emails = await import('./lib/emails.js');

let ok = 0, falhas = 0;
const confere = (nome, v, extra) => {
  v ? ok++ : falhas++;
  console.log(`${v ? '✓' : '✗ FALHOU'} ${nome}${v || extra === undefined ? '' : ` → ${JSON.stringify(extra)}`}`);
};

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const m = (linhas) => ({ raw: linhas.join('\r\n') });
const simples = (n) => m([`From: Cliente ${n} <cliente${n}@exemplo.com>`, 'To: vendas@classul.com.br', `Subject: Pedido ${n}`, `Message-ID: <m${n}@exemplo.com>`, 'Date: Mon, 21 Dec 2026 10:00:00 -0300', '', `Mensagem ${n}`]);
const rica = m([
  'From: =?UTF-8?Q?Jo=C3=A3o_Concei=C3=A7=C3=A3o?= <joao@exemplo.com>', 'To: vendas@classul.com.br', 'Reply-To: compras@exemplo.com',
  'Subject: =?UTF-8?B?T3LDp2FtZW50byBkZSBwbGFjYXM=?=', 'Message-ID: <rica@exemplo.com>', 'References: <antes@exemplo.com>', 'Date: Tue, 22 Dec 2026 09:00:00 -0300',
  'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary=A', '', '--A', 'Content-Type: multipart/related; boundary=B', '',
  '--B', 'Content-Type: text/html; charset=iso-8859-1', 'Content-Transfer-Encoding: quoted-printable', '',
  '<html><body><p>Ol=E1, 10 placas &lt;inox&gt;</p><script>alert(1)</script><img src=3D"cid:logo@x"></body></html>',
  '--B', 'Content-Type: image/png; name=logo.png', 'Content-ID: <logo@x>', 'Content-Transfer-Encoding: base64', '', PNG, '--B--',
  '--A', 'Content-Type: application/pdf; name="pedido.pdf"', 'Content-Disposition: attachment; filename="pedido.pdf"', 'Content-Transfer-Encoding: base64', '', Buffer.from('%PDF-teste').toString('base64'), '--A--', ''
]);
// texto puro em 8 bits, como muitos programas mandam: os bytes são UTF-8 (ou iso-8859-1) de verdade
const cru = (charset, codif) => ({ raw: Buffer.from(['From: a@exemplo.com', 'To: vendas@classul.com.br', `Subject: Cru ${charset}`, 'MIME-Version: 1.0', `Content-Type: text/plain; charset=${charset}`, 'Content-Transfer-Encoding: 8bit', '', 'Olá, a produção está aprovada'].join('\r\n'), codif).toString('latin1') });
const caixa = [cru('utf-8', 'utf8'), cru('iso-8859-1', 'latin1')].concat(Array.from({ length: 43 }, (_, i) => simples(i + 3)), rica);
const imap = hoodiecrow({
  plugins: ['ID', 'SASL-IR', 'AUTH-PLAIN', 'NAMESPACE', 'UIDPLUS', 'MOVE', 'SPECIAL-USE', 'UNSELECT', 'LITERALPLUS'],
  users: { 'vendas@classul.com.br': { password: 'segredo1' } },
  storage: { INBOX: { messages: caixa }, '': { separator: '.', folders: { INBOX: {}, Sent: { 'special-use': '\\Sent' }, Trash: { 'special-use': '\\Trash' }, Junk: { 'special-use': '\\Junk' } } } }
});
await new Promise((r) => imap.listen(3193, r));
const recebidos = [];
const smtp = new SMTPServer({
  authOptional: false, allowInsecureAuth: true, disabledCommands: ['STARTTLS'],
  onAuth: (a, s, cb) => (a.username === 'vendas@classul.com.br' && a.password === 'segredo1' ? cb(null, { user: 1 }) : cb(new Error('não'))),
  onRcptTo: (e, s, cb) => (e.address.startsWith('naoexiste') ? cb(Object.assign(new Error('sem usuário'), { responseCode: 550 })) : cb()),
  onData: (st, s, cb) => { const p = []; st.on('data', (d) => p.push(d)); st.on('end', () => { recebidos.push({ para: s.envelope.rcptTo.map((x) => x.address), raw: Buffer.concat(p).toString() }); cb(); }); }
});
await new Promise((r) => smtp.listen(3194, r));
emails._setServidorParaTestes({ imap: { host: '127.0.0.1', port: 3193, secure: false, doSTARTTLS: false }, smtp: { host: '127.0.0.1', port: 3194, secure: false, ignoreTLS: true } });
const srv = app.listen(3195);
const api = async (metodo, rota, corpo, token = 'teste-token') => {
  const r = await fetch(`http://127.0.0.1:3195/api/emails${rota}`, { method: metodo, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: corpo && JSON.stringify(corpo) });
  const t = await r.text();
  let d; try { d = JSON.parse(t); } catch { d = t; }
  return { s: r.status, d, h: r.headers };
};

// contas
confere('sem login não entra', (await api('GET', '/contas', null, 'errado')).s === 401);
confere('senha errada da caixa é recusada', (await api('POST', '/contas', { endereco: 'vendas', senha_email: 'x' })).s === 409);
confere('outro domínio é recusado', (await api('POST', '/contas', { endereco: 'a@gmail.com', senha_email: 'x' })).s === 400);
const nova = await api('POST', '/contas', { endereco: 'vendas@classul.com.br', senha_email: 'segredo1', nome: 'Classul Vendas', assinatura: 'Equipe Classul' });
confere('conecta a caixa', nova.s === 201, nova);
const id = nova.d.id;
const guardado = (await q('SELECT * FROM email_accounts')).rows[0];
confere('a senha fica cifrada no banco', !JSON.stringify(guardado).includes('segredo1'));
confere('a senha nunca volta para a tela', !JSON.stringify((await api('GET', '/contas')).d).match(/segredo1|secret/));
const { rows: [f] } = await q("INSERT INTO employees (name) VALUES ('Teste') RETURNING id");
const login = await import('./lib/login.js');
await login.definirPin(f.id, '482916');
const pin = (await login.entrar({ nome: 'Teste', pin: '482916' })).token;
confere('com PIN lê os e-mails', (await api('GET', '/contas', null, pin)).s === 200);
confere('com PIN não liga caixa sem a senha geral', (await api('POST', '/contas', { endereco: 'vendas', senha_email: 'segredo1' }, pin)).s === 403);
confere('com PIN não desliga caixa', (await api('POST', `/contas/${id}/desligar`, {}, pin)).s === 403);

// leitura
const ps = (await api('GET', `/${id}/pastas`)).d;
confere('pastas em português e em ordem', ps.slice?.(0, 2).map((p) => p.nome).join() === 'Entrada,Enviados', ps);
confere('conta as não lidas', ps[0]?.nao_lidas === 46, ps[0]);
const l1 = (await api('GET', `/${id}/mensagens?pasta=INBOX`)).d;
confere('lista 40, mais nova primeiro', l1.total === 46 && l1.mensagens?.length === 40 && l1.mensagens[0].assunto === 'Orçamento de placas', l1.mensagens?.[0] || l1);
confere('nome com acento e contagem de anexos', l1.mensagens?.[0].de.nome === 'João Conceição' && l1.mensagens[0].anexos === 1, l1.mensagens?.[0]);
const l2 = (await api('GET', `/${id}/mensagens?pasta=INBOX&pular=40`)).d;
confere('segunda página traz o resto', l2.mensagens?.length === 6 && l2.mensagens.at(-1).assunto === 'Cru utf-8', l2);
const b = (await api('GET', `/${id}/mensagens?pasta=INBOX&busca=${encodeURIComponent('Pedido 33')}`)).d;
confere('busca', b.total === 1 && b.mensagens[0].assunto === 'Pedido 33', b);
confere('pasta que não existe', (await api('GET', `/${id}/mensagens?pasta=Nada`)).s === 404);
for (const m of (l2.mensagens || []).slice(-2)) {
  const t = (await api('GET', `/${id}/mensagens/${m.uid}?pasta=INBOX`)).d.texto;
  confere(`acentos em texto puro (${m.assunto})`, t?.trim() === 'Olá, a produção está aprovada', t);
}
const uid = l1.mensagens[0].uid;
const msg = (await api('GET', `/${id}/mensagens/${uid}?pasta=INBOX`)).d;
confere('corpo com acento (iso-8859-1)', msg.html?.includes('Olá, 10 placas'), msg);
confere('imagem embutida aparece no corpo', msg.html?.includes(`data:image/png;base64,${PNG}`));
confere('anexo listado, imagem do corpo não', msg.anexos?.length === 1 && msg.anexos[0].nome === 'pedido.pdf', msg.anexos);
confere('abrir marca como lida', (await api('GET', `/${id}/pastas`)).d[0].nao_lidas === 43);
const anexo = await api('GET', `/${id}/mensagens/${uid}/anexo?pasta=INBOX&parte=${msg.anexos?.[0].parte}`);
confere('baixa o anexo, só como arquivo', anexo.d === '%PDF-teste' && anexo.h.get('content-type') === 'application/octet-stream', anexo.d);
confere('mensagem que não existe', (await api('GET', `/${id}/mensagens/99999?pasta=INBOX`)).s === 404);

// envio
const env = await api('POST', `/${id}/enviar`, { para: 'compras@exemplo.com', cco: 'dono@exemplo.com', assunto: 'Re: Orçamento de placas', texto: 'Olá!\nSegue o orçamento <10>.', origem: { pasta: 'INBOX', uid, modo: 'responder' }, anexos: [{ nome: 'orçamento.pdf', tipo: 'application/pdf', base64: Buffer.from('ola').toString('base64') }] });
confere('responde', env.s === 200 && !env.d.aviso, env);
const r0 = recebidos[0] || { para: [], raw: '' };
confere('entregue a todos, com o Cco escondido', r0.para.join() === 'compras@exemplo.com,dono@exemplo.com' && !r0.raw.includes('dono@exemplo.com'));
confere('resposta fica na mesma conversa', /In-Reply-To: <rica@exemplo.com>/i.test(r0.raw) && /References: <antes@exemplo.com>\s+<rica@exemplo.com>/i.test(r0.raw), r0.raw.slice(0, 600));
confere('remetente com nome', /From: Classul Vendas <vendas@classul.com.br>/.test(r0.raw));
const enviados = (await api('GET', `/${id}/mensagens?pasta=Sent`)).d;
const copia = (await api('GET', `/${id}/mensagens/${enviados.mensagens?.[0]?.uid}?pasta=Sent`)).d;
confere('cópia em Enviados com texto, assinatura e citação', enviados.total === 1 && copia.html?.includes('&lt;10&gt;') && copia.html.includes('Equipe Classul') && copia.html.includes('João Conceição') && copia.html.includes('Olá, 10 placas'), copia);
confere('script do original não vai na citação', copia.html && !copia.html.includes('<script'));
confere('original marcada como respondida', (await api('GET', `/${id}/mensagens?pasta=INBOX`)).d.mensagens[0].respondida);
await api('POST', `/${id}/enviar`, { para: 'x@exemplo.com', assunto: 'Enc: teste', texto: 'veja', origem: { pasta: 'INBOX', uid, modo: 'encaminhar' } });
confere('encaminha com o anexo original', recebidos[1]?.raw.includes('pedido.pdf') && recebidos[1].raw.includes(Buffer.from('%PDF-teste').toString('base64')));
confere('destinatário inválido', (await api('POST', `/${id}/enviar`, { para: 'fulano' })).s === 400);
const rec = await api('POST', `/${id}/enviar`, { para: 'naoexiste@exemplo.com', texto: 'a' });
confere('destinatário recusado avisa o motivo', rec.s === 422 && rec.d.error.includes('naoexiste@exemplo.com'), rec);
await api('POST', `/${id}/enviar`, { para: 'a@exemplo.com', assunto: 'x\r\nBcc: invasor@exemplo.com', texto: 'a' });
confere('assunto não injeta cabeçalho', recebidos.at(-1).para.length === 1 && !/^Bcc:/im.test(recebidos.at(-1).raw));
const grande = await api('POST', `/${id}/enviar`, { para: 'a@exemplo.com', anexos: [{ nome: 'g', base64: Buffer.alloc(3.1 * 1024 * 1024).toString('base64') }] });
confere('anexo acima de 3 MB explica o limite', grande.s === 413 && /3 MB/.test(grande.d.error || ''), grande);

// ações
confere('marca como não lida', (await api('POST', `/${id}/acoes`, { pasta: 'INBOX', uids: [uid], acao: 'nao-lida' })).s === 200 && !(await api('GET', `/${id}/mensagens?pasta=INBOX`)).d.mensagens[0].lida);
await api('POST', `/${id}/acoes`, { pasta: 'INBOX', uids: [uid], acao: 'lixeira' });
const lixo = (await api('GET', `/${id}/mensagens?pasta=Trash`)).d;
confere('excluir só move para a lixeira', lixo.total === 1 && (await api('GET', `/${id}/mensagens?pasta=INBOX`)).d.total === 45, lixo);
await api('POST', `/${id}/acoes`, { pasta: 'Trash', uids: [lixo.mensagens?.[0].uid], acao: 'entrada' });
confere('dá para devolver à entrada', (await api('GET', `/${id}/mensagens?pasta=INBOX`)).d.total === 46);
const arq = await api('POST', `/${id}/acoes`, { pasta: 'INBOX', uids: [l2.mensagens?.[0].uid], acao: 'arquivo' });
confere('arquiva criando a pasta que falta', arq.s === 200, arq);
confere('ação desconhecida é recusada', (await api('POST', `/${id}/acoes`, { pasta: 'INBOX', uids: [1], acao: 'apagar' })).s === 400);
confere('desligar mantém a caixa no servidor', (await api('POST', `/contas/${id}/desligar`, {})).s === 200 && (await api('GET', `/${id}/pastas`)).s === 404);

console.log(`\n${ok} ok, ${falhas} falha(s)`);
srv.close(); smtp.close();
process.exit(falhas ? 1 : 0);

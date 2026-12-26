// Testa a caixa de e-mails com a ponte de verdade (tools/email/ponte.py) sobre caixas inventadas
// numa pasta temporária, e um sendmail de mentira. Nada sai para a internet; o banco é o pg-mem.
// Precisa de python3.
process.env.API_TOKEN = 'teste-token';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { newDb } from 'pg-mem';
import ssh2 from 'ssh2';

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
// imagem do corpo marcada como arquivo genérico, fora de multipart/related e citada com %40
const generica = m(['From: a@exemplo.com', 'To: vendas@classul.com.br', 'Subject: Generica', 'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary=G', '',
  '--G', 'Content-Type: text/html; charset=utf-8', '', '<img src="cid:foto%40x"><img src="cid:sumiu">', '--G', 'Content-Type: application/octet-stream; name=foto.png', 'Content-ID: <foto@x>', 'Content-Transfer-Encoding: base64', '', PNG,
  '--G', 'Content-Type: application/octet-stream; name=planilha.xls', 'Content-ID: <outro@x>', 'Content-Transfer-Encoding: base64', '', Buffer.from('dados').toString('base64'), '--G--', '']);
const caixa = [cru('utf-8', 'utf8'), cru('iso-8859-1', 'latin1')].concat(Array.from({ length: 43 }, (_, i) => simples(i + 3)), rica);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'classul-emails-'));
const base = path.join(tmp, 'mail');
const pastaNova = (...p) => ['cur', 'new', 'tmp'].forEach((s) => fs.mkdirSync(path.join(base, ...p, s), { recursive: true }));
pastaNova('vendas'); pastaNova('vendas', '.spam'); pastaNova('vendas', '.Or&AOc-amentos'); pastaNova('contato');
caixa.forEach((c, i) => fs.writeFileSync(path.join(base, 'vendas', 'new', `${1790000000 + i}.M${i}P1.teste,S=${c.raw.length}`), Buffer.from(c.raw, 'latin1')));
const saiu = path.join(tmp, 'saiu');
fs.mkdirSync(saiu);
const sendmail = path.join(tmp, 'sendmail');
fs.writeFileSync(sendmail, `#!/bin/bash\ncase "$*" in *naoexiste*) echo "550 sem usuario"; exit 1;; esac\nn=$(ls "${saiu}" | grep -c "eml$" | tr -d ' ')\ncat > "${saiu}/$n.eml"\necho "$*" > "${saiu}/$n.eml.args"\n`, { mode: 0o755 });
const ponte = (pedido) => new Promise((r) => {
  const p = spawn('python3', ['-I', new URL('./tools/email/ponte.py', import.meta.url).pathname, base, sendmail, path.join(tmp, 'indice.db')]);
  const o = [];
  p.stdout.on('data', (d) => o.push(d));
  p.stderr.pipe(process.stderr);
  p.on('close', () => r(Buffer.concat(o)));
  p.stdin.end(pedido);
});
const recebido = (n) => {
  const f = path.join(saiu, `${n}.eml`);
  return fs.existsSync(f) ? { raw: fs.readFileSync(f, 'utf8'), args: fs.readFileSync(`${f}.args`, 'utf8').trim() } : { raw: '', args: '' };
};
emails._setPonteParaTestes(ponte);
const srv = app.listen(3195);
const api = async (metodo, rota, corpo, token = 'teste-token') => {
  const r = await fetch(`http://127.0.0.1:3195/api/emails${rota}`, { method: metodo, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: corpo && JSON.stringify(corpo) });
  const t = await r.text();
  let d; try { d = JSON.parse(t); } catch { d = t; }
  return { s: r.status, d, h: r.headers };
};

// caixas
confere('sem login não entra', (await api('GET', '/contas', null, 'errado')).s === 401);
const cs = (await api('GET', '/contas')).d;
confere('as caixas da hospedagem aparecem sozinhas', cs.contas?.map((c) => c.endereco).join() === 'contato@classul.com.br,vendas@classul.com.br', cs);
const id = 'vendas';
const { rows: [f] } = await q("INSERT INTO employees (name) VALUES ('Teste') RETURNING id");
const login = await import('./lib/login.js');
await login.definirPin(f.id, '482916');
const pin = (await login.entrar({ nome: 'Teste', pin: '482916' })).token;
confere('com PIN lê os e-mails', (await api('GET', `/${id}/mensagens?pasta=INBOX`, null, pin)).s === 200);
confere('com PIN não muda a caixa sem a senha geral', (await api('PUT', `/contas/${id}`, { nome: 'x' }, pin)).s === 403);
confere('assinatura padrão já vem pronta', cs.contas?.every((c) => c.assinatura.includes('Sisnando Leiria') && c.assinatura.includes('98927.4761')), cs);
await api('PUT', `/contas/${id}`, { nome: 'Classul Vendas', assinatura: 'Equipe Classul' });
confere('guarda nome e assinatura', (await api('GET', '/contas')).d.contas[1].assinatura === 'Equipe Classul');
await api('PUT', '/contas/contato', { nome: 'Classul', oculta: true });
fs.writeFileSync(path.join(base, 'vendas', '.spam', 'cur', '1780000000.Mg.x:2,S'), generica.raw);
const gen = (await api('GET', `/${id}/mensagens/1780000000.Mg.x?pasta=spam`)).d;
confere('imagem marcada como arquivo genérico aparece no corpo', gen.html?.includes(`data:image/png;base64,${PNG}`) && gen.anexos.map((x) => x.nome).join() === 'planilha.xls', gen);
confere('caixa escondida não abre', (await api('GET', '/contato/mensagens?pasta=INBOX')).s === 404);
confere('caixa inventada ou caminho não abre', (await api('GET', '/..%2F..%2Fetc/mensagens?pasta=INBOX')).s === 404 && (await api('GET', `/${id}/mensagens?pasta=${encodeURIComponent('../contato')}`)).s === 404);

const est = await fetch('http://127.0.0.1:3195/api/emails/estado').then((r) => r.json());
confere('estado público diz só a quantidade', JSON.stringify(est) === '{"conectado":true,"caixas":2}', est);

// chave
const chave = await fetch('http://127.0.0.1:3195/api/emails/chave-publica').then((r) => r.text());
confere('chave pública sem login, no formato certo', /^ssh-ed25519 [A-Za-z0-9+/=]{68}$/.test(chave), chave);
confere('chave é sempre a mesma', chave === (await fetch('http://127.0.0.1:3195/api/emails/chave-publica').then((r) => r.text())));
confere('parte secreta fica cifrada no banco', !(await q('SELECT secret FROM email_ponte')).rows[0].secret.includes('PRIVATE KEY'));

// leitura
const pastasDe = async () => (await api('GET', `/${id}/mensagens?pasta=INBOX`)).d.pastas || [];
const ps = await pastasDe();
confere('pastas em português e em ordem', ps.slice?.(0, 2).map((p) => p.nome).join() === 'Entrada,Spam', ps);
confere('pasta com acento no nome', ps.some((p) => p.nome === 'Orçamentos'), ps);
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
confere('abrir marca como lida', (await pastasDe())[0].nao_lidas === 43);
const anexo = await api('GET', `/${id}/mensagens/${uid}/anexo?pasta=INBOX&parte=${msg.anexos?.[0].parte}`);
confere('baixa o anexo, só como arquivo', anexo.d === '%PDF-teste' && anexo.h.get('content-type') === 'application/octet-stream', anexo.d);
confere('mensagem que não existe', (await api('GET', `/${id}/mensagens/99999.nada?pasta=INBOX`)).s === 404);

// envio
const env = await api('POST', `/${id}/enviar`, { para: 'compras@exemplo.com', cco: 'dono@exemplo.com', assunto: 'Re: Orçamento de placas', texto: 'Olá!\nSegue o orçamento <10>.', origem: { pasta: 'INBOX', uid, modo: 'responder' }, anexos: [{ nome: 'orçamento.pdf', tipo: 'application/pdf', base64: Buffer.from('ola').toString('base64') }] });
confere('responde', env.s === 200 && !env.d.aviso, env);
const r0 = recebido(0);
confere('entregue a todos, com o Cco escondido', r0.args === '-oi -f vendas@classul.com.br -- compras@exemplo.com dono@exemplo.com' && !r0.raw.includes('dono@exemplo.com'));
confere('resposta fica na mesma conversa', /In-Reply-To: <rica@exemplo.com>/i.test(r0.raw) && /References: <antes@exemplo.com>\s+<rica@exemplo.com>/i.test(r0.raw), r0.raw.slice(0, 600));
confere('remetente com nome', /From: Classul Vendas <vendas@classul.com.br>/.test(r0.raw));
const enviados = (await api('GET', `/${id}/mensagens?pasta=Sent`)).d;
const copia = (await api('GET', `/${id}/mensagens/${enviados.mensagens?.[0]?.uid}?pasta=Sent`)).d;
confere('cópia em Enviados com texto, assinatura e citação', enviados.total === 1 && copia.html?.includes('&lt;10&gt;') && copia.html.includes('Equipe Classul') && copia.html.includes('João Conceição') && copia.html.includes('Olá, 10 placas'), copia);
confere('assinatura com a logo embutida', r0.raw.includes('Content-Id: <logo-assinatura@classul.com.br>') || /Content-ID: <logo-assinatura@classul.com.br>/i.test(r0.raw));
confere('imagem citada vai como anexo embutido, não como data:', /Content-ID: <citada1\./i.test(r0.raw) && !r0.raw.includes('data:image'));
confere('a cópia mostra logo e imagem citada, sem virar anexo', copia.html?.split('data:image/png').length === 3 && copia.anexos.map((a) => a.nome).join() === 'orçamento.pdf', copia.anexos);
confere('script do original não vai na citação', copia.html && !copia.html.includes('<script'));
confere('original marcada como respondida', (await api('GET', `/${id}/mensagens?pasta=INBOX`)).d.mensagens[0].respondida);
const enc = await api('POST', `/${id}/enviar`, { para: 'x@exemplo.com', assunto: 'Enc: teste', texto: 'veja', origem: { pasta: 'INBOX', uid, modo: 'encaminhar' } });
confere('encaminha com o anexo original', recebido(1).raw.includes('pedido.pdf') && recebido(1).raw.includes(Buffer.from('%PDF-teste').toString('base64')), enc);
confere('destinatário inválido', (await api('POST', `/${id}/enviar`, { para: 'fulano' })).s === 400);
const rec = await api('POST', `/${id}/enviar`, { para: 'naoexiste@exemplo.com', texto: 'a' });
confere('destinatário recusado avisa o motivo', rec.s === 422 && rec.d.error.includes('550 sem usuario'), rec);
await api('POST', `/${id}/enviar`, { para: 'a@exemplo.com', assunto: 'x\r\nBcc: invasor@exemplo.com', texto: 'a' });
confere('assunto não injeta cabeçalho', recebido(2).args.endsWith('-- a@exemplo.com') && recebido(2).raw && !/^Bcc:/im.test(recebido(2).raw));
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
confere('ação desconhecida é recusada', (await api('POST', `/${id}/acoes`, { pasta: 'INBOX', uids: [uid], acao: 'apagar' })).s === 400);
confere('nenhuma mensagem some do disco', fs.readdirSync(base, { recursive: true }).filter((n) => /1790\d+\.M/.test(n)).length === 46);

// lista: prévia, filtros, todas as caixas, conversa
const lista = async (caixaId, extra = '') => (await api('GET', `/${caixaId}/mensagens?${extra}`)).d;
const entrada = await lista(id, 'pasta=INBOX');
confere('prévia do texto na lista', entrada.mensagens.find((x) => x.assunto === 'Pedido 33')?.previa === 'Mensagem 33', entrada.mensagens[1]);
confere('prévia de e-mail em HTML vem sem as marcas', entrada.mensagens[0].previa === 'Olá, 10 placas <inox>', entrada.mensagens[0]);
confere('nome do anexo na lista', entrada.mensagens[0].arquivos?.join() === 'pedido.pdf', entrada.mensagens[0]);
confere('filtro com anexo', (await lista(id, 'pasta=INBOX&filtro=anexos')).mensagens.map((x) => x.uid).join() === uid);
await api('POST', `/${id}/acoes`, { pasta: 'INBOX', uids: [uid], acao: 'estrela' });
confere('filtro de estrela', (await lista(id, 'pasta=INBOX&filtro=estrela')).mensagens.map((x) => x.uid).join() === uid);
const naoLidas = await lista(id, 'pasta=INBOX&filtro=nao-lidas');
confere('filtro de não lidas', naoLidas.total === entrada.pastas[0].nao_lidas && naoLidas.mensagens.every((x) => !x.lida), naoLidas.total);
confere('busca sem acento e por palavras soltas', (await lista(id, `pasta=INBOX&busca=${encodeURIComponent('conceicao orcamento')}`)).total === 1);
confere('busca pelo nome do anexo', (await lista(id, 'pasta=INBOX&busca=pedido.pdf')).total === 1);
confere('busca na caixa inteira acha o que foi enviado', (await lista(id, `pasta=*&busca=${encodeURIComponent('Segue o orçamento')}`)).mensagens.some((x) => x.pasta === 'Sent'));
await api('PUT', '/contas/contato', { nome: 'Classul', oculta: false });
fs.writeFileSync(path.join(base, 'contato', 'new', '1799000000.Mc.x'), simples(900).raw);
const todas = await lista('todas', 'pasta=INBOX&contar=1');
confere('todas as entradas juntas, a mais nova primeiro', todas.total === 46 && todas.mensagens[0].caixa === 'contato' && todas.mensagens[1].caixa === 'vendas', todas.mensagens?.[0] || todas);
confere('não lidas de cada caixa', todas.caixas?.contato.nao_lidas === 1 && todas.caixas.vendas.nao_lidas === entrada.pastas[0].nao_lidas, todas.caixas);
const resposta = m(['From: Joao <joao@exemplo.com>', 'To: vendas@classul.com.br', 'Subject: Re: Placas', 'Message-ID: <volta@exemplo.com>', 'In-Reply-To: <rica@exemplo.com>', 'Date: Wed, 23 Dec 2026 09:00:00 -0300', '', 'Pode fazer.', '', 'Em ter., 22 de dez. de 2026 às 10:00, Classul Vendas <vendas@classul.com.br> escreveu:', '> Segue o orçamento']);
fs.writeFileSync(path.join(base, 'vendas', 'new', '1798000000.Mv.x'), resposta.raw);
const volta = (await api('GET', `/${id}/mensagens/1798000000.Mv.x?pasta=INBOX`)).d;
confere('conversa junta o que chegou e o que saiu', volta.conversa?.some((x) => x.uid === uid) && volta.conversa.some((x) => x.pasta === 'Sent') && volta.conversa.length === 2, volta.conversa?.map((x) => [x.pasta, x.assunto]) || volta);
confere('prévia para antes da citação', (await lista(id, 'pasta=INBOX')).mensagens[0].previa === 'Pode fazer.', (await lista(id, 'pasta=INBOX')).mensagens[0]);

// deixar pronto não é ler
const alvo = naoLidas.mensagens[0];
const prontas = (await api('POST', '/previas', { alvos: [{ caixa: id, pasta: 'INBOX', uid: alvo.uid }, { caixa: id, pasta: 'INBOX', uid: '1.nada' }, { caixa: 'outra', pasta: 'INBOX', uid: alvo.uid }] })).d;
confere('prévias vêm sem marcar como lidas', prontas.length === 1 && prontas[0].uid === alvo.uid && (prontas[0].html || prontas[0].texto) && !(await lista(id, 'pasta=INBOX')).mensagens.find((x) => x.uid === alvo.uid).lida, prontas);

// desfazer: volta para a pasta de onde saiu
const mexeu = (await api('POST', `/${id}/acoes`, { pasta: 'INBOX', uids: [alvo.uid], acao: 'arquivo' })).d;
confere('arquivar diz para onde foi', mexeu.destino && mexeu.destino !== 'INBOX', mexeu);
await api('POST', `/${id}/acoes`, { pasta: mexeu.destino, uids: [alvo.uid], acao: 'mover', destino: 'INBOX' });
confere('desfazer devolve à pasta de origem, ainda não lida', (await lista(id, 'pasta=INBOX')).mensagens.find((x) => x.uid === alvo.uid)?.lida === false);
confere('mover sem destino é recusado', (await api('POST', `/${id}/acoes`, { pasta: 'INBOX', uids: [alvo.uid], acao: 'mover' })).s === 400);
confere('mover para fora das pastas é recusado', (await api('POST', `/${id}/acoes`, { pasta: 'INBOX', uids: [alvo.uid], acao: 'mover', destino: '../contato' })).s === 404);
confere('a pasta inteira só aceita marcar como lida', (await api('POST', `/${id}/acoes`, { pasta: 'INBOX', uids: '*', acao: 'lixeira' })).s === 400);

// Spam com cara de cliente
const noSpam = (nome, linhas) => fs.writeFileSync(path.join(base, 'vendas', '.spam', 'new', `${Math.floor(Date.now() / 1000) - 60}.${nome}.x`), linhas.join('\r\n'));
noSpam('Mcli', ['From: Ana Prado <ana@escola.com.br>', 'To: vendas@classul.com.br', 'Subject: Placa de homenagem', 'Message-ID: <ana@x>', '', 'Gostaria de um orçamento de placa em aço inox para uma professora.']);
noSpam('Mlista', ['From: Ofertas <oferta@loja.com>', 'To: vendas@classul.com.br', 'Subject: Placa solar em oferta', 'List-Unsubscribe: <mailto:x@loja.com>', '', 'Placas com desconto. Peça um orçamento.']);
noSpam('Mgolpe', ['From: Banco <aviso@banco.com>', 'To: vendas@classul.com.br', 'Subject: Sua conta', '', 'Clique aqui.']);
const talvez = await lista(id, 'pasta=spam&filtro=talvez&contar=1');
confere('aponta no Spam só o que parece cliente', talvez.total === 1 && talvez.mensagens[0].de.email === 'ana@escola.com.br' && talvez.caixas.vendas.talvez === 1, talvez.mensagens?.map((x) => x.assunto) || talvez);

const talvezTodas = await lista('todas', 'pasta=INBOX&filtro=talvez');
confere('o mesmo filtro em todas as caixas, mesmo na que não tem Spam', talvezTodas.total === 1 && talvezTodas.mensagens[0].papel === 'spam', talvezTodas);
const saidas = await lista('todas', 'pasta=enviados');
confere('todos os enviados juntos', saidas.total > 0 && saidas.mensagens.every((x) => x.papel === 'enviados' && x.pasta === 'Sent'), saidas);

// número do menu, contatos e quem é o remetente
confere('novos desde a última visita', (await api('GET', '/novos?desde=1798500000')).d.novos === 1 && (await api('GET', '/novos?desde=1799000000')).d.novos === 0);
await q("INSERT INTO clients (name, phone) VALUES ('Joana Prado Lima', '5551999990000')");
await q("INSERT INTO orders (customer_name, phone, description, status) VALUES ('Joana Prado Lima', '5551999990000', 'Placa', 'novo')");
const ct = (await api('GET', '/contatos')).d;
confere('contatos vêm de quem escreveu e de quem recebeu', ['compras@exemplo.com', 'joao@exemplo.com'].every((e) => ct.some((x) => x.email === e)) && !ct.some((x) => x.email.endsWith('@classul.com.br')), ct.slice?.(0, 5));
const quem = (await api('GET', `/pessoa?email=joana@exemplo.com&nome=${encodeURIComponent('Joana Prado Lima')}`)).d;
confere('reconhece o cliente pelo nome completo', quem?.telefone === '5551999990000' && quem.pedidos.length === 1, quem);
confere('nome solto não vira cliente', (await api('GET', '/pessoa?email=outra@exemplo.com&nome=Joana')).d === null);

// a pasta inteira de uma vez, e o índice estragado não derruba a leitura
await api('POST', `/${id}/acoes`, { pasta: 'INBOX', uids: '*', acao: 'lida' });
confere('marca a pasta inteira como lida', (await lista(id, 'pasta=INBOX')).pastas[0].nao_lidas === 0);
const antes = (await lista(id, 'pasta=INBOX')).total;
['', '-wal', '-shm'].forEach((x) => fs.rmSync(path.join(tmp, `indice.db${x}`), { force: true }));
fs.writeFileSync(path.join(tmp, 'indice.db'), 'isto não é um banco'.repeat(400));
confere('índice estragado se refaz sozinho', (await lista(id, 'pasta=INBOX')).total === antes && (await lista(id, 'pasta=INBOX&busca=conceicao')).total === 1);

// a mesma ponte por SSH de verdade, num servidor local
const daCasa = ssh2.utils.generateKeyPairSync('ed25519');
let liberada = true;
const sshd = new ssh2.Server({ hostKeys: [daCasa.private] }, (c) => {
  c.on('error', () => {});
  c.on('authentication', (a) => (liberada && a.method === 'publickey' && a.key.data.toString('base64') === chave.split(' ')[1] ? a.accept() : a.reject()));
  c.on('session', (aceita) => aceita().on('exec', (sim) => {
    const canal = sim(); let t = '';
    canal.on('data', (d) => { t += d; if (t.endsWith('\n')) ponte(t).then((o) => { canal.write(o); canal.exit(0); canal.end(); }); });
  }));
});
await new Promise((r) => sshd.listen(0, '127.0.0.1', r));
const naEntrada = antes; // o que a leitura por SSH tem que achar
const tentar = async (casa) => {
  emails._setHospedagemParaTestes({ host: '127.0.0.1', port: sshd.address().port, chave: casa });
  return (await api('GET', `/${id}/mensagens?pasta=INBOX`)).d;
};
const lib = {};
const certa = daCasa.public.split(' ')[1];
lib.ok = (await tentar(certa)).total;
lib.trocado = (await tentar('outra')).error;
liberada = false;
lib.negado = (await tentar(certa)).error;
confere('SSH: conecta com a chave do sistema e lê a caixa', lib.ok === naEntrada, lib);
confere('SSH: recusa servidor com outra identidade', /não respondeu/.test(lib.trocado || ''), lib);
confere('SSH: chave não liberada explica o motivo', /não liberou a chave/.test(lib.negado || ''), lib);

// conexão aberta: a ponte fica de pé e atende vários pedidos
const viva = { conexoes: [], programas: 0, mudas: new Set(), cairApos: '' };
const servidorVivo = new ssh2.Server({ hostKeys: [daCasa.private] }, (c) => {
  viva.conexoes.push(c);
  c.on('error', () => {});
  c.on('authentication', (a) => (a.method === 'publickey' && a.key.data.toString('base64') === chave.split(' ')[1] ? a.accept() : a.reject()));
  c.on('session', (aceita) => aceita().on('exec', (sim) => {
    const canal = sim();
    viva.programas++;
    const p = spawn('python3', ['-I', new URL('./tools/email/ponte.py', import.meta.url).pathname, base, sendmail, path.join(tmp, 'indice.db')]);
    canal.on('data', (d) => {
      if (viva.mudas.has(c)) return;
      p.stdin.write(d);
    });
    p.stdout.on('data', (d) => (viva.cairApos ? c.end() : canal.write(d)));
    canal.on('close', () => p.stdin.end());
    p.on('close', () => { canal.exit(0); canal.end(); });
  }));
});
await new Promise((r) => servidorVivo.listen(0, '127.0.0.1', r));
await emails._setHospedagemParaTestes({ host: '127.0.0.1', port: servidorVivo.address().port, chave: certa });
const total = async () => (await lista(id, 'pasta=INBOX')).total;
for (let i = 0; i < 5; i++) await total();
confere('cinco leituras usam uma conexão e um programa só', viva.conexoes.length === 1 && viva.programas === 1, [viva.conexoes.length, viva.programas]);
const juntas = await Promise.all(Array.from({ length: 8 }, total));
confere('oito ao mesmo tempo, sem misturar respostas', juntas.every((t) => t === naEntrada) && viva.conexoes.length === 1, [juntas, viva.conexoes.length]);
const anexoVivo = await api('GET', `/${id}/mensagens/${uid}/anexo?pasta=INBOX&parte=${msg.anexos[0].parte}`);
confere('arquivo pela conexão aberta, e a leitura seguinte continua certa', anexoVivo.d === '%PDF-teste' && (await total()) === naEntrada, anexoVivo.d);
confere('erro da ponte não derruba a conexão', (await api('GET', `/${id}/mensagens?pasta=Nada`)).s === 404 && (await total()) === naEntrada && viva.conexoes.length === 1);
viva.conexoes.at(-1).end();
confere('conexão que caiu é refeita sozinha', (await total()) === naEntrada && viva.conexoes.length === 2, viva.conexoes.length);
viva.mudas.add(viva.conexoes.at(-1));
const relogio = Date.now;
Date.now = () => relogio() + 60e3;
const t0 = relogio();
const depois = await Promise.all([total(), total()]);
confere('conexão congelada é trocada em até 3 segundos', depois.every((t) => t === naEntrada) && viva.conexoes.length === 3 && relogio() - t0 < 3000, [depois, viva.conexoes.length, relogio() - t0]);
Date.now = relogio;
const jaSairam = fs.readdirSync(saiu).filter((n) => n.endsWith('.eml')).length;
viva.cairApos = 'sim';
const cortado = await api('POST', `/${id}/enviar`, { para: 'uma@exemplo.com', assunto: 'Uma vez', texto: 'a' });
viva.cairApos = '';
confere('envio que perde a resposta não sai duas vezes', cortado.s === 502 && fs.readdirSync(saiu).filter((n) => n.endsWith('.eml')).length === jaSairam + 1, cortado);

console.log(`\n${ok} ok, ${falhas} falha(s)`);
srv.close(); sshd.close(); servidorVivo.close();
fs.rmSync(tmp, { recursive: true });
process.exit(falhas ? 1 : 0);

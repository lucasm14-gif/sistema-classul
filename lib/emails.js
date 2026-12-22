// Caixa de e-mails da Classul (@classul.com.br) dentro do sistema.
//
// Lê por IMAP e envia por SMTP direto no servidor da hospedagem. As mensagens NÃO são
// copiadas para o banco: aqui ficam só o endereço, a assinatura e a senha da caixa,
// criptografada (AES-256-GCM) com o segredo do servidor, como o certificado das Notas.
//
// Nada é apagado de vez: "excluir" move para a Lixeira do próprio e-mail.
import crypto from 'crypto';
import { pipeline } from 'stream/promises';
import { ImapFlow } from 'imapflow';
import nodemailer from 'nodemailer';
import MailComposer from 'nodemailer/lib/mail-composer';
import { q, ensureSchema } from './db.js';

// Endereço fixo: a tela nunca escolhe o servidor, então a senha só pode ir para ele.
let servidor = {
  dominio: 'classul.com.br',
  imap: { host: 'mail.classul.com.br', port: 993, secure: true },
  smtp: { host: 'mail.classul.com.br', port: 465, secure: true }
};
export function _setServidorParaTestes(s) {
  servidor = { ...servidor, ...s };
}

const POR_PAGINA = 40;
const LIMITE_ANEXOS = 3 * 1024 * 1024; // a Vercel recebe até 4,5 MB por pedido, e base64 aumenta 1/3
const LIMITE_ENCAMINHAR = 20 * 1024 * 1024;
const LIMITE_TEXTO = 1024 * 1024;
const LIMITE_IMAGENS = 2 * 1024 * 1024;

export class EmailError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// ---------- Contas ----------

const keyFor = () =>
  crypto.createHash('sha256').update(`${process.env.APP_SECRET || process.env.API_TOKEN || 'classul'}:email-conta`).digest();

export function cifrar(texto) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', keyFor(), iv);
  const dados = Buffer.concat([c.update(String(texto), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), dados].map((b) => b.toString('base64')).join('.');
}

function decifrar(blob) {
  try {
    const [iv, tag, dados] = String(blob).split('.').map((s) => Buffer.from(s, 'base64'));
    const d = crypto.createDecipheriv('aes-256-gcm', keyFor(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(dados), d.final()]).toString('utf8');
  } catch {
    throw new EmailError('A senha guardada desta caixa não abre mais. Informe a senha de novo.', 409);
  }
}

let esquema;
function ensureEmailSchema() {
  esquema ||= ensureSchema()
    .then(() =>
      q(`CREATE TABLE IF NOT EXISTS email_accounts (
        id SERIAL PRIMARY KEY,
        address TEXT NOT NULL UNIQUE,
        name TEXT,
        signature TEXT,
        secret TEXT NOT NULL,
        created_by TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`)
    )
    .catch((err) => {
      esquema = null;
      throw err;
    });
  return esquema;
}

// Nunca devolve a senha, nem cifrada.
const publica = (c) => ({ id: c.id, endereco: c.address, nome: c.name || '', assinatura: c.signature || '' });

async function conta(id) {
  await ensureEmailSchema();
  const { rows } = await q('SELECT * FROM email_accounts WHERE id = $1', [Number(id) || 0]);
  if (!rows[0]) throw new EmailError('Caixa de e-mail não encontrada.', 404);
  return { ...rows[0], senha: decifrar(rows[0].secret) };
}

// ---------- Conexão ----------

function traduzir(err) {
  if (err instanceof EmailError) return err;
  if (err?.authenticationFailed || err?.code === 'EAUTH') {
    return new EmailError('O servidor de e-mail recusou o endereço ou a senha. Confira a senha da caixa.', 409);
  }
  if (err?.responseCode >= 500 && err?.command === 'RCPT TO') {
    return new EmailError(`O servidor recusou o destinatário: ${(err.rejected || []).join(', ')}`, 422);
  }
  console.error('email:', err?.code || '', err?.responseText || err?.message);
  return new EmailError('O servidor de e-mail não respondeu agora. Tente de novo em instantes.', 502);
}

async function abrir({ address, senha }) {
  const cliente = new ImapFlow({
    ...servidor.imap,
    auth: { user: address, pass: senha },
    logger: false,
    disableAutoIdle: true,
    connectionTimeout: 12000,
    greetingTimeout: 12000,
    socketTimeout: 40000
  });
  cliente.on('error', () => {}); // queda de conexão chega também como erro da chamada em curso
  await cliente.connect();
  return cliente;
}

// Uma conexão por pedido: função serverless congela entre chamadas e deixaria a
// conexão morta para a próxima. A tela guarda as listas para não pedir à toa.
async function comCaixa(id, fn) {
  const c = await conta(id);
  let cliente;
  try {
    cliente = await abrir(c);
    return await fn(cliente, c);
  } catch (err) {
    throw traduzir(err);
  } finally {
    if (cliente) await cliente.logout().catch(() => cliente.close());
  }
}

async function naPasta(cliente, pasta, readOnly, fn) {
  let trava;
  try {
    trava = await cliente.getMailboxLock(String(pasta || 'INBOX'), { readOnly });
  } catch (err) {
    if (err?.mailboxMissing || err?.responseStatus === 'NO') throw new EmailError('Pasta não encontrada.', 404);
    throw err;
  }
  try {
    return await fn();
  } finally {
    trava.release();
  }
}

// ---------- Pastas ----------

const PAPEIS = { '\\Inbox': 'entrada', '\\Sent': 'enviados', '\\Drafts': 'rascunhos', '\\Junk': 'spam', '\\Trash': 'lixeira', '\\Archive': 'arquivo' };
const NOMES = { entrada: 'Entrada', enviados: 'Enviados', rascunhos: 'Rascunhos', spam: 'Spam', lixeira: 'Lixeira', arquivo: 'Arquivo' };
const ORDEM = ['entrada', 'enviados', 'rascunhos', 'arquivo', 'spam', 'lixeira'];

async function pastas(cliente, comContagem = false) {
  const lista = await cliente.list(comContagem ? { statusQuery: { unseen: true } } : {});
  return lista
    .filter((p) => !p.flags.has('\\Noselect') && !p.flags.has('\\NonExistent'))
    .map((p) => {
      const papel = p.path.toUpperCase() === 'INBOX' ? 'entrada' : PAPEIS[p.specialUse] || null;
      return { caminho: p.path, papel, nome: NOMES[papel] || p.name, nao_lidas: p.status?.unseen || 0 };
    })
    .sort((a, b) => {
      const oa = a.papel ? ORDEM.indexOf(a.papel) : 99;
      const ob = b.papel ? ORDEM.indexOf(b.papel) : 99;
      return oa - ob || a.nome.localeCompare(b.nome, 'pt-BR');
    });
}

async function pastaDe(cliente, papel) {
  const p = (await pastas(cliente)).find((x) => x.papel === papel);
  if (p) return p.caminho;
  // conta nova pode não ter a pasta ainda; o cPanel usa este nome em inglês
  const nome = { lixeira: 'Trash', spam: 'Junk', enviados: 'Sent', arquivo: 'Archive' }[papel];
  const criada = await cliente.mailboxCreate(['INBOX', nome]);
  return criada.path;
}

// ---------- Leitura ----------

const pessoa = (a) => ({ nome: a.name || '', email: a.address || '' });
const pessoas = (lista) => (lista || []).filter((a) => a.address).map(pessoa);
const nomeAnexo = (n) => n.dispositionParameters?.filename || n.parameters?.name || '';

// Separa o que é corpo, imagem embutida (cid:) e anexo.
export function partes(raiz) {
  const r = { html: [], texto: [], embutidas: [], anexos: [] };
  const anda = (no, dentroDeRelated) => {
    if (no.childNodes?.length && no.type !== 'message/rfc822') {
      no.childNodes.forEach((f) => anda(f, dentroDeRelated || no.type === 'multipart/related'));
      return;
    }
    const parte = no.part || '1';
    const item = { parte, tipo: no.type, tamanho: no.size || 0, codificacao: no.encoding, nome: nomeAnexo(no), cid: no.id ? no.id.replace(/^<|>$/g, '') : '' };
    const solto = no.disposition === 'attachment' || Boolean(item.nome);
    if (no.type === 'text/html' && !solto) r.html.push(item);
    else if (no.type === 'text/plain' && !solto) r.texto.push(item);
    else if (item.cid && /^image\//.test(no.type) && dentroDeRelated) r.embutidas.push(item);
    else r.anexos.push({ ...item, nome: item.nome || (no.type === 'message/rfc822' ? 'mensagem.eml' : 'anexo') });
  };
  if (raiz) anda(raiz, false);
  return r;
}

const tamanhoReal = (p) => (p.codificacao === 'base64' ? Math.round((p.tamanho * 3) / 4.1) : p.tamanho);

function resumo(m) {
  const e = m.envelope || {};
  return {
    uid: m.uid,
    assunto: e.subject || '',
    de: pessoas(e.from)[0] || { nome: '', email: '' },
    para: pessoas(e.to),
    data: m.internalDate || e.date || null,
    lida: m.flags?.has('\\Seen') || false,
    respondida: m.flags?.has('\\Answered') || false,
    estrela: m.flags?.has('\\Flagged') || false,
    anexos: partes(m.bodyStructure).anexos.length
  };
}

async function listar(id, { pasta, pular = 0, busca = '' }) {
  return comCaixa(id, (cliente) =>
    naPasta(cliente, pasta, true, async () => {
      const campos = { uid: true, flags: true, envelope: true, internalDate: true, bodyStructure: true };
      const termo = String(busca).trim().slice(0, 100);
      const saida = [];
      let total;
      if (termo) {
        const achados = (await cliente.search({ or: [{ from: termo }, { to: termo }, { subject: termo }, { body: termo }] }, { uid: true })) || [];
        total = achados.length;
        const uids = achados.sort((a, b) => b - a).slice(pular, pular + POR_PAGINA);
        if (uids.length) for await (const m of cliente.fetch(uids, campos, { uid: true })) saida.push(resumo(m));
      } else {
        total = cliente.mailbox.exists;
        const fim = total - pular;
        if (fim > 0) for await (const m of cliente.fetch(`${Math.max(1, fim - POR_PAGINA + 1)}:${fim}`, campos)) saida.push(resumo(m));
      }
      saida.sort((a, b) => b.uid - a.uid);
      return { total, mensagens: saida };
    })
  );
}

async function baixar(cliente, uid, parte, limite) {
  const { content } = await cliente.download(String(uid), parte, { uid: true, maxBytes: limite });
  if (!content) return Buffer.alloc(0);
  const pedacos = [];
  for await (const p of content) pedacos.push(p);
  return Buffer.concat(pedacos);
}

async function carregar(cliente, uid, { imagens = true } = {}) {
  const numero = Number(uid);
  if (!Number.isInteger(numero) || numero <= 0) throw new EmailError('Mensagem não encontrada.', 404);
  const m = await cliente.fetchOne(String(numero), { uid: true, flags: true, envelope: true, internalDate: true, bodyStructure: true, headers: ['references'] }, { uid: true });
  if (!m) throw new EmailError('Esta mensagem não está mais nesta pasta.', 404);
  const p = partes(m.bodyStructure);
  const ler = async (lista) => {
    const textos = [];
    for (const x of lista) textos.push((await baixar(cliente, numero, x.parte, LIMITE_TEXTO)).toString('utf8'));
    return textos.join('\n');
  };
  let html = await ler(p.html);
  const texto = await ler(p.texto);
  const sobras = [];
  let gasto = 0;
  for (const img of p.embutidas) {
    const usada = html.includes(`cid:${img.cid}`);
    if (!usada) {
      sobras.push({ ...img, nome: img.nome || 'imagem' }); // ninguém aponta para ela: vira anexo
    } else if (imagens && /^image\/(png|jpe?g|gif|webp|bmp)$/.test(img.tipo) && gasto + tamanhoReal(img) <= LIMITE_IMAGENS) {
      gasto += tamanhoReal(img);
      const dados = await baixar(cliente, numero, img.parte, LIMITE_IMAGENS);
      html = html.split(`cid:${img.cid}`).join(`data:${img.tipo};base64,${dados.toString('base64')}`);
    } else if (imagens) {
      sobras.push({ ...img, nome: img.nome || 'imagem' });
    }
  }
  const e = m.envelope || {};
  return {
    ...resumo(m),
    cc: pessoas(e.cc),
    responder_a: pessoas(e.replyTo),
    message_id: e.messageId || '',
    referencias: (m.headers?.toString('utf8') || '').replace(/^references:/i, '').match(/<[^<>\s]+>/g) || [],
    html,
    texto,
    anexos: [...p.anexos, ...sobras].map((a) => ({ parte: a.parte, nome: a.nome, tipo: a.tipo, tamanho: tamanhoReal(a) }))
  };
}

async function ler(id, pasta, uid) {
  return comCaixa(id, (cliente) =>
    naPasta(cliente, pasta, false, async () => {
      const m = await carregar(cliente, uid);
      if (!m.lida) await cliente.messageFlagsAdd(String(m.uid), ['\\Seen'], { uid: true });
      const { referencias, message_id, ...tela } = m;
      return { ...tela, lida: true };
    })
  );
}

// ---------- Ações ----------

const MARCAS = { lida: ['Add', '\\Seen'], 'nao-lida': ['Remove', '\\Seen'], estrela: ['Add', '\\Flagged'], 'sem-estrela': ['Remove', '\\Flagged'] };

async function agir(id, { pasta, uids, acao }) {
  const lista = (Array.isArray(uids) ? uids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 200);
  if (!lista.length) throw new EmailError('Escolha pelo menos uma mensagem.');
  if (!MARCAS[acao] && !['entrada', 'lixeira', 'spam', 'arquivo'].includes(acao)) throw new EmailError('Ação desconhecida.');
  return comCaixa(id, async (cliente) => {
    const destino = MARCAS[acao] ? null : await pastaDe(cliente, acao);
    if (destino && destino === pasta) throw new EmailError('A mensagem já está nesta pasta.');
    return naPasta(cliente, pasta, false, async () => {
      const [modo, marca] = MARCAS[acao] || [];
      const ok = destino
        ? await cliente.messageMove(lista, destino, { uid: true })
        : await cliente[`messageFlags${modo}`](lista, [marca], { uid: true });
      if (!ok) throw new EmailError('O servidor de e-mail não aceitou a ação. Atualize a lista e tente de novo.', 409);
      return { ok: true };
    });
  });
}

// ---------- Envio ----------

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const emHtml = (t) => esc(t).replace(/\r?\n/g, '<br>\n');

export function textoDoHtml(html) {
  return String(html || '')
    .replace(/<(style|script|head|title)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function enderecos(valor, campo) {
  const lista = String(valor || '').split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
  return lista.map((s) => {
    const email = (s.match(/<([^<>]+)>\s*$/)?.[1] || s).trim();
    if (!/^[^\s@<>"(),:;]+@[^\s@<>"(),:;]+\.[^\s@<>"(),:;]+$/.test(email)) throw new EmailError(`Endereço inválido em "${campo}": ${s}`);
    return email;
  });
}

const quando = (d) => (d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '');
const assina = (p) => (p.nome ? `${p.nome} <${p.email}>` : p.email);

// Só o miolo do e-mail citado: um <html> dentro do outro quebra a mensagem.
const miolo = (html) =>
  String(html).replace(/<!doctype[^>]*>/gi, '').replace(/<(script|title)[\s\S]*?<\/\1>/gi, '').replace(/<\/?(html|head|body|meta|base|link)\b[^>]*>/gi, '');

function citacao(original, encaminhar) {
  const textoOriginal = original.texto.trim() || textoDoHtml(original.html);
  const htmlOriginal = original.html ? miolo(original.html) : emHtml(original.texto);
  if (encaminhar) {
    const linhas = [
      '---------- Mensagem encaminhada ----------',
      `De: ${assina(original.de)}`,
      `Data: ${quando(original.data)}`,
      `Assunto: ${original.assunto}`,
      `Para: ${original.para.map(assina).join(', ')}`
    ];
    return { texto: `\n\n${linhas.join('\n')}\n\n${textoOriginal}`, html: `<br><br><div>${linhas.map(esc).join('<br>\n')}<br><br>\n${htmlOriginal}</div>` };
  }
  const cabeca = `Em ${quando(original.data)}, ${assina(original.de)} escreveu:`;
  return {
    texto: `\n\n${cabeca}\n${textoOriginal.split('\n').map((l) => `> ${l}`).join('\n')}`,
    html: `<br><br><div>${esc(cabeca)}<blockquote style="margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex">${htmlOriginal}</blockquote></div>`
  };
}

function anexosDaTela(lista) {
  let soma = 0;
  return (Array.isArray(lista) ? lista : []).slice(0, 20).map((a) => {
    const content = Buffer.from(String(a?.base64 || ''), 'base64');
    soma += content.length;
    if (!content.length) throw new EmailError(`O anexo "${a?.nome || 'sem nome'}" está vazio.`);
    if (soma > LIMITE_ANEXOS) throw new EmailError('Os anexos passam de 3 MB. Mande um link do Drive ou envie em partes.', 413);
    return { filename: String(a.nome || 'anexo').slice(0, 200), contentType: a.tipo || undefined, content };
  });
}

async function enviar(id, b = {}) {
  const para = enderecos(b.para, 'Para');
  const cc = enderecos(b.cc, 'Cc');
  const cco = enderecos(b.cco, 'Cco');
  if (!para.length) throw new EmailError('Informe para quem vai o e-mail.');
  if (para.length + cc.length + cco.length > 50) throw new EmailError('São no máximo 50 destinatários por e-mail.');
  const anexos = anexosDaTela(b.anexos);
  const origem = b.origem?.uid ? b.origem : null;
  const encaminhar = origem?.modo === 'encaminhar';

  return comCaixa(id, async (cliente, c) => {
    let original = null;
    if (origem) {
      original = await naPasta(cliente, origem.pasta, true, async () => {
        const m = await carregar(cliente, origem.uid, { imagens: false });
        if (encaminhar) {
          if (m.anexos.reduce((s, a) => s + a.tamanho, 0) > LIMITE_ENCAMINHAR) throw new EmailError('Os anexos da mensagem original passam de 20 MB e não dá para encaminhar por aqui.', 413);
          for (const a of m.anexos) anexos.push({ filename: a.nome, contentType: a.tipo, content: await baixar(cliente, m.uid, a.parte, LIMITE_ENCAMINHAR) });
        }
        return m;
      });
    }
    const cit = original ? citacao(original, encaminhar) : { texto: '', html: '' };
    const corpo = String(b.texto || '').trimEnd() + (c.signature ? `\n\n${c.signature}` : '');
    const node = new MailComposer({
      from: { name: c.name || 'Classul', address: c.address },
      to: para,
      cc,
      bcc: cco,
      subject: String(b.assunto || '').replace(/[\r\n]+/g, ' ').slice(0, 300) || '(sem assunto)',
      text: corpo + cit.texto,
      html: `<div style="font-family:Arial,sans-serif;font-size:14px">${emHtml(corpo)}</div>${cit.html}`,
      attachments: anexos,
      ...(original?.message_id && !encaminhar
        ? { inReplyTo: original.message_id, references: [...new Set([...original.referencias.slice(-20), original.message_id])] }
        : {}),
      disableFileAccess: true,
      disableUrlAccess: true
    }).compile();
    const raw = await node.build(); // sem o Cco no cabeçalho

    const carteiro = nodemailer.createTransport({
      ...servidor.smtp,
      auth: { user: c.address, pass: c.senha },
      connectionTimeout: 12000,
      greetingTimeout: 12000,
      socketTimeout: 40000
    });
    let info;
    try {
      info = await carteiro.sendMail({ envelope: { from: c.address, to: [...para, ...cc, ...cco] }, raw });
    } finally {
      carteiro.close();
    }

    // Daqui em diante o e-mail JÁ SAIU: falha vira aviso, nunca erro, para ninguém enviar duas vezes.
    let aviso = info.rejected?.length ? `O servidor recusou: ${info.rejected.join(', ')}. Os outros receberam.` : '';
    try {
      node.keepBcc = true;
      await cliente.append(await pastaDe(cliente, 'enviados'), await node.build(), ['\\Seen']);
      if (original && !encaminhar) {
        await naPasta(cliente, origem.pasta, false, () => cliente.messageFlagsAdd(String(original.uid), ['\\Answered'], { uid: true }));
      }
    } catch (err) {
      console.error('email: enviado, mas sem cópia em Enviados:', err?.message);
      aviso ||= 'E-mail enviado, mas a cópia não entrou na pasta Enviados.';
    }
    return { ok: true, aviso };
  });
}

// ---------- Rotas ----------

export function registerEmailRoutes(app, { h, currentUser, exigirMestre }) {
  app.get('/api/emails/contas', h(async (req, res) => {
    await ensureEmailSchema();
    const { rows } = await q('SELECT id, address, name, signature FROM email_accounts ORDER BY address');
    res.json({ dominio: servidor.dominio, contas: rows.map(publica) });
  }));

  // Ligar, editar ou desligar uma caixa pede a senha geral, como os PINs da equipe.
  app.post('/api/emails/contas', h(async (req, res) => {
    exigirMestre(req);
    await ensureEmailSchema();
    const b = req.body || {};
    const usuario = String(b.endereco || '').trim().toLowerCase().replace(new RegExp(`@${servidor.dominio.replace(/\./g, '\\.')}$`), '');
    if (!/^[a-z0-9._+-]+$/.test(usuario)) throw new EmailError(`Use um endereço @${servidor.dominio}.`);
    if (!b.senha_email) throw new EmailError('Informe a senha da caixa de e-mail.');
    const address = `${usuario}@${servidor.dominio}`;
    try {
      const cliente = await abrir({ address, senha: String(b.senha_email) });
      await cliente.logout().catch(() => cliente.close());
    } catch (err) {
      throw traduzir(err);
    }
    const { rows } = await q(
      `INSERT INTO email_accounts (address, name, signature, secret, created_by) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (address) DO UPDATE SET secret = EXCLUDED.secret, name = EXCLUDED.name, signature = EXCLUDED.signature RETURNING *`,
      [address, String(b.nome || '').trim().slice(0, 80) || 'Classul', String(b.assinatura || '').trim().slice(0, 1000), cifrar(b.senha_email), currentUser(req)]
    );
    res.status(201).json(publica(rows[0]));
  }));

  app.put('/api/emails/contas/:id', h(async (req, res) => {
    exigirMestre(req);
    await ensureEmailSchema();
    const { rows } = await q('UPDATE email_accounts SET name = $1, signature = $2 WHERE id = $3 RETURNING *', [
      String(req.body?.nome || '').trim().slice(0, 80) || 'Classul',
      String(req.body?.assinatura || '').trim().slice(0, 1000),
      Number(req.params.id) || 0
    ]);
    if (!rows[0]) throw new EmailError('Caixa de e-mail não encontrada.', 404);
    res.json(publica(rows[0]));
  }));

  // Só desliga do sistema: a caixa e as mensagens continuam na hospedagem.
  app.post('/api/emails/contas/:id/desligar', h(async (req, res) => {
    exigirMestre(req);
    await ensureEmailSchema();
    await q('DELETE FROM email_accounts WHERE id = $1', [Number(req.params.id) || 0]);
    res.json({ ok: true });
  }));

  app.get('/api/emails/:id/pastas', h(async (req, res) => res.json(await comCaixa(req.params.id, (cliente) => pastas(cliente, true)))));
  app.get('/api/emails/:id/mensagens', h(async (req, res) => {
    const pular = Math.max(0, Math.floor(Number(req.query.pular)) || 0);
    res.json(await listar(req.params.id, { pasta: req.query.pasta, pular, busca: req.query.busca }));
  }));
  app.get('/api/emails/:id/mensagens/:uid', h(async (req, res) => res.json(await ler(req.params.id, req.query.pasta, req.params.uid))));

  app.get('/api/emails/:id/mensagens/:uid/anexo', h(async (req, res) => {
    const parte = String(req.query.parte || '');
    if (!/^\d+(\.\d+)*$/.test(parte) || !/^\d+$/.test(req.params.uid)) throw new EmailError('Anexo não encontrado.', 404);
    await comCaixa(req.params.id, (cliente) =>
      naPasta(cliente, req.query.pasta, true, async () => {
        const { content } = await cliente.download(req.params.uid, parte, { uid: true, decodeText: false });
        if (!content) throw new EmailError('Anexo não encontrado.', 404);
        // sempre como arquivo para baixar: um .html de anexo nunca abre dentro do sistema
        res.set({ 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
        await pipeline(content, res);
      })
    );
  }));

  app.post('/api/emails/:id/acoes', h(async (req, res) => res.json(await agir(req.params.id, req.body || {}))));
  app.post('/api/emails/:id/enviar', h(async (req, res) => res.json(await enviar(req.params.id, req.body))));
}

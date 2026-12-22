// Caixa de e-mails da Classul (@classul.com.br) dentro do sistema.
//
// Todas as caixas da hospedagem aparecem sozinhas, sem senha: o sistema entra por SSH com
// uma chave própria que só consegue rodar a ponte (tools/email/ponte.py, instalada no
// cPanel). A chave nasce aqui, fica cifrada no banco e nunca sai do servidor; só a parte
// pública é mostrada. As mensagens NÃO são copiadas para o banco.
//
// Nada é apagado de vez: "excluir" move para a Lixeira do próprio e-mail.
import crypto from 'crypto';
import { once } from 'events';
import ssh2 from 'ssh2';
import MailComposer from 'nodemailer/lib/mail-composer';
import { q, ensureSchema } from './db.js';
import { ASSINATURA_PADRAO, assinaturaHtml, logoAnexo } from './email-assinatura.js';

const DOMINIO = 'classul.com.br';
let HOSPEDAGEM = {
  host: DOMINIO,
  port: 22,
  username: 'classulc',
  // identidade do servidor: se mudar, o sistema se recusa a conectar
  chave: 'AAAAC3NzaC1lZDI1NTE5AAAAIHweKJmqmwQAR5+05vJow5d8h0ZOZOhds+8SMPCmp+LQ'
};

const LIMITE_ANEXOS = 3 * 1024 * 1024; // a Vercel recebe até 4,5 MB por pedido, e base64 aumenta 1/3
const LIMITE_RESPOSTA = 64 * 1024 * 1024;

export class EmailError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// ---------- Chave do sistema ----------

const keyFor = () =>
  crypto.createHash('sha256').update(`${process.env.APP_SECRET || process.env.API_TOKEN || 'classul'}:email-ponte`).digest();

function cifrar(texto) {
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
    throw new EmailError('A chave dos e-mails não abre mais. É preciso ligar a hospedagem de novo.', 409);
  }
}

let esquema;
function ensureEmailSchema() {
  esquema ||= ensureSchema()
    .then(async () => {
      await q('CREATE TABLE IF NOT EXISTS email_ponte (id INTEGER PRIMARY KEY, public_key TEXT NOT NULL, secret TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())');
      await q('CREATE TABLE IF NOT EXISTS email_perfis (caixa TEXT PRIMARY KEY, name TEXT, signature TEXT, hidden INTEGER NOT NULL DEFAULT 0, updated_by TEXT)');
    })
    .catch((err) => {
      esquema = null;
      throw err;
    });
  return esquema;
}

async function chaveDoSistema() {
  await ensureEmailSchema();
  const ler = async () => (await q('SELECT public_key, secret FROM email_ponte WHERE id = 1')).rows[0];
  let k = await ler();
  if (!k) {
    const nova = ssh2.utils.generateKeyPairSync('ed25519');
    // dois pedidos ao mesmo tempo: vale a primeira que entrou
    await q('INSERT INTO email_ponte (id, public_key, secret) VALUES (1, $1, $2) ON CONFLICT (id) DO NOTHING', [
      nova.public.trim().split(' ').slice(0, 2).join(' '),
      cifrar(nova.private)
    ]);
    k = await ler();
  }
  return k;
}

// ---------- Ponte ----------

function separarResposta(saida) {
  const fim = saida.indexOf(10);
  let r;
  try {
    r = JSON.parse(saida.subarray(0, fim).toString('utf8'));
  } catch {
    throw new EmailError('A hospedagem não respondeu como esperado. Tente de novo em instantes.', 502);
  }
  if (r.erro) {
    if (r.detalhe) console.error('email: ponte', r.detalhe);
    throw new EmailError(r.erro, r.status || 502);
  }
  return r.r?.bytes === undefined ? r.r : saida.subarray(fim + 1, fim + 1 + r.r.bytes);
}

// Abre uma conexão e devolve { pedir, fechar }. Uma por chamada da tela: função serverless
// congela entre pedidos e deixaria a conexão morta para o próximo.
async function conectarSsh() {
  const { secret } = await chaveDoSistema();
  const cliente = new ssh2.Client();
  await new Promise((ok, falha) => {
    cliente
      .on('ready', ok)
      .on('error', (err) => {
        console.error('email: ssh', err.level || '', err.message);
        falha(
          err.level === 'client-authentication'
            ? new EmailError('A hospedagem ainda não liberou a chave do sistema para os e-mails.', 503)
            : new EmailError('A hospedagem dos e-mails não respondeu agora. Tente de novo em instantes.', 502)
        );
      })
      .on('close', () => falha(new EmailError('A hospedagem fechou a conexão. Tente de novo em instantes.', 502)));
    cliente.connect({
      host: HOSPEDAGEM.host,
      port: HOSPEDAGEM.port,
      username: HOSPEDAGEM.username,
      privateKey: decifrar(secret),
      algorithms: { serverHostKey: ['ssh-ed25519'] },
      hostVerifier: (chave) => chave.toString('base64') === HOSPEDAGEM.chave,
      readyTimeout: 15000
    });
  });
  const pedir = (pedido) =>
    new Promise((ok, falha) => {
      const tempo = setTimeout(() => {
        cliente.end();
        falha(new EmailError('A hospedagem demorou demais para responder.', 504));
      }, 50000);
      const parar = (err) => {
        clearTimeout(tempo);
        falha(err);
      };
      cliente.exec('ponte', (err, canal) => {
        if (err) return parar(new EmailError('A hospedagem não aceitou o pedido. Tente de novo.', 502));
        const pedacos = [];
        let total = 0;
        canal.on('data', (d) => {
          total += d.length;
          if (total > LIMITE_RESPOSTA) return canal.close();
          pedacos.push(d);
        });
        canal.stderr.resume();
        canal.on('error', () => parar(new EmailError('A conexão com a hospedagem caiu. Tente de novo.', 502)));
        canal.on('close', () => {
          clearTimeout(tempo);
          try {
            ok(separarResposta(Buffer.concat(pedacos)));
          } catch (e) {
            falha(e);
          }
        });
        canal.end(`${JSON.stringify(pedido)}\n`);
      });
    });
  return { pedir, fechar: () => cliente.end() };
}

let conectar = conectarSsh;
export function _setPonteParaTestes(fn) {
  conectar = async () => ({ pedir: async (p) => separarResposta(await fn(`${JSON.stringify(p)}\n`)), fechar() {} });
}

export function _setHospedagemParaTestes(h) {
  HOSPEDAGEM = { ...HOSPEDAGEM, ...h };
  conectar = conectarSsh;
}

async function naPonte(fn) {
  const ponte = await conectar();
  try {
    return await fn(ponte.pedir);
  } finally {
    ponte.fechar();
  }
}

// ---------- Caixas ----------

let vistas = { em: 0, lista: [] }; // as caixas mudam raramente: 5 min de memória por servidor

async function caixas() {
  await ensureEmailSchema();
  if (Date.now() - vistas.em > 5 * 60e3 || !vistas.lista.length) {
    vistas = { em: Date.now(), lista: await naPonte((pedir) => pedir({ funcao: 'caixas' })) };
  }
  const { rows } = await q('SELECT caixa, name, signature, hidden FROM email_perfis');
  const perfis = new Map(rows.map((r) => [r.caixa, r]));
  return vistas.lista.map((c) => ({
    id: c,
    endereco: `${c}@${DOMINIO}`,
    nome: perfis.get(c)?.name || 'Classul',
    assinatura: perfis.get(c)?.signature || ASSINATURA_PADRAO,
    oculta: Boolean(perfis.get(c)?.hidden)
  }));
}

async function caixaDe(req) {
  const c = (await caixas()).find((x) => x.id === req.params.id && !x.oculta);
  if (!c) throw new EmailError('Caixa de e-mail não encontrada.', 404);
  return c;
}

const idMensagem = (v) => {
  const s = String(v || '');
  if (!/^[\w.,=+@-]{5,250}$/.test(s)) throw new EmailError('Mensagem não encontrada.', 404);
  return s;
};
const nomePasta = (v) => String(v || 'INBOX').slice(0, 200);

// ---------- Pastas ----------

const NOMES = { entrada: 'Entrada', enviados: 'Enviados', rascunhos: 'Rascunhos', arquivo: 'Arquivo', spam: 'Spam', lixeira: 'Lixeira' };
const ORDEM = Object.keys(NOMES);
const posicao = (p) => (p.papel ? ORDEM.indexOf(p.papel) : 99);
const arrumar = (lista) =>
  lista.map((p) => ({ ...p, nome: NOMES[p.papel] || p.nome })).sort((a, b) => posicao(a) - posicao(b) || a.nome.localeCompare(b.nome, 'pt-BR'));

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

async function enviar(c, b = {}) {
  const para = enderecos(b.para, 'Para');
  const cc = enderecos(b.cc, 'Cc');
  const cco = enderecos(b.cco, 'Cco');
  if (!para.length) throw new EmailError('Informe para quem vai o e-mail.');
  if (para.length + cc.length + cco.length > 50) throw new EmailError('São no máximo 50 destinatários por e-mail.');
  const anexos = anexosDaTela(b.anexos);
  const origem = b.origem?.uid ? b.origem : null;
  const encaminhar = origem?.modo === 'encaminhar';

  return naPonte(async (pedir) => {
    let original = null;
    if (origem) {
      original = await pedir({ funcao: 'ler', caixa: c.id, pasta: nomePasta(origem.pasta), uid: idMensagem(origem.uid), com_dados: encaminhar, marcar_lida: false });
      if (encaminhar) for (const a of original.anexos) anexos.push({ filename: a.nome, contentType: a.tipo, content: Buffer.from(a.base64, 'base64') });
    }
    const cit = original ? citacao(original, encaminhar) : { texto: '', html: '' };
    const corpo = String(b.texto || '').trimEnd();
    // Imagens da conversa citada voltam a ser anexos embutidos: o Gmail não mostra "data:".
    const citadas = new Map();
    const citHtml = cit.html.replace(/data:(image\/[a-z]+);base64,([A-Za-z0-9+/=]+)/g, (tudo, tipo, dados) => {
      if (!citadas.has(dados)) citadas.set(dados, { filename: `imagem${citadas.size + 1}.${tipo.split('/')[1]}`, contentType: tipo, cid: `citada${citadas.size + 1}.${Date.now()}@${DOMINIO}`, contentDisposition: 'inline', content: Buffer.from(dados, 'base64') });
      return `cid:${citadas.get(dados).cid}`;
    });
    const node = new MailComposer({
      from: { name: c.nome, address: c.endereco },
      to: para,
      cc,
      bcc: cco,
      subject: String(b.assunto || '').replace(/[\r\n]+/g, ' ').slice(0, 300) || '(sem assunto)',
      text: `${corpo}\n\n${c.assinatura}${cit.texto}`,
      html: `<div style="font-family:Arial,sans-serif;font-size:14px">${emHtml(corpo)}</div>${assinaturaHtml(c.assinatura)}${citHtml}`,
      attachments: [...anexos, logoAnexo(), ...citadas.values()],
      ...(original?.message_id && !encaminhar
        ? { inReplyTo: original.message_id, references: [...new Set([...original.referencias.slice(-20), original.message_id])] }
        : {}),
      disableFileAccess: true,
      disableUrlAccess: true
    }).compile();
    const raw = await node.build(); // sem o Cco no cabeçalho

    node.keepBcc = true; // a cópia em Enviados mostra o Cco
    const copia = await node.build();
    return pedir({
      funcao: 'enviar',
      caixa: c.id,
      para: [...new Set([...para, ...cc, ...cco])],
      raw: raw.toString('base64'),
      copia: copia.toString('base64'),
      responde: original && !encaminhar ? { pasta: nomePasta(origem.pasta), uid: original.uid } : null
    });
  });
}

// ---------- Rotas ----------

// Fica ANTES do login: a hospedagem precisa ler a chave pública para liberar o sistema.
// Chave pública não abre nada; a parte secreta não sai daqui.
export function registerEmailPublicRoutes(app) {
  registerEstado(app);
  app.get('/api/emails/chave-publica', async (req, res) => {
    try {
      res.type('text/plain').send((await chaveDoSistema()).public_key);
    } catch (err) {
      console.error('email: chave', err.message);
      res.status(500).json({ error: 'Não foi possível ler a chave agora.' });
    }
  });
}

// Só diz se a hospedagem está ligada e quantas caixas há. A resposta vale 1 min, para
// ninguém de fora conseguir abrir uma conexão a cada clique.
let estado = { em: 0, r: null };
function registerEstado(app) {
  app.get('/api/emails/estado', async (req, res) => {
    if (Date.now() - estado.em > 60e3) {
      estado = {
        em: Date.now(),
        r: naPonte((pedir) => pedir({ funcao: 'caixas' })).then((l) => ({ conectado: true, caixas: l.length }), (err) => ({ conectado: false, motivo: err instanceof EmailError ? err.message : 'erro interno' }))
      };
    }
    res.json(await estado.r);
  });
}

export function registerEmailRoutes(app, { h, currentUser, exigirMestre }) {
  app.get('/api/emails/contas', h(async (req, res) => res.json({ dominio: DOMINIO, contas: await caixas() })));

  // Nome, assinatura e se a caixa aparece: pede a senha geral, como os PINs da equipe.
  app.put('/api/emails/contas/:id', h(async (req, res) => {
    exigirMestre(req);
    const c = (await caixas()).find((x) => x.id === req.params.id);
    if (!c) throw new EmailError('Caixa de e-mail não encontrada.', 404);
    const b = req.body || {};
    await q(
      `INSERT INTO email_perfis (caixa, name, signature, hidden, updated_by) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (caixa) DO UPDATE SET name = EXCLUDED.name, signature = EXCLUDED.signature, hidden = EXCLUDED.hidden, updated_by = EXCLUDED.updated_by`,
      [c.id, String(b.nome || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 80) || 'Classul', String(b.assinatura || '').trim().slice(0, 1000), b.oculta ? 1 : 0, currentUser(req)]
    );
    res.json({ ok: true });
  }));

  app.get('/api/emails/:id/mensagens', h(async (req, res) => {
    const c = await caixaDe(req);
    const pular = Math.max(0, Math.floor(Number(req.query.pular)) || 0);
    const r = await naPonte((pedir) => pedir({ funcao: 'listar', caixa: c.id, pasta: nomePasta(req.query.pasta), pular, busca: String(req.query.busca || '') }));
    res.json({ ...r, pastas: arrumar(r.pastas) });
  }));

  app.get('/api/emails/:id/mensagens/:uid', h(async (req, res) => {
    const c = await caixaDe(req);
    const { message_id, referencias, ...m } = await naPonte((pedir) => pedir({ funcao: 'ler', caixa: c.id, pasta: nomePasta(req.query.pasta), uid: idMensagem(req.params.uid) }));
    res.json(m);
  }));

  app.get('/api/emails/:id/mensagens/:uid/anexo', h(async (req, res) => {
    const c = await caixaDe(req);
    const parte = String(req.query.parte || '');
    if (!/^\d{1,4}$/.test(parte)) throw new EmailError('Anexo não encontrado.', 404);
    const dados = await naPonte((pedir) => pedir({ funcao: 'anexo', caixa: c.id, pasta: nomePasta(req.query.pasta), uid: idMensagem(req.params.uid), parte }));
    // sempre como arquivo para baixar: um .html de anexo nunca abre dentro do sistema
    res.set({ 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
    // em pedaços: a Vercel limita a 4,5 MB a resposta mandada de uma vez só
    for (let i = 0; i < dados.length; i += 256 * 1024) {
      if (!res.write(dados.subarray(i, i + 256 * 1024))) await Promise.race([once(res, 'drain'), once(res, 'close')]);
      if (res.destroyed) return;
    }
    res.end();
  }));

  app.post('/api/emails/:id/acoes', h(async (req, res) => {
    const c = await caixaDe(req);
    const b = req.body || {};
    const uids = (Array.isArray(b.uids) ? b.uids : []).slice(0, 200).map(idMensagem);
    if (!uids.length) throw new EmailError('Escolha pelo menos uma mensagem.');
    res.json(await naPonte((pedir) => pedir({ funcao: 'agir', caixa: c.id, pasta: nomePasta(b.pasta), uids, acao: String(b.acao || '') })));
  }));

  app.post('/api/emails/:id/enviar', h(async (req, res) => res.json(await enviar(await caixaDe(req), req.body))));
}

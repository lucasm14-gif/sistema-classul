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
import { EmailError, criarLinha, separarResposta } from './email-linha.js';
import { serializeOrder } from './orders.js';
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

export { EmailError };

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

const linha = criarLinha(async () => ({ hospedagem: HOSPEDAGEM, privateKey: decifrar((await chaveDoSistema()).secret) }));
let ponte = linha.pedir; // (pedido, { escreve }) → resposta

export function _setPonteParaTestes(fn) {
  ponte = async (p) => separarResposta(await fn(`${JSON.stringify(p)}\n`));
}

export async function _setHospedagemParaTestes(h) {
  HOSPEDAGEM = { ...HOSPEDAGEM, ...h };
  await linha.largar();
  ponte = linha.pedir;
}

// ---------- Caixas ----------

// As caixas quase nunca mudam e os perfis só mudam por aqui: valem alguns minutos na memória.
let vistas = { em: 0, lista: [] };
let perfis = { em: 0, mapa: new Map() };

async function caixas() {
  const agora = Date.now();
  const [lista, mapa] = await Promise.all([
    agora - vistas.em < 10 * 60e3 && vistas.lista.length ? vistas.lista : ponte({ funcao: 'caixas' }),
    agora - perfis.em < 60e3
      ? perfis.mapa
      : ensureEmailSchema()
          .then(() => q('SELECT caixa, name, signature, hidden FROM email_perfis'))
          .then(({ rows }) => new Map(rows.map((r) => [r.caixa, r])))
  ]);
  if (lista !== vistas.lista) vistas = { em: agora, lista };
  if (mapa !== perfis.mapa) perfis = { em: agora, mapa };
  return lista.map((c) => ({
    id: c,
    endereco: `${c}@${DOMINIO}`,
    nome: mapa.get(c)?.name || 'Classul',
    assinatura: mapa.get(c)?.signature || ASSINATURA_PADRAO,
    oculta: Boolean(mapa.get(c)?.hidden)
  }));
}
const visiveis = async () => (await caixas()).filter((c) => !c.oculta).map((c) => c.id);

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

  let original = null;
  if (origem) {
    original = await ponte({ funcao: 'ler', caixa: c.id, pasta: nomePasta(origem.pasta), uid: idMensagem(origem.uid), com_dados: encaminhar, marcar_lida: false });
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
  return ponte(
    {
      funcao: 'enviar',
      caixa: c.id,
      para: [...new Set([...para, ...cc, ...cco])],
      raw: raw.toString('base64'),
      copia: copia.toString('base64'),
      responde: original && !encaminhar ? { pasta: nomePasta(origem.pasta), uid: original.uid } : null
    },
    { escreve: true }
  );
}

// ---------- Quem é ----------

// O cadastro de clientes quase não tem e-mail; quem tem são as notas fiscais.
const semErro = (consulta) => consulta.then((r) => r.rows, () => []); // a tabela das notas pode não existir ainda

export async function pessoa(email, nome) {
  const e = String(email || '').trim().toLowerCase();
  const n = String(nome || '').trim().toLowerCase();
  if (!e.includes('@')) return null;
  await ensureSchema();
  const [nota] = await semErro(q('SELECT documento, nome, telefone, municipio, uf FROM nfe_clientes WHERE LOWER(email) = $1 ORDER BY id DESC LIMIT 1', [e]));
  const nomes = [...new Set([n, String(nota?.nome || '').toLowerCase()].filter((x) => x.includes(' ')))]; // só nome completo: "Maria" pode ser qualquer uma
  const [cliente] = await semErro(q('SELECT id, name, phone FROM clients WHERE LOWER(email) = $1 OR LOWER(name) = ANY($2::text[]) ORDER BY id ASC LIMIT 1', [e, nomes]));
  const [pedidos, notas] = await Promise.all([
    cliente || nomes.length
      ? semErro(q('SELECT * FROM orders WHERE client_id = $1 OR LOWER(customer_name) = ANY($2::text[]) ORDER BY id DESC LIMIT 20', [cliente?.id ?? 0, nomes]))
      : [],
    nota ? semErro(q("SELECT dh_emissao FROM nfe_notas WHERE cliente_doc = $1 AND ambiente = 1 AND situacao = 'autorizada' ORDER BY dh_emissao DESC", [nota.documento])) : []
  ]);
  if (!nota && !cliente && !pedidos.length) return null;
  return {
    nome: cliente?.name || nota?.nome || nome,
    telefone: cliente?.phone || nota?.telefone || '',
    cidade: [nota?.municipio, nota?.uf].filter(Boolean).join(' / '),
    pedidos: pedidos.slice(0, 4).map(serializeOrder),
    total_pedidos: pedidos.length,
    notas: notas.length,
    ultima_nota: notas[0]?.dh_emissao || null
  };
}

// Pedido criado a partir do e-mail: o cliente dele passa a ser reconhecido pelo endereço.
async function guardarEmail(orderId, email) {
  const [e] = enderecos(email, 'e-mail');
  if (!e) return;
  await q("UPDATE clients SET email = $1, updated_at = now() WHERE id = (SELECT client_id FROM orders WHERE id = $2) AND COALESCE(email, '') = ''", [e.toLowerCase(), Number(orderId) || 0]);
}

async function contatos() {
  await ensureSchema();
  const [doEmail, dasNotas, doCadastro] = await Promise.all([
    visiveis().then((l) => ponte({ funcao: 'contatos', caixas_: l })),
    semErro(q("SELECT DISTINCT LOWER(email) AS email, nome FROM nfe_clientes WHERE COALESCE(email, '') <> '' LIMIT 3000")),
    semErro(q("SELECT LOWER(email) AS email, name AS nome FROM clients WHERE COALESCE(email, '') <> ''"))
  ]);
  const juntos = new Map();
  for (const c of [...doCadastro, ...doEmail, ...dasNotas]) {
    if (!juntos.has(c.email)) juntos.set(c.email, { email: c.email, nome: c.nome || '' });
    else if (!juntos.get(c.email).nome) juntos.get(c.email).nome = c.nome || '';
  }
  return [...juntos.values()];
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
        r: ponte({ funcao: 'caixas' }).then((l) => ({ conectado: true, caixas: l.length }), (err) => ({ conectado: false, motivo: err instanceof EmailError ? err.message : 'erro interno' }))
      };
    }
    res.json(await estado.r);
  });
}

const paraTela = ({ message_id, referencias, ...m }) => m;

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
    perfis.em = 0;
    res.json({ ok: true });
  }));

  // Quantas não lidas chegaram depois da última visita: o número no menu.
  app.get('/api/emails/novos', h(async (req, res) => {
    const desde = Number(req.query.desde) || Date.now() / 1000 - 3 * 86400;
    res.json(await ponte({ funcao: 'novos', caixas_: await visiveis(), desde }));
  }));

  app.get('/api/emails/contatos', h(async (req, res) => res.json(await contatos())));
  app.get('/api/emails/pessoa', h(async (req, res) => res.json(await pessoa(req.query.email, req.query.nome))));
  app.post('/api/emails/pessoa', h(async (req, res) => {
    await guardarEmail(req.body?.order_id, req.body?.email);
    res.json({ ok: true });
  }));

  // Deixa prontas, sem marcar como lidas, as mensagens que devem ser abertas em seguida.
  app.post('/api/emails/previas', h(async (req, res) => {
    const pode = await visiveis();
    const alvos = (Array.isArray(req.body?.alvos) ? req.body.alvos : [])
      .slice(0, 12)
      .filter((a) => pode.includes(a?.caixa))
      .map((a) => [a.caixa, nomePasta(a.pasta), idMensagem(a.uid)]);
    res.json(alvos.length ? (await ponte({ funcao: 'ler_varias', alvos })).map(paraTela) : []);
  }));

  // "todas" junta a Entrada das caixas à mostra. Pasta "*" busca na caixa inteira.
  app.get('/api/emails/:id/mensagens', h(async (req, res) => {
    const caixa = req.params.id === 'todas' ? await visiveis() : (await caixaDe(req)).id;
    const pular = Math.max(0, Math.floor(Number(req.query.pular)) || 0);
    const r = await ponte({
      funcao: 'listar',
      caixa,
      pasta: nomePasta(req.query.pasta),
      pular,
      busca: String(req.query.busca || ''),
      filtro: String(req.query.filtro || ''),
      contar: req.query.contar ? await visiveis() : null
    });
    res.json({ ...r, pastas: r.pastas && arrumar(r.pastas) });
  }));

  app.get('/api/emails/:id/mensagens/:uid', h(async (req, res) => {
    const c = await caixaDe(req);
    res.json(paraTela(await ponte({ funcao: 'ler', caixa: c.id, pasta: nomePasta(req.query.pasta), uid: idMensagem(req.params.uid) })));
  }));

  app.get('/api/emails/:id/mensagens/:uid/anexo', h(async (req, res) => {
    const c = await caixaDe(req);
    const parte = String(req.query.parte || '');
    if (!/^\d{1,4}$/.test(parte)) throw new EmailError('Anexo não encontrado.', 404);
    const dados = await ponte({ funcao: 'anexo', caixa: c.id, pasta: nomePasta(req.query.pasta), uid: idMensagem(req.params.uid), parte });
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
    const uids = b.uids === '*' ? '*' : (Array.isArray(b.uids) ? b.uids : []).slice(0, 200).map(idMensagem);
    if (!uids.length) throw new EmailError('Escolha pelo menos uma mensagem.');
    const acao = String(b.acao || '');
    if (acao === 'mover' && !b.destino) throw new EmailError('Escolha a pasta de destino.');
    res.json(await ponte({ funcao: 'agir', caixa: c.id, pasta: nomePasta(b.pasta), uids, acao, destino: acao === 'mover' ? nomePasta(b.destino) : null }, { escreve: true }));
  }));

  app.post('/api/emails/:id/enviar', h(async (req, res) => res.json(await enviar(await caixaDe(req), req.body))));
}

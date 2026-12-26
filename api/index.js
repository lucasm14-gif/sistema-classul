import express from 'express';
import cors from 'cors';
import crypto from 'crypto';
import { q, STATUSES, getSettings, setSettings, ensureSchema } from '../lib/db.js';
import {
  pluggyAuth,
  createConnectToken,
  getItem,
  buildFinanceSummary
} from '../lib/pluggy.js';
import {
  notifyStatus,
  sendText,
  fetchInstances,
  normalizePhone,
  phoneKey,
  formatOrderNumber
} from '../lib/whatsapp.js';
import {
  oauthState,
  buildAuthUrl,
  exchangeCode,
  createUploadSession,
  createUploadSessionInFolder,
  ensureOrderFolder,
  ensureInboxFolder,
  ensurePhotosFolder,
  downloadFile,
  getFileMeta,
  deleteFile
} from '../lib/google.js';
import {
  ORDER_FIELDS,
  PAYMENT_STATUSES,
  serializeOrder,
  getOrder,
  getClient,
  createOrder,
  updateOrderFields,
  moveOrderStatus,
  arquivarPedido,
  dayKeySP,
  OrderError
} from '../lib/orders.js';
import { historicoDoPedido, registrar } from '../lib/historico.js';
import { marcarVisto, novidades } from '../lib/novidades.js';
import { TOOLS, toolsFor, runTool, isPrivateTool, forwardIncomingToHermes } from '../lib/hermes.js';
import { resolverArquivo } from '../lib/hermes-acesso.js';
import { saveSnapshot, readSnapshot, checkSyncKey, newSyncKey, IdealError, addAction, cancelAction, pendingForPhone, ackActions } from '../lib/ideal.js';
import { notifyHermes, logHermes } from '../lib/hermes-events.js';
import * as testes from '../lib/testes.js';
import { handleWatchedMessage } from '../lib/watcher.js';
import { analyzeChat } from '../lib/analyst.js';
import { painel, serializeSuggestion } from '../lib/painel.js';
import { PLATE_TOKEN, PlateError, savePlate, getPlateByToken, getPlateById, listPlates, savePlatePhoto, handlePlateMessage, platePage } from '../lib/plates.js';
import { CASE_COLORS, PLATE_SIZES, PRODUCT_TYPES } from '../lib/default-content.js';
import { registerNfeRoutes, requireNfe } from '../lib/nfe/routes.js';
import { registerEmailRoutes, registerEmailPublicRoutes, EmailError } from '../lib/emails.js';
import { registerMimakiRoutes } from '../lib/mimaki.js';
import * as agentes from '../lib/agentes.js';
import * as login from '../lib/login.js';
import { ensureNfeSchema, listarProdutos } from '../lib/nfe/service.js';
import { study } from '../lib/study.js';
import * as studyHub from '../lib/studyHub.js';
import { analyzeConversation, checkTask, renderQuotePdf, normalizeQuote, quoteFileName, QuoteError, QUOTE_DEFAULTS } from '../lib/quotes.js';

const app = express();
app.use(cors());
// A placa montada no site traz imagem e vetor: precisa de limite próprio, antes do parser geral.
// Público de propósito (a landing page não tem login); as travas ficam em lib/plates.js.
app.post('/api/plates', express.json({ limit: '4500kb' }), async (req, res) => {
  try {
    await ensureSchema();
    res.status(201).json(await savePlate(req));
  } catch (err) {
    if (!(err instanceof PlateError)) console.error('placa:', err);
    res.status(err instanceof PlateError ? err.status : 502).json({ error: err instanceof PlateError ? err.message : 'Não foi possível salvar a placa.' });
  }
});
// O corpo da foto realista é maior que o limite geral; o login é conferido mais abaixo, como nas outras rotas.
app.use((req, res, next) => (req.method === 'POST' && /^\/api\/plates\/\d+\/foto$/.test(req.path) ? express.json({ limit: '3mb' })(req, res, next) : next()));
// Aba Notas: o certificado (.pfx) e os lotes de importação do C&K passam do limite geral.
app.use((req, res, next) => (req.method === 'POST' && /^\/api\/nfe\/(certificado|importar|logo)$/.test(req.path) ? express.json({ limit: '4mb' })(req, res, next) : next()));
app.use((req, res, next) => (req.method === 'PUT' && req.path === '/api/ideal/snapshot' ? express.json({ limit: '4mb' })(req, res, next) : next()));
// Arte, vetor e foto chegam em base64 pelas ferramentas do Hermes (subir_arquivo, anexar_arquivo_pedido).
app.use((req, res, next) => (req.method === 'POST' && (req.path === '/api/hermes/call' || /^\/api\/testes\/\d+\/mensagens$/.test(req.path) || /^\/api\/agentes\/fichas\/[\w-]+\/entregar$/.test(req.path)) ? express.json({ limit: '4500kb' })(req, res, next) : next()));
// Caixa de e-mails: os anexos vão em base64.
app.use((req, res, next) => (req.method === 'POST' && /^\/api\/emails\/[^/]+\/enviar$/.test(req.path) ? express.json({ limit: '4500kb' })(req, res, next) : next()));
app.use(express.json());
// navigator.sendBeacon do site envia os leads como application/x-www-form-urlencoded.
app.use(express.urlencoded({ extended: false }));

registerEmailPublicRoutes(app);
app.get('/api/health', (req, res) => res.json({ ok: true, service: 'classul' }));

function baseUrl(req) {
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return `${proto}://${host}`;
}

// Callback do OAuth do Google — o navegador chega aqui redirecionado pelo Google,
// sem Bearer token; a validação é feita pelo parâmetro state.
app.get('/api/google/callback', async (req, res) => {
  const page = (title, body, ok) =>
    res.send(
      `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${title}</title></head>` +
        `<body style="font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:90vh;background:#12290e;color:#fff;text-align:center">` +
        `<div><h1 style="color:${ok ? '#82c953' : '#ee3b33'}">${title}</h1><p>${body}</p></div>` +
        (ok ? `<script>setTimeout(()=>{location.href='/'} ,2500)</script>` : '') +
        `</body></html>`
    );
  try {
    await ensureSchema();
    const { code, state, error } = req.query;
    if (error) return page('Conexão cancelada', String(error), false);
    if (state !== oauthState()) return page('Estado inválido', 'Tente conectar novamente pelo sistema.', false);
    const tokens = await exchangeCode(String(code), `${baseUrl(req)}/api/google/callback`);
    if (tokens.refresh_token) {
      await setSettings({ google_refresh_token: tokens.refresh_token });
    } else {
      const current = await getSettings();
      if (!current.google_refresh_token) {
        return page(
          'Quase lá',
          'O Google não devolveu o token de acesso permanente. Remova o acesso do app em myaccount.google.com/permissions e clique em Conectar de novo.',
          false
        );
      }
    }
    page('Google Drive conectado! ✅', 'Voltando para o sistema…', true);
  } catch (err) {
    page('Erro na conexão', err.message, false);
  }
});

// Webhook do bot — chamado pela Evolution API (sem Bearer). Protegido por secret na query.
// Sempre responde 200 rápido para a Evolution não re-tentar; o processamento é aguardado
// mas erros internos não viram erro HTTP.
app.all('/api/bot/webhook', async (req, res) => {
  try {
    await ensureSchema();
    const settings = await getSettings();
    if (!settings.bot_webhook_secret || req.query.secret !== settings.bot_webhook_secret) {
      return res.status(200).json({ ignored: 'secret inválido' });
    }
    const event = (req.body?.event || '').toLowerCase().replace(/_/g, '.');
    if (req.method !== 'POST' || !event.includes('messages.upsert')) {
      return res.status(200).json({ ignored: 'evento ignorado', event });
    }
    // Quem atende: o atendente novo (Hermes na VPS) ou ninguém. O bot antigo deste
    // sistema foi removido em 24/11/2026; 'interno' gravado no banco vale como desligado.
    const atendimento =
      settings.bot_engine === 'hermes'
        ? forwardIncomingToHermes(req.body)
        : Promise.resolve({ ignored: 'pré-atendimento desligado' });

    // Observador e atendimento são independentes: um só escuta, o outro responde.
    // Um erro em qualquer um deles não pode derrubar o webhook.
    const [watched, bot, plate] = await Promise.allSettled([
      handleWatchedMessage(req.body),
      atendimento,
      handlePlateMessage(req.body, baseUrl(req))
    ]);
    res.status(200).json({
      watcher: watched.status === 'fulfilled' ? watched.value : { error: watched.reason?.message },
      bot: bot.status === 'fulfilled' ? bot.value : { error: bot.reason?.message },
      plate: plate.status === 'fulfilled' ? plate.value : { error: plate.reason?.message }
    });
  } catch (err) {
    console.error('bot webhook:', err);
    res.status(200).json({ error: err.message });
  }
});

// ---------- Hermes (bot na VPS) ----------
// Ficam antes do Bearer do sistema de propósito: o Hermes entra com a chave
// própria dele, que pode ser trocada sem mexer no login de ninguém.

async function requireHermes(req, res) {
  await ensureSchema();
  const settings = await getSettings();
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : String(req.headers['x-hermes-token'] || '');
  // Duas chaves dão acesso às mesmas ferramentas: a do Hermes e a do Muse (agente
  // da Meta). Cada uma tem o próprio interruptor, e o registro diz quem chamou.
  if (token && settings.muse_token && token === settings.muse_token) {
    if (settings.muse_enabled !== '1') {
      res.status(403).json({ ok: false, error: 'A conexão com o Muse está desligada nas configurações do sistema.' });
      return null;
    }
    req.agente = 'muse';
    return settings;
  }
  if (!settings.hermes_token || token !== settings.hermes_token) {
    res.status(401).json({ ok: false, error: 'Chave do Hermes inválida ou ausente.' });
    return null;
  }
  if (settings.hermes_enabled !== '1') {
    res.status(403).json({ ok: false, error: 'A conexão com o Hermes está desligada nas configurações do sistema.' });
    return null;
  }
  req.agente = 'hermes';
  return settings;
}

// Registro de uma chamada que chegou: o que veio do Muse ganha o prefixo dele.
const logEntrada = (req, name, data) => logHermes('entrada', req.agente === 'muse' ? `Muse · ${name}` : name, data);

// Teste de vida: o Hermes chama para saber se a chave está valendo.
app.get('/api/hermes/ping', async (req, res) => {
  try {
    const settings = await requireHermes(req, res);
    if (!settings) return;
    res.json({ ok: true, sistema: 'Classul', agente: req.agente, ferramentas: TOOLS.length, pre_atendimento: settings.bot_engine === 'hermes' ? 'hermes' : 'off' });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Catálogo de ferramentas. ?format=openai ou ?format=anthropic devolve pronto
// para colar no SDK; sem format, vem o schema puro.
app.get('/api/hermes/tools', async (req, res) => {
  try {
    if (!(await requireHermes(req, res))) return;
    const tools = toolsFor(String(req.query.format || ''), { perfil: String(req.query.perfil || '') });
    res.json({ ok: true, total: tools.length, tools });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Executa uma ferramenta. Erros de regra voltam como ok:false (HTTP 200) para
// o laço de tool calling do Hermes poder mostrar o motivo ao modelo e seguir.
app.post('/api/hermes/call', async (req, res) => {
  try {
    if (!(await requireHermes(req, res))) return;
    const { tool, args } = req.body || {};
    if (!tool) return res.status(400).json({ ok: false, error: 'Informe o nome da ferramenta em "tool".' });
    // Ferramentas das áreas com PIN (finanças, notas) ficam no registro sem o
    // conteúdo: o registro aparece na aba Hermes, que não pede PIN.
    const privado = isPrivateTool(String(tool));
    try {
      const result = await runTool(String(tool), args || {});
      await logEntrada(req, tool, privado ? {} : { args, result });
      res.json({ ok: true, tool, result });
    } catch (err) {
      await logEntrada(req, tool, privado ? { ok: false, error: 'área com PIN (detalhe omitido)' } : { args, ok: false, error: err.message });
      res.json({ ok: false, tool, error: err.message });
    }
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Binário de um arquivo do sistema (nota em PDF/XML, anexo, recebido, placa), pela
// mesma "ref" que as ferramentas devolvem. É por aqui que o Hermes baixa arquivo grande.
app.get('/api/hermes/arquivo', async (req, res) => {
  try {
    if (!(await requireHermes(req, res))) return;
    const ref = String(req.query.ref || '');
    try {
      const f = await resolverArquivo(ref);
      await logEntrada(req, 'arquivo', {});
      res.setHeader('Content-Type', f.mime);
      res.setHeader('Content-Disposition', `attachment; filename="${f.nome.replace(/[^\w.\- ]/g, '_')}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(f.buffer);
    } catch (err) {
      await logEntrada(req, 'arquivo', { ok: false, error: 'arquivo não entregue (detalhe omitido)' });
      res.status(err.status || 404).json({ ok: false, error: err.message });
    }
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Registro de lead — chamado pelo site (classul.com.br) quando alguém clica num
// botão de WhatsApp. Público (sem Bearer), aceita JSON ou form-urlencoded (sendBeacon).
// Responde 204 rápido para não atrasar a saída do usuário para o WhatsApp.
app.post('/api/leads/track', async (req, res) => {
  try {
    const body = req.body || {};
    const clip = (v, n) => (v == null ? null : String(v).replace(/[\r\n\t]/g, ' ').trim().slice(0, n) || null);
    const page = clip(body.page, 120);
    const label = clip(body.label, 80);
    const referrer = clip(body.referrer || req.headers.referer, 200);
    const userAgent = clip(req.headers['user-agent'], 250);
    const utmSource = clip(body.utm_source, 60);
    const utmMedium = clip(body.utm_medium, 60);
    const utmCampaign = clip(body.utm_campaign, 80);
    await ensureSchema();
    await q(
      `INSERT INTO leads (page, label, referrer, user_agent, utm_source, utm_medium, utm_campaign)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [page, label, referrer, userAgent, utmSource, utmMedium, utmCampaign]
    );
    await notifyHermes('lead.novo', { pagina: page, botao: label, origem: utmSource, campanha: utmCampaign });
    res.status(204).end();
  } catch (err) {
    console.error('leads track:', err);
    // Nunca falha de forma barulhenta: o rastreamento não pode quebrar o site.
    res.status(204).end();
  }
});

// Imagem e página da placa: públicas pelo código longo do link, para a Evolution e o
// WhatsApp conseguirem buscar. O SVG e a logo original só saem com login, mais abaixo.
app.get('/api/plates/:token/image.jpg', async (req, res) => {
  try {
    if (!PLATE_TOKEN.test(req.params.token)) return res.status(404).end();
    await ensureSchema();
    const plate = await getPlateByToken(req.params.token);
    if (!plate) return res.status(404).end();
    const buffer = await downloadFile(plate.jpg_file_id);
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
    res.send(buffer);
  } catch (err) {
    console.error('imagem da placa:', err);
    res.status(502).end();
  }
});

app.get('/api/plates/:token/foto.jpg', async (req, res) => {
  try {
    if (!PLATE_TOKEN.test(req.params.token)) return res.status(404).end();
    await ensureSchema();
    const plate = await getPlateByToken(req.params.token);
    if (!plate?.foto_file_id) return res.status(404).end();
    const buffer = await downloadFile(plate.foto_file_id);
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
    res.send(buffer);
  } catch (err) {
    console.error('foto da placa:', err);
    res.status(502).end();
  }
});

app.get('/api/plates/:token', async (req, res, next) => {
  if (!PLATE_TOKEN.test(req.params.token)) return next();
  try {
    await ensureSchema();
    const plate = await getPlateByToken(req.params.token);
    if (!plate) return res.status(404).send('Placa não encontrada.');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'noindex');
    res.send(platePage(plate, baseUrl(req)));
  } catch (err) {
    console.error('página da placa:', err);
    res.status(500).send('Não foi possível abrir a placa.');
  }
});

// Foto da extensão — público de propósito: a extensão (e o bot, via Evolution)
// precisam baixar a imagem por URL simples. São fotos de catálogo, não sigilosas.
app.get('/api/photos/:id', async (req, res) => {
  try {
    await ensureSchema();
    const { rows } = await q('SELECT * FROM photos WHERE id = $1', [req.params.id]);
    const photo = rows[0];
    if (!photo) return res.status(404).json({ error: 'Foto não encontrada.' });
    const buffer = await downloadFile(photo.drive_file_id);
    res.setHeader('Content-Type', photo.mime_type || 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=86400');
    res.send(buffer);
  } catch (err) {
    console.error('foto:', err);
    res.status(502).json({ error: err.message });
  }
});

// O iPhone (app Ideal) fala com a chave própria, sem o login do sistema: envia o
// snapshot, busca o que foi feito na web e confirma o que aplicou.
const idealPhone = (fn) => async (req, res) => {
  try {
    if (!(await checkSyncKey(String(req.headers['x-ideal-key'] || '')))) return res.status(401).json({ error: 'Chave do Ideal inválida.' });
    res.json(await fn(req));
  } catch (err) {
    if (err instanceof IdealError || err instanceof QuoteError) return res.status(err.status).json({ error: err.message });
    console.error('ideal:', err);
    res.status(500).json({ error: err.message });
  }
};
app.put('/api/ideal/snapshot', idealPhone((req) => saveSnapshot(req.body)));
app.get('/api/ideal/actions/pending', idealPhone(() => pendingForPhone()));
app.post('/api/ideal/actions/ack', idealPhone((req) => ackActions(req.body?.results)));
// Aulas, questões e dúvidas da área Estudos do app (escritas pelo Hermes).
app.post('/api/ideal/study', idealPhone((req) => study(req.body)));

// Estudos guardados no sistema (a web do PC estuda aqui; o iPhone também, pela chave).
// O mesmo roteador atende o iPhone (/api/ideal/phone/study, chave) e a web
// (/api/ideal/study, senha do Ideal).
const studyRouter = express.Router();
const sr = (fn) => async (req, res) => {
  try {
    res.json(await fn(req));
  } catch (err) {
    if (err instanceof IdealError || err instanceof QuoteError) return res.status(err.status).json({ error: err.message });
    console.error('estudos:', err);
    res.status(500).json({ error: err.message });
  }
};
studyRouter.get('/state', sr(() => studyHub.studyState()));
studyRouter.get('/lesson/:id', sr((req) => studyHub.getLesson(req.params.id)));
studyRouter.post('/lesson/:id/generate', sr((req) => studyHub.generate(req.params.id, req.body?.what)));
studyRouter.post('/lesson/:id/answer', sr((req) => studyHub.answerQuiz(req.params.id, req.body)));
studyRouter.post('/lesson/:id/ask', sr((req) => studyHub.askLesson(req.params.id, req.body?.pergunta)));
studyRouter.post('/lesson/:id/image', sr((req) => studyHub.lessonImage(req.params.id, req.body)));
studyRouter.post('/lesson/:id/explain', sr((req) => studyHub.explainStep(req.params.id, req.body)));
studyRouter.post('/lesson/:id/complete', sr((req) => studyHub.completeLesson(req.params.id, req.body)));
studyRouter.post('/review', sr((req) => studyHub.reviewCard(req.body)));
studyRouter.get('/vocab', sr(() => studyHub.vocabCards()));
studyRouter.get('/errors', sr(() => studyHub.errorCards()));
studyRouter.post('/attempt', sr((req) => studyHub.recordAttempt(req.body)));
studyRouter.post('/explain', sr((req) => studyHub.explainQuestion(req.body)));
studyRouter.post('/essay', sr((req) => studyHub.gradeEssay(req.body)));
studyRouter.get('/essay/:id', sr((req) => studyHub.getEssay(req.params.id)));
studyRouter.post('/cards', sr((req) => studyHub.addCards(req.body)));
studyRouter.post('/errors/reason', sr((req) => studyHub.setErrorReason(req.body)));
studyRouter.post('/prefs', sr((req) => studyHub.savePrefs(req.body)));
studyRouter.post('/activity', sr((req) => studyHub.recordActivity(req.body)));
studyRouter.post('/talk', sr((req) => studyHub.talk(req.body)));
studyRouter.post('/tones', sr((req) => studyHub.recordTones(req.body)));
app.use('/api/ideal/phone/study', async (req, res, next) => {
  try {
    if (!(await checkSyncKey(String(req.headers['x-ideal-key'] || '')))) return res.status(401).json({ error: 'Chave do Ideal inválida.' });
    next();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}, studyRouter);

// Entrar com nome + PIN: devolve uma sessão só deste aparelho.
app.post('/api/login', async (req, res) => {
  try {
    await ensureSchema();
    res.json(await login.entrar({ ...req.body, aparelho: req.headers['user-agent'] }));
  } catch (err) {
    if (!err.status) console.error('login:', err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Não foi possível entrar agora.' });
  }
});

app.use('/api', async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!process.env.API_TOKEN) {
    return res.status(500).json({ error: 'API_TOKEN não configurado nas variáveis de ambiente do projeto.' });
  }
  req.mestre = login.ehSenhaGeral(token);
  if (!req.mestre && !token?.startsWith('cls_')) {
    return res.status(401).json({ error: 'Token inválido ou ausente.' });
  }
  try {
    await ensureSchema();
    if (!req.mestre) {
      req.funcionario = await login.sessao(token);
      if (!req.funcionario) return res.status(401).json({ error: 'Sessão encerrada. Entre de novo.' });
      // quem entrou com PIN assina com o próprio nome, seja qual for o cabeçalho enviado
      req.headers['x-classul-user'] = req.funcionario.nome;
    }
    next();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Nome do funcionário que está fazendo a ação (vem do header, salvo no dispositivo).
function currentUser(req) {
  const u = req.headers['x-classul-user'];
  return u ? String(u).trim().slice(0, 60) || null : null;
}

// Chave de uma conversa: telefone normalizado quando houver dígitos, senão o texto cru (ex: 'n_...').
function chatKey(param) {
  return normalizePhone(param) || String(param || '').trim().slice(0, 80);
}

// Handler async com tratamento de erro centralizado.
const h = (fn) => (req, res) =>
  Promise.resolve(fn(req, res)).catch((err) => {
    if (![OrderError, login.LoginError, EmailError].some((T) => err instanceof T)) console.error(err);
    if (!res.headersSent) res.status(err.status || 500).json({ error: err.message });
  });

// ---------- Pedidos ----------

app.get('/api/orders', h(async (req, res) => {
  const archived = req.query.archived === '1' ? 1 : 0;
  const { rows } = await q('SELECT * FROM orders WHERE archived = $1 ORDER BY created_at ASC, id ASC', [archived]);
  const { rows: counts } = await q('SELECT order_id, category, COUNT(*) AS n FROM attachments GROUP BY order_id, category');
  const countMap = new Map();
  const invoiceSet = new Set();
  for (const r of counts) {
    countMap.set(r.order_id, (countMap.get(r.order_id) || 0) + Number(r.n));
    if (r.category === 'nota_fiscal') invoiceSet.add(r.order_id);
  }
  res.json(
    rows.map((r) => ({
      ...serializeOrder(r),
      attachments_count: countMap.get(r.id) || 0,
      has_invoice: invoiceSet.has(r.id)
    }))
  );
}));

// Pedidos de um contato do WhatsApp (painel da extensão). Casa pelo telefone —
// ignorando o 55 e o nono dígito, que o WhatsApp às vezes omite — e, na falta
// dele, pelo nome da conversa. Um pedido com OUTRO telefone nunca entra só
// porque o nome bate (homônimos).
app.get('/api/contact-orders', h(async (req, res) => {
  let key = phoneKey(req.query.phone);
  const name = String(req.query.name || '').trim().toLowerCase();
  if (!key && !name) return res.status(400).json({ error: 'Informe o telefone ou o nome do contato.' });
  // outro computador já descobriu o número desta conversa
  let knownPhone = null;
  if (!key) {
    const { rows: known } = await q('SELECT phone FROM chat_contacts WHERE chat_name = $1', [name]);
    knownPhone = known[0]?.phone || null;
    key = phoneKey(knownPhone);
  }

  const conds = [];
  const params = [];
  if (key) {
    params.push(`%${key.slice(-8)}`);
    conds.push(`o.phone LIKE $${params.length}`, `c.phone LIKE $${params.length}`);
  }
  if (name) {
    params.push(name);
    conds.push(`LOWER(o.customer_name) = $${params.length}`, `LOWER(c.name) = $${params.length}`);
  }
  const { rows } = await q(
    `SELECT o.*, c.phone AS client_phone, c.name AS client_name
       FROM orders o LEFT JOIN clients c ON c.id = o.client_id
      WHERE ${conds.join(' OR ')}
      ORDER BY o.created_at DESC, o.id DESC LIMIT 60`,
    params
  );

  const orders = [];
  for (const r of rows) {
    // o telefone do próprio pedido manda; o do cliente só vale se o pedido não tiver
    const keys = [phoneKey(r.phone) || phoneKey(r.client_phone)].filter(Boolean);
    const byPhone = key && keys.includes(key);
    if (!byPhone && key && keys.length) continue; // mesmo nome, outra pessoa
    if (!byPhone && !(name && [r.customer_name, r.client_name].some((n) => (n || '').toLowerCase() === name))) continue;
    const { client_phone, client_name, ...order } = r;
    orders.push({ ...serializeOrder(order), matched_by: byPhone ? 'phone' : 'name' });
  }

  const ids = orders.map((o) => o.id);
  if (ids.length) {
    const { rows: counts } = await q(
      `SELECT order_id, category, COUNT(*) AS n FROM attachments
        WHERE order_id IN (${ids.map((_, i) => `$${i + 1}`).join(', ')}) GROUP BY order_id, category`,
      ids
    );
    for (const o of orders) {
      const mine = counts.filter((c) => c.order_id === o.id);
      o.attachments_count = mine.reduce((s, c) => s + Number(c.n), 0);
      o.has_invoice = mine.some((c) => c.category === 'nota_fiscal');
    }
  }

  const clientId = orders.find((o) => o.client_id)?.client_id;
  let client = clientId ? await getClient(clientId) : null;
  if (!client && key) {
    const { rows: cs } = await q('SELECT * FROM clients WHERE phone LIKE $1 ORDER BY id ASC', [`%${key.slice(-8)}`]);
    client = cs.find((c) => phoneKey(c.phone) === key) || null;
  }
  // Sem telefone na conversa: um cliente com exatamente esse nome entrega o
  // número (cadastrado em qualquer computador) e o painel passa a usar ele.
  if (!client && !key && name) {
    const { rows: cs } = await q('SELECT * FROM clients WHERE LOWER(name) = $1 ORDER BY id ASC LIMIT 2', [name]);
    if (cs.length === 1) client = cs[0];
  }

  // Em aberto primeiro, pela entrega mais próxima; depois entregues e arquivados (mais novos antes).
  const rank = (o) => (o.archived ? 3 : o.status === 'entregue' ? 2 : 1);
  orders.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (rank(a) === 1 ? (a.due_date || '9999').localeCompare(b.due_date || '9999') : 0) ||
      new Date(b.created_at) - new Date(a.created_at)
  );
  res.json({ client, orders, phone: knownPhone });
}));

// Etiquetas da lista de conversas: pedidos em aberto, só o necessário para
// casar com cada conversa (telefone e nomes) e mostrar a próxima entrega.
app.get('/api/order-flags', h(async (req, res) => {
  const { rows } = await q(
    `SELECT o.id, o.customer_name, o.phone, o.status, o.due_date, o.pickup_time, o.product,
            c.name AS client_name, c.phone AS client_phone
       FROM orders o LEFT JOIN clients c ON c.id = o.client_id
      WHERE o.archived = 0 AND o.status <> 'entregue'`
  );
  const { rows: contacts } = await q('SELECT chat_name, phone FROM chat_contacts');
  res.json({
    orders: rows.map((r) => ({
      id: r.id,
      order_number: formatOrderNumber(r.id),
      phone_key: phoneKey(r.phone) || phoneKey(r.client_phone),
      names: [...new Set([r.customer_name, r.client_name].filter(Boolean).map((n) => n.trim().toLowerCase()))],
      status: r.status,
      due_date: r.due_date,
      pickup_time: r.pickup_time,
      product: r.product
    })),
    contacts: Object.fromEntries(contacts.map((c) => [c.chat_name, phoneKey(c.phone)]).filter(([, k]) => k))
  });
}));

app.put('/api/chat-contacts', h(async (req, res) => {
  const name = String(req.body?.name || '').trim().toLowerCase().slice(0, 120);
  const phone = normalizePhone(req.body?.phone);
  if (!name || !phone || !phoneKey(phone)) return res.status(400).json({ error: 'Informe nome e telefone.' });
  await q(
    `INSERT INTO chat_contacts (chat_name, phone, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (chat_name) DO UPDATE SET phone = EXCLUDED.phone, updated_at = now()`,
    [name, phone]
  );
  res.json({ ok: true });
}));

app.get('/api/orders/:id', h(async (req, res) => {
  const order = await getOrder(req.params.id);
  if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });
  const { rows: messages } = await q(
    'SELECT * FROM message_log WHERE order_id = $1 ORDER BY created_at DESC, id DESC',
    [order.id]
  );
  const { rows: attachments } = await q(
    'SELECT * FROM attachments WHERE order_id = $1 ORDER BY created_at DESC, id DESC',
    [order.id]
  );
  const { rows: comments } = await q(
    'SELECT * FROM order_comments WHERE order_id = $1 ORDER BY created_at ASC, id ASC',
    [order.id]
  );
  res.json({ ...serializeOrder(order), messages, attachments, comments });
}));

app.post('/api/orders', h(async (req, res) => {
  const order = await createOrder(req.body || {}, currentUser(req));
  res.status(201).json(order);
}));

app.put('/api/orders/:id', h(async (req, res) => {
  const order = await getOrder(req.params.id);
  if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });
  res.json(await updateOrderFields(order, req.body || {}, currentUser(req)));
}));

// Mover no Kanban — dispara mensagem automática nas etapas configuradas.
app.patch('/api/orders/:id/status', h(async (req, res) => {
  const order = await getOrder(req.params.id);
  if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });
  res.json(await moveOrderStatus(order, req.body?.status, currentUser(req)));
}));

// Reenviar manualmente a mensagem de uma etapa.
app.post('/api/orders/:id/notify', h(async (req, res) => {
  const order = await getOrder(req.params.id);
  if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });
  const status = req.body?.status || order.status;
  const notification = await notifyStatus(order, status, { force: true });
  res.json({ order: serializeOrder(order), notification });
}));

app.patch('/api/orders/:id/archive', h(async (req, res) => {
  const order = await getOrder(req.params.id);
  if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });
  res.json(await arquivarPedido(order, Boolean(req.body?.archived), currentUser(req)));
}));

app.get('/api/orders/:id/historico', h(async (req, res) => {
  const order = await getOrder(req.params.id);
  if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });
  res.json(await historicoDoPedido(order));
}));

app.delete('/api/orders/:id', h(async (req, res) => {
  const order = await getOrder(req.params.id);
  if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });
  await q('DELETE FROM message_log WHERE order_id = $1', [order.id]);
  await q('DELETE FROM order_comments WHERE order_id = $1', [order.id]);
  await q('DELETE FROM attachments WHERE order_id = $1', [order.id]);
  await q('DELETE FROM order_events WHERE order_id = $1', [order.id]);
  await q('DELETE FROM orders WHERE id = $1', [order.id]);
  // fica só o registro de que ele existiu e de quem excluiu
  await registrar(order.id, 'excluido', currentUser(req), { cliente: order.customer_name });
  res.json({ ok: true });
}));

// ---------- Google Drive / Anexos ----------

app.get('/api/google/status', h(async (req, res) => {
  const s = await getSettings();
  res.json({
    configured: Boolean(s.google_client_id && s.google_client_secret),
    connected: Boolean(s.google_refresh_token),
    folder_id: s.google_folder_id || null
  });
}));

app.get('/api/google/auth-url', h(async (req, res) => {
  const s = await getSettings();
  if (!s.google_client_id || !s.google_client_secret) {
    return res.status(400).json({ error: 'Preencha o Client ID e o Client Secret do Google e salve antes de conectar.' });
  }
  res.json({ url: buildAuthUrl(s.google_client_id, `${baseUrl(req)}/api/google/callback`) });
}));

// Inicia o upload: cria a pasta do pedido (se preciso) e devolve a URL
// para o navegador mandar o arquivo direto ao Google Drive.
app.post('/api/orders/:id/attachments/session', h(async (req, res) => {
  const order = await getOrder(req.params.id);
  if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });
  const { name, mimeType, size, category } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Informe o nome do arquivo.' });
  // notas fiscais ganham prefixo no Drive para facilitar a organização
  const driveName = category === 'nota_fiscal' && !/^\[NF\]/i.test(name) ? `[NF] ${name}` : name;
  try {
    const uploadUrl = await createUploadSession(order, { name: driveName, mimeType, size }, req.headers.origin);
    res.json({ uploadUrl });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
}));

// Registra o arquivo depois que o navegador terminou o upload.
app.post('/api/orders/:id/attachments', h(async (req, res) => {
  const order = await getOrder(req.params.id);
  if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });
  const fileId = req.body?.file_id;
  if (!fileId) return res.status(400).json({ error: 'Informe o file_id do Drive.' });
  const category = req.body?.category === 'nota_fiscal' ? 'nota_fiscal' : 'arquivo';
  const meta = await getFileMeta(fileId);
  const { rows } = await q(
    `INSERT INTO attachments (order_id, drive_file_id, name, mime_type, size, web_view_link, category)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [
      order.id,
      meta.id,
      meta.name,
      meta.mimeType || null,
      meta.size ? Number(meta.size) : null,
      meta.webViewLink || null,
      category
    ]
  );
  await registrar(order.id, 'arquivo', currentUser(req), { anexo: rows[0].id, nome: rows[0].name, categoria: category });
  res.status(201).json(rows[0]);
}));

app.delete('/api/attachments/:id', h(async (req, res) => {
  const { rows } = await q('SELECT * FROM attachments WHERE id = $1', [req.params.id]);
  const attachment = rows[0];
  if (!attachment) return res.status(404).json({ error: 'Anexo não encontrado.' });
  try {
    await deleteFile(attachment.drive_file_id);
  } catch (err) {
    console.error('Falha ao excluir do Drive (removendo só o registro):', err.message);
  }
  await q('DELETE FROM attachments WHERE id = $1', [attachment.id]);
  await registrar(attachment.order_id, 'arquivo_excluido', currentUser(req), { nome: attachment.name });
  res.json({ ok: true });
}));

// ---------- Clientes ----------

const CLIENT_FIELDS = ['name', 'phone', 'email', 'company', 'notes'];

app.get('/api/clients', h(async (req, res) => {
  const search = String(req.query.search || '').trim().toLowerCase();
  const params = [];
  let where = '';
  if (search) {
    params.push(`%${search}%`);
    where = `WHERE LOWER(c.name) LIKE $1 OR c.phone LIKE $1 OR LOWER(COALESCE(c.company, '')) LIKE $1`;
  }
  const { rows } = await q(`SELECT c.* FROM clients c ${where} ORDER BY LOWER(c.name) ASC`, params);
  const { rows: counts } = await q(
    'SELECT client_id, COUNT(*) AS n FROM orders WHERE client_id IS NOT NULL GROUP BY client_id'
  );
  const countMap = new Map(counts.map((r) => [r.client_id, Number(r.n)]));
  res.json(rows.map((r) => ({ ...r, orders_count: countMap.get(r.id) || 0 })));
}));

app.get('/api/clients/:id', h(async (req, res) => {
  const client = await getClient(req.params.id);
  if (!client) return res.status(404).json({ error: 'Cliente não encontrado.' });
  const { rows: orders } = await q(
    'SELECT * FROM orders WHERE client_id = $1 ORDER BY created_at DESC, id DESC',
    [client.id]
  );
  res.json({ ...client, orders: orders.map(serializeOrder) });
}));

app.post('/api/clients', h(async (req, res) => {
  const data = req.body || {};
  if (!data.name || !String(data.name).trim()) {
    return res.status(400).json({ error: 'O nome do cliente é obrigatório.' });
  }
  const { rows } = await q(
    'INSERT INTO clients (name, phone, email, company, notes) VALUES ($1, $2, $3, $4, $5) RETURNING *',
    [
      String(data.name).trim(),
      normalizePhone(data.phone) || (data.phone ? String(data.phone) : null),
      data.email || null,
      data.company || null,
      data.notes || null
    ]
  );
  res.status(201).json(rows[0]);
}));

app.put('/api/clients/:id', h(async (req, res) => {
  const client = await getClient(req.params.id);
  if (!client) return res.status(404).json({ error: 'Cliente não encontrado.' });
  const data = req.body || {};
  const updates = {};
  for (const field of CLIENT_FIELDS) {
    if (field in data) updates[field] = data[field] === '' ? null : data[field];
  }
  if ('name' in updates && !updates.name) {
    return res.status(400).json({ error: 'O nome do cliente é obrigatório.' });
  }
  if ('phone' in updates && updates.phone) {
    updates.phone = normalizePhone(updates.phone) || String(updates.phone);
  }
  const fields = Object.keys(updates);
  if (fields.length) {
    const sets = fields.map((f, i) => `${f} = $${i + 1}`).join(', ');
    await q(`UPDATE clients SET ${sets}, updated_at = now() WHERE id = $${fields.length + 1}`, [
      ...Object.values(updates),
      client.id
    ]);
  }
  res.json(await getClient(client.id));
}));

app.delete('/api/clients/:id', h(async (req, res) => {
  const client = await getClient(req.params.id);
  if (!client) return res.status(404).json({ error: 'Cliente não encontrado.' });
  await q('UPDATE orders SET client_id = NULL WHERE client_id = $1', [client.id]);
  await q('DELETE FROM clients WHERE id = $1', [client.id]);
  res.json({ ok: true });
}));

// ---------- Leads do WhatsApp (cliques do site) ----------

// Dia local de São Paulo no formato YYYY-MM-DD.
// Nome amigável da página a partir do caminho (igual ao painel antigo).
function pageLabel(path) {
  const p = String(path || '').trim();
  if (!p || p === '/') return 'Página inicial';
  const clean = p.replace(/^\/+|\/+$/g, '');
  if (clean.startsWith('produto/')) {
    return 'Produto: ' + clean.slice(8).replace(/-/g, ' ');
  }
  return clean;
}

// Origem do lead: UTM quando houver (com campanha), senão o domínio de onde
// veio (referrer), senão "Direto".
function leadSource(row) {
  const source = String(row.utm_source || '').trim();
  if (source) {
    const campaign = String(row.utm_campaign || '').trim();
    return campaign ? `${source} · ${campaign}` : source;
  }
  const ref = String(row.referrer || '').trim();
  if (ref) {
    try {
      const host = new URL(ref).hostname.replace(/^www\./, '');
      if (host && !host.includes('classul')) return host;
    } catch {
      /* referrer malformado — cai para "Direto" */
    }
  }
  return 'Direto';
}

app.get('/api/leads', h(async (req, res) => {
  const { rows: totalRows } = await q('SELECT COUNT(*)::int AS n FROM leads');
  const total = totalRows[0]?.n || 0;

  // Só os últimos 30 dias alimentam gráfico, páginas, origens e recentes.
  const { rows } = await q(
    `SELECT page, label, referrer, utm_source, utm_medium, utm_campaign, created_at
     FROM leads WHERE created_at >= now() - interval '30 days' ORDER BY created_at DESC, id DESC`
  );

  // Série dos últimos 30 dias (dias sem clique = 0).
  const series = [];
  const seriesMap = new Map();
  const today = dayKeySP(new Date());
  for (let i = 29; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = dayKeySP(d);
    const bucket = { day: key, count: 0 };
    series.push(bucket);
    seriesMap.set(key, bucket);
  }

  const byPage = new Map();
  const bySource = new Map();
  const recent = [];
  for (const r of rows) {
    const key = dayKeySP(r.created_at);
    const bucket = seriesMap.get(key);
    if (bucket) bucket.count += 1;
    const pkey = r.page || '/';
    byPage.set(pkey, (byPage.get(pkey) || 0) + 1);
    const source = leadSource(r);
    bySource.set(source, (bySource.get(source) || 0) + 1);
    if (recent.length < 20) {
      recent.push({
        created_at: r.created_at,
        page: pkey,
        page_label: pageLabel(pkey),
        label: r.label,
        source
      });
    }
  }

  const last7 = series.slice(-7).reduce((sum, s) => sum + s.count, 0);
  const last30 = series.reduce((sum, s) => sum + s.count, 0);
  const todayCount = seriesMap.get(today)?.count || 0;

  const topPages = [...byPage.entries()]
    .map(([page, count]) => ({ page, page_label: pageLabel(page), count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const topSources = [...bySource.entries()]
    .map(([source, count]) => ({ source, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  res.json({
    total,
    today: todayCount,
    last7,
    last30,
    series,
    top_pages: topPages,
    top_sources: topSources,
    recent
  });
}));

// ---------- Funcionários e acesso ----------

// Mexer no acesso dos outros exige a senha geral: ou a pessoa entrou com ela, ou a digita na hora.
function exigirMestre(req) {
  if (!req.mestre && !login.ehSenhaGeral(req.body?.senha)) throw new login.LoginError('Senha geral incorreta.', 403);
}

app.get('/api/login/eu', h(async (req, res) => {
  res.json({ mestre: req.mestre, id: req.funcionario?.id || null, nome: req.funcionario?.nome || null });
}));

app.post('/api/login/sair', h(async (req, res) => {
  if (req.funcionario) await login.sair(req.headers.authorization.slice(7));
  res.json({ ok: true });
}));

app.put('/api/employees/:id/pin', h(async (req, res) => {
  exigirMestre(req);
  await login.definirPin(req.params.id, req.body?.pin);
  res.json({ ok: true });
}));

app.delete('/api/employees/:id/pin', h(async (req, res) => {
  exigirMestre(req);
  await login.removerAcesso(req.params.id);
  res.json({ ok: true });
}));

app.get('/api/employees', h(async (req, res) => {
  res.json(await login.funcionarios());
}));

app.post('/api/employees', h(async (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Informe o nome do funcionário.' });
  const color = req.body?.color || null;
  // reativa se já existir com o mesmo nome (case-insensitive)
  const { rows: exist } = await q('SELECT id, name, color, active, created_at FROM employees WHERE LOWER(name) = LOWER($1) LIMIT 1', [name]);
  if (exist.length) {
    await q('UPDATE employees SET active = 1, color = COALESCE($2, color) WHERE id = $1', [exist[0].id, color]);
    return res.status(200).json({ ...exist[0], active: 1, color: color || exist[0].color });
  }
  const { rows } = await q('INSERT INTO employees (name, color) VALUES ($1, $2) RETURNING id, name, color, active, created_at', [name, color]);
  res.status(201).json(rows[0]);
}));

app.delete('/api/employees/:id', h(async (req, res) => {
  exigirMestre(req);
  await q('UPDATE employees SET active = 0 WHERE id = $1', [req.params.id]);
  await login.removerAcesso(req.params.id);
  res.json({ ok: true });
}));

// ---------- Comentários do pedido ----------

app.post('/api/orders/:id/comments', h(async (req, res) => {
  const order = await getOrder(req.params.id);
  if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });
  const body = String(req.body?.body || '').trim();
  if (!body) return res.status(400).json({ error: 'Escreva um comentário.' });
  const author = currentUser(req) || req.body?.author || null;
  const { rows } = await q(
    'INSERT INTO order_comments (order_id, author, body) VALUES ($1, $2, $3) RETURNING *',
    [order.id, author, body]
  );
  res.status(201).json(rows[0]);
}));

app.delete('/api/comments/:id', h(async (req, res) => {
  await q('DELETE FROM order_comments WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

// ---------- Etiquetas de conversa do WhatsApp (compartilhadas) ----------

app.get('/api/chats', h(async (req, res) => {
  const { rows } = await q('SELECT * FROM chat_assignments ORDER BY updated_at DESC');
  res.json(rows);
}));

app.get('/api/chats/:phone', h(async (req, res) => {
  const phone = chatKey(req.params.phone);
  const { rows } = await q('SELECT * FROM chat_assignments WHERE phone = $1', [phone]);
  res.json(rows[0] || { phone, employee: null, status: null, note: null, chat_name: null });
}));

app.put('/api/chats/:phone', h(async (req, res) => {
  const phone = chatKey(req.params.phone);
  if (!phone) return res.status(400).json({ error: 'Conversa inválida.' });
  const employee = req.body?.employee ? String(req.body.employee).slice(0, 60) : null;
  const status = req.body?.status ? String(req.body.status).slice(0, 40) : null;
  const note = req.body?.note ? String(req.body.note).slice(0, 200) : null;
  const chatName = req.body?.name ? String(req.body.name).slice(0, 120) : null;
  const { rows } = await q(
    `INSERT INTO chat_assignments (phone, employee, status, note, chat_name, updated_at)
     VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (phone) DO UPDATE SET employee = EXCLUDED.employee, status = EXCLUDED.status,
       note = EXCLUDED.note, chat_name = COALESCE(EXCLUDED.chat_name, chat_assignments.chat_name), updated_at = now()
     RETURNING *`,
    [phone, employee, status, note, chatName]
  );
  res.json(rows[0]);
}));

app.delete('/api/chats/:phone', h(async (req, res) => {
  const phone = chatKey(req.params.phone);
  await q('DELETE FROM chat_assignments WHERE phone = $1', [phone]);
  res.json({ ok: true });
}));

// ---------- Atendente no WhatsApp (conexão com a Evolution) ----------

app.get('/api/bot/status', h(async (req, res) => {
  const s = await getSettings();
  res.json({
    engine: s.bot_engine === 'hermes' ? 'hermes' : 'off',
    test_number: s.bot_test_number || '',
    webhook_url: `${baseUrl(req)}/api/bot/webhook?secret=${s.bot_webhook_secret}`
  });
}));

// Configura o webhook na Evolution API apontando para o nosso endpoint do bot.
app.post('/api/bot/setup-webhook', h(async (req, res) => {
  const s = await getSettings();
  if (!s.evolution_url || !s.evolution_apikey || !s.evolution_instance) {
    return res.status(400).json({ error: 'Configure a Evolution API (URL, chave e instância) antes.' });
  }
  const base = s.evolution_url.replace(/\/+$/, '');
  const instance = encodeURIComponent(s.evolution_instance);
  const url = `${baseUrl(req)}/api/bot/webhook?secret=${s.bot_webhook_secret}`;
  const headers = { 'Content-Type': 'application/json', apikey: s.evolution_apikey };
  const events = ['MESSAGES_UPSERT'];

  // Formato Evolution v2 (objeto webhook aninhado); fallback para o formato antigo.
  let resp = await fetch(`${base}/webhook/set/${instance}`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ webhook: { enabled: true, url, webhookByEvents: false, webhookBase64: false, events } })
  });
  if (!resp.ok) {
    resp = await fetch(`${base}/webhook/set/${instance}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ enabled: true, url, webhook_by_events: false, events })
    });
  }
  if (!resp.ok) {
    const body = await resp.text().catch(() => '');
    return res.status(502).json({ error: `Evolution recusou a configuração (${resp.status}): ${body.slice(0, 250)}` });
  }
  res.json({ ok: true, url });
}));



// ---------- Notas fiscais (NF-e emitida direto na SEFAZ RS) ----------
registerNfeRoutes(app);

// ---------- E-mails @classul.com.br ----------
registerEmailRoutes(app, { h, currentUser, exigirMestre });

// ---------- Agentes (chats do Hermes com o Lucas) ----------
// Aprovar NOTA exige o PIN das Notas (requireNfe): é o único jeito de uma nota sair.
const ha = (fn) => h(async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err instanceof QuoteError || err.constructor?.name === 'NfeError' || err.constructor?.name === 'NfeDataError') {
      return res.status(err.status || 400).json({ error: err.message });
    }
    throw err;
  }
});
app.get('/api/agentes', ha(async (req, res) => res.json(await agentes.listarAgentes())));
app.get('/api/agentes/arquivo', ha(async (req, res) => {
  const ref = String(req.query.ref || '');
  if (!/^(drive:[\w-]+|teste:\d+|placa:\d+:\w+)$/.test(ref)) return res.status(400).json({ error: 'Arquivo inválido.' });
  const f = await resolverArquivo(ref);
  res.setHeader('Content-Type', f.mime);
  res.setHeader('Content-Disposition', `inline; filename="${f.nome.replace(/[^\w.\- ]/g, '_')}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.send(f.buffer);
}));
app.put('/api/agentes/arte-automatica', ha(async (req, res) => res.json(await agentes.setArteAutomatica(Boolean(req.body?.ligado)))));
app.put('/api/agentes/arte-pelo-mac', ha(async (req, res) => res.json(await agentes.setArtePeloMac(Boolean(req.body?.ligado)))));
// Fichas da placa: o Claude do Mac (tools/fichas.mjs) lê e devolve a arte por aqui.
app.get('/api/agentes/fichas', ha(async (req, res) => res.json(await agentes.fichas({ todas: req.query.todas === '1' }))));
app.get('/api/agentes/fichas/:codigo', ha(async (req, res) => res.json(await agentes.ficha(req.params.codigo))));
app.post('/api/agentes/fichas/:codigo/entregar', ha(async (req, res) => {
  res.status(201).json(await agentes.entregarFicha(req.params.codigo, req.body || {}, currentUser(req) || 'Lucas'));
}));
app.get('/api/agentes/:slug/mensagens', ha(async (req, res) => res.json(await agentes.mensagensDoAgente(req.params.slug))));
app.post('/api/agentes/:slug/mensagens', ha(async (req, res) => {
  res.status(201).json(await agentes.lucasEscreve(req.params.slug, req.body?.texto, currentUser(req) || 'Lucas'));
}));
app.post('/api/agentes/mensagens/:id/decidir', ha(async (req, res) => {
  res.json(await agentes.decidir(req.params.id, req.body || {}, currentUser(req) || 'Lucas'));
}));
// ---------- Testar atendente (conversas falsas com o Hermes) ----------
const ht = (fn) => ha(async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err instanceof testes.TesteError) return res.status(err.status).json({ error: err.message });
    throw err;
  }
});
app.get('/api/testes', ht(async (req, res) => res.json(await testes.listarConversas())));
app.post('/api/testes', ht(async (req, res) => res.status(201).json(await testes.criarConversa(req.body?.nome))));
app.get('/api/testes/arquivo/:id', ht(async (req, res) => {
  const f = await testes.arquivo(req.params.id);
  res.setHeader('Content-Type', f.mime);
  res.setHeader('Content-Disposition', `inline; filename="${f.nome.replace(/[^\w.\- ]/g, '_')}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(f.buffer);
}));
app.get('/api/testes/:telefone', ht(async (req, res) => res.json(await testes.mensagens(req.params.telefone))));
app.post('/api/testes/:telefone/mensagens', ht(async (req, res) => res.status(201).json(await testes.clienteEscreve(req.params.telefone, req.body || {}))));
app.delete('/api/testes/:telefone', ht(async (req, res) => res.json(await testes.apagarConversa(req.params.telefone))));

app.post('/api/agentes/mensagens/:id/aprovar-nf', requireNfe, ha(async (req, res) => {
  res.json(await agentes.aprovarNf(req.params.id, currentUser(req) || 'Lucas'));
}));

// ---------- Orçamento em PDF (botão da extensão no WhatsApp) ----------
// A extensão manda as últimas mensagens da conversa; o Hermes lê e devolve itens
// e valores. O Lucas completa o que faltar no painel e pede o PDF.
const hq = (fn) => h(async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err instanceof QuoteError) return res.status(err.status).json({ error: err.message });
    throw err;
  }
});

app.post('/api/quotes/analyze', hq(async (req, res) => {
  const { messages, contact } = req.body || {};
  res.json(await analyzeConversation({ messages, contact }));
}));

app.get('/api/quotes/task/:id', hq(async (req, res) => res.json(await checkTask(req.params.id))));

app.get('/api/quotes/defaults', h(async (req, res) => res.json(QUOTE_DEFAULTS)));

// Catálogo para montar orçamento na aba Orçamento: os produtos da aba Notas, só o
// que interessa aqui (nome e preço) e sem o PIN das notas — ler preço não emite nada.
app.get('/api/quotes/produtos', h(async (req, res) => {
  await ensureNfeSchema();
  const lista = await listarProdutos();
  res.json(lista.filter((p) => Number(p.ativo) === 1).map((p) => ({ id: p.id, codigo: p.codigo, descricao: p.descricao, valor: Number(p.valor) || 0, uso: Number(p.uso) || 0 })));
}));

app.post('/api/quotes/pdf', hq(async (req, res) => {
  const quote = req.body?.quote || {};
  const pdf = await renderQuotePdf(quote);
  res.json({ file_name: quoteFileName(normalizeQuote(quote).quote), base64: pdf.toString('base64') });
}));

// ---------- Finanças pessoais (Open Finance via Pluggy) ----------
//
// Camada extra de segurança: além do login do sistema (Bearer), a aba tem um PIN
// próprio. Quem sabe o PIN recebe um "finance token" (derivado do hash do PIN, sem
// nunca trafegar o PIN em requisições seguintes) e só com ele os dados/gráficos são
// liberados. Assim, ver as finanças exige login + PIN.

// Os PINs são guardados com esta chave. APP_SECRET permite trocar a senha de login
// (API_TOKEN) sem invalidar os PINs de Finanças e da área pessoal.
const APP_SECRET = () => process.env.APP_SECRET || process.env.API_TOKEN || 'classul';
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const hashPin = (pin) => sha256(`${APP_SECRET()}:pin:${pin}`);
const financeTokenFor = (pinHash) => sha256(`${APP_SECRET()}:fin:${pinHash}`);

async function getFinancePinHash() {
  const { rows } = await q("SELECT value FROM settings WHERE key = 'finance_pin_hash'");
  return rows[0]?.value || '';
}

async function getPluggyCreds() {
  const { rows } = await q(
    "SELECT key, value FROM settings WHERE key IN ('pluggy_client_id', 'pluggy_client_secret')"
  );
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { clientId: map.pluggy_client_id || '', clientSecret: map.pluggy_client_secret || '' };
}

async function saveSetting(key, value) {
  await q(
    'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
    [key, String(value ?? '')]
  );
}

async function financeItems() {
  const { rows } = await q(
    'SELECT item_id, connector_name, connector_image, label FROM finance_items ORDER BY created_at ASC'
  );
  return rows;
}

// Middleware da trava: exige o header X-Finance-Token válido. Responde 403 (não 401)
// para o front distinguir "re-logar" de "digitar o PIN de novo".
async function requireFinance(req, res, next) {
  try {
    const pinHash = await getFinancePinHash();
    if (!pinHash) return res.status(403).json({ error: 'Defina um PIN para as finanças.', finance_locked: true });
    const token = req.headers['x-finance-token'] || '';
    if (token !== financeTokenFor(pinHash)) {
      return res.status(403).json({ error: 'Finanças bloqueadas.', finance_locked: true });
    }
    next();
  } catch (err) {
    if (!res.headersSent) res.status(500).json({ error: err.message });
  }
}

// Estado da aba (só precisa do login): se tem PIN, se tem credenciais, quantos itens.
app.get('/api/finance/status', h(async (req, res) => {
  const pinHash = await getFinancePinHash();
  const { clientId, clientSecret } = await getPluggyCreds();
  const items = await financeItems();
  res.json({
    has_pin: Boolean(pinHash),
    has_credentials: Boolean(clientId && clientSecret),
    item_count: items.length
  });
}));

// Cria (primeira vez) ou troca o PIN. Para trocar, exige o PIN atual.
app.post('/api/finance/pin', h(async (req, res) => {
  const pin = String(req.body?.pin || '').trim();
  if (pin.length < 4) return res.status(400).json({ error: 'O PIN precisa ter pelo menos 4 dígitos.' });
  const current = await getFinancePinHash();
  if (current) {
    const currentPin = String(req.body?.current_pin || '').trim();
    if (hashPin(currentPin) !== current) return res.status(403).json({ error: 'PIN atual incorreto.' });
  }
  const newHash = hashPin(pin);
  await saveSetting('finance_pin_hash', newHash);
  res.json({ ok: true, token: financeTokenFor(newHash) });
}));

// Destrava: recebe o PIN e devolve o finance token.
app.post('/api/finance/unlock', h(async (req, res) => {
  const pinHash = await getFinancePinHash();
  if (!pinHash) return res.status(400).json({ error: 'Nenhum PIN configurado ainda.', no_pin: true });
  const pin = String(req.body?.pin || '').trim();
  if (hashPin(pin) !== pinHash) return res.status(403).json({ error: 'PIN incorreto.' });
  res.json({ ok: true, token: financeTokenFor(pinHash) });
}));

// Credenciais da Pluggy (atrás da trava). Nunca devolve o secret em texto.
app.get('/api/finance/config', requireFinance, h(async (req, res) => {
  const { clientId, clientSecret } = await getPluggyCreds();
  res.json({ client_id: clientId, has_secret: Boolean(clientSecret) });
}));

app.put('/api/finance/config', requireFinance, h(async (req, res) => {
  if ('client_id' in (req.body || {})) {
    await saveSetting('pluggy_client_id', String(req.body.client_id || '').trim());
  }
  // Secret só é sobrescrito quando enviado não-vazio (permite salvar só o Client ID).
  const secret = String(req.body?.client_secret || '').trim();
  if (secret) await saveSetting('pluggy_client_secret', secret);
  const { clientId, clientSecret } = await getPluggyCreds();
  res.json({ client_id: clientId, has_secret: Boolean(clientSecret) });
}));

// Gera o connect token para abrir o widget Pluggy Connect (conectar/atualizar banco).
app.post('/api/finance/connect-token', requireFinance, h(async (req, res) => {
  const { clientId, clientSecret } = await getPluggyCreds();
  if (!clientId || !clientSecret) {
    return res.status(400).json({ error: 'Configure as credenciais da Pluggy antes de conectar um banco.' });
  }
  const apiKey = await pluggyAuth(clientId, clientSecret);
  const itemId = req.body?.item_id ? String(req.body.item_id) : null;
  const token = await createConnectToken(apiKey, itemId, { clientUserId: 'classul-owner' });
  res.json({ token });
}));

// Registra um item conectado (o widget devolve o item.id no onSuccess).
app.post('/api/finance/items', requireFinance, h(async (req, res) => {
  const itemId = String(req.body?.item_id || '').trim();
  if (!itemId) return res.status(400).json({ error: 'Informe o item_id da conexão.' });
  let connectorName = null;
  let connectorImage = null;
  try {
    const { clientId, clientSecret } = await getPluggyCreds();
    const apiKey = await pluggyAuth(clientId, clientSecret);
    const item = await getItem(apiKey, itemId);
    connectorName = item?.connector?.name || null;
    connectorImage = item?.connector?.imageUrl || null;
  } catch {
    /* se falhar buscar o conector, ainda salvamos o item */
  }
  await q(
    `INSERT INTO finance_items (item_id, connector_name, connector_image)
     VALUES ($1, $2, $3)
     ON CONFLICT (item_id) DO UPDATE SET connector_name = COALESCE(EXCLUDED.connector_name, finance_items.connector_name),
       connector_image = COALESCE(EXCLUDED.connector_image, finance_items.connector_image), updated_at = now()`,
    [itemId, connectorName, connectorImage]
  );
  res.status(201).json({ ok: true, item_id: itemId, connector_name: connectorName });
}));

// Renomeia a conexão. No Meu Pluggy o conector é sempre o agregador ("MeuPluggy"),
// então o apelido é o que garante o nome certo do banco no painel.
app.put('/api/finance/items/:id', requireFinance, h(async (req, res) => {
  const label = String(req.body?.label || '').trim().slice(0, 40);
  const { rowCount } = await q('UPDATE finance_items SET label = $2, updated_at = now() WHERE item_id = $1', [
    req.params.id,
    label || null
  ]);
  if (!rowCount) return res.status(404).json({ error: 'Conexão não encontrada.' });
  res.json({ ok: true, item_id: req.params.id, label: label || null });
}));

app.delete('/api/finance/items/:id', requireFinance, h(async (req, res) => {
  await q('DELETE FROM finance_items WHERE item_id = $1', [req.params.id]);
  res.json({ ok: true });
}));

// Painel consolidado: saldos, patrimônio, gastos do mês, categorias, contas a pagar.
app.get('/api/finance/summary', requireFinance, h(async (req, res) => {
  const { clientId, clientSecret } = await getPluggyCreds();
  if (!clientId || !clientSecret) {
    return res.status(400).json({ error: 'Configure as credenciais da Pluggy.', needs_setup: true });
  }
  const items = await financeItems();
  if (!items.length) {
    return res.json({ empty: true, connectors: [], accounts: [], series: [], categories: [], recent: [], upcoming: [] });
  }
  const apiKey = await pluggyAuth(clientId, clientSecret);
  const days = /^\d+$/.test(String(req.query.days)) ? Math.min(90, Math.max(7, Number(req.query.days))) : 30;
  const summary = await buildFinanceSummary(apiKey, items, { days });
  res.json(summary);
}));

// ---------- Ideal (app pessoal do iPhone) ----------
//
// Área secreta: não aparece no menu, abre por um sinal discreto no rodapé e pede
// senha (login Bearer + PIN próprio, igual às Finanças). A senha é a mesma da
// antiga área pessoal, por isso o hash continua na chave lucas_pin_hash.
// Os dados vêm do iPhone (PUT /api/ideal/snapshot, rota pública com chave própria).

const idealHashPin = (pin) => sha256(`${APP_SECRET()}:lucaspin:${pin}`);
const idealTokenFor = (pinHash) => sha256(`${APP_SECRET()}:lucas:${pinHash}`);

async function getIdealPinHash() {
  const { rows } = await q("SELECT value FROM settings WHERE key = 'lucas_pin_hash'");
  return rows[0]?.value || '';
}

async function requireIdeal(req, res, next) {
  try {
    const pinHash = await getIdealPinHash();
    if (!pinHash) return res.status(403).json({ error: 'Defina uma senha para esta área.', ideal_locked: true });
    if ((req.headers['x-ideal-token'] || '') !== idealTokenFor(pinHash)) {
      return res.status(403).json({ error: 'Área bloqueada.', ideal_locked: true });
    }
    next();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

app.get('/api/ideal/status', h(async (req, res) => {
  res.json({ has_pin: Boolean(await getIdealPinHash()) });
}));

app.post('/api/ideal/pin', h(async (req, res) => {
  const pin = String(req.body?.pin || '');
  if (!/^\d{4,8}$/.test(pin)) return res.status(400).json({ error: 'A senha precisa ter de 4 a 8 números.' });
  const current = await getIdealPinHash();
  if (current && idealHashPin(String(req.body?.current_pin || '')) !== current) {
    return res.status(403).json({ error: 'Senha atual incorreta.' });
  }
  const newHash = idealHashPin(pin);
  await saveSetting('lucas_pin_hash', newHash);
  res.json({ ok: true, token: idealTokenFor(newHash) });
}));

app.post('/api/ideal/unlock', h(async (req, res) => {
  const pinHash = await getIdealPinHash();
  if (!pinHash) return res.status(400).json({ error: 'Defina uma senha primeiro.' });
  if (idealHashPin(String(req.body?.pin || '')) !== pinHash) return res.status(403).json({ error: 'Senha incorreta.' });
  res.json({ ok: true, token: idealTokenFor(pinHash) });
}));

app.get('/api/ideal/snapshot', requireIdeal, h(async (req, res) => {
  res.json(await readSnapshot());
}));

// Alteração feita na web; o iPhone aplica quando o Ideal estiver aberto.
const hi = (fn) => h(async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err instanceof IdealError) return res.status(err.status).json({ error: err.message });
    throw err;
  }
});
app.post('/api/ideal/actions', requireIdeal, hi(async (req, res) => {
  res.status(201).json(await addAction(String(req.body?.type || ''), req.body?.payload));
}));
app.delete('/api/ideal/actions/:id', requireIdeal, hi(async (req, res) => {
  res.json(await cancelAction(req.params.id));
}));

app.use('/api/ideal/study', requireIdeal, studyRouter);

// Gera a chave que o iPhone usa para enviar (a anterior deixa de valer).
app.post('/api/ideal/sync-key', requireIdeal, h(async (req, res) => {
  res.json({ key: await newSyncKey() });
}));

// ---------- Conteúdo da extensão (mensagens, fotos e catálogo) ----------

const PHOTO_MIMES = ['image/jpeg', 'image/png', 'image/webp'];

async function listQuickMessages() {
  const { rows } = await q('SELECT * FROM quick_messages WHERE active = 1 ORDER BY sort_order ASC, id ASC');
  return rows;
}

async function listCatalog() {
  const { rows } = await q('SELECT * FROM catalog_products WHERE active = 1 ORDER BY sort_order ASC, id ASC');
  return rows;
}

async function listPhotoSets(req) {
  const { rows: sets } = await q('SELECT * FROM photo_sets ORDER BY sort_order ASC, id ASC');
  const { rows: photos } = await q('SELECT * FROM photos ORDER BY sort_order ASC, id ASC');
  const base = baseUrl(req);
  return sets.map((set) => ({
    ...set,
    photos: photos
      .filter((ph) => ph.set_id === set.id)
      .map((ph) => ({ id: ph.id, name: ph.name, mime_type: ph.mime_type, url: `${base}/api/photos/${ph.id}` }))
  }));
}

// Tudo que a extensão precisa, numa chamada só (ela consulta isso periodicamente).
app.get('/api/extension/config', h(async (req, res) => {
  const [messages, catalog, sets] = await Promise.all([listQuickMessages(), listCatalog(), listPhotoSets(req)]);
  res.json({
    quick_messages: messages.map((m) => ({ id: m.id, title: m.title, text: m.body })),
    photo_sets: sets,
    catalog: {
      products: catalog.map((p) => ({
        name: p.name,
        short_label: p.short_label,
        has_size: p.has_size === 1,
        is_case: p.is_case === 1
      })),
      case_colors: CASE_COLORS,
      plate_sizes: PLATE_SIZES,
      product_types: PRODUCT_TYPES
    }
  });
}));

// --- Mensagens rápidas ---

app.get('/api/quick-messages', h(async (req, res) => res.json(await listQuickMessages())));

app.post('/api/quick-messages', h(async (req, res) => {
  const title = String(req.body?.title || '').trim();
  const body = String(req.body?.body || '').trim();
  if (!title || !body) return res.status(400).json({ error: 'Informe o título e o texto da mensagem.' });
  const { rows: max } = await q('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM quick_messages');
  const { rows } = await q(
    'INSERT INTO quick_messages (title, body, sort_order) VALUES ($1, $2, $3) RETURNING *',
    [title.slice(0, 80), body, max[0].next]
  );
  res.status(201).json(rows[0]);
}));

app.put('/api/quick-messages/:id', h(async (req, res) => {
  const updates = {};
  if ('title' in req.body) updates.title = String(req.body.title || '').trim().slice(0, 80);
  if ('body' in req.body) updates.body = String(req.body.body || '');
  if ('sort_order' in req.body) updates.sort_order = Number(req.body.sort_order) || 0;
  if ('active' in req.body) updates.active = req.body.active ? 1 : 0;
  const fields = Object.keys(updates);
  if (!fields.length) return res.status(400).json({ error: 'Nada para atualizar.' });
  const sets = fields.map((f, i) => `${f} = $${i + 1}`).join(', ');
  const { rows } = await q(
    `UPDATE quick_messages SET ${sets}, updated_at = now() WHERE id = $${fields.length + 1} RETURNING *`,
    [...Object.values(updates), req.params.id]
  );
  if (!rows.length) return res.status(404).json({ error: 'Mensagem não encontrada.' });
  res.json(rows[0]);
}));

app.delete('/api/quick-messages/:id', h(async (req, res) => {
  await q('DELETE FROM quick_messages WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

// Reordena de uma vez (recebe os ids na ordem desejada).
app.put('/api/quick-messages-order', h(async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
  for (const [i, id] of ids.entries()) {
    await q('UPDATE quick_messages SET sort_order = $1 WHERE id = $2', [i, id]);
  }
  res.json(await listQuickMessages());
}));

// --- Catálogo de produtos ---

app.get('/api/catalog', h(async (req, res) => res.json(await listCatalog())));

app.post('/api/catalog', h(async (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Informe o nome do produto.' });
  const { rows: max } = await q('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM catalog_products');
  const { rows } = await q(
    'INSERT INTO catalog_products (name, short_label, has_size, is_case, sort_order) VALUES ($1, $2, $3, $4, $5) RETURNING *',
    [
      name.slice(0, 60),
      String(req.body?.short_label || name).trim().slice(0, 20),
      req.body?.has_size ? 1 : 0,
      req.body?.is_case ? 1 : 0,
      max[0].next
    ]
  );
  res.status(201).json(rows[0]);
}));

app.put('/api/catalog/:id', h(async (req, res) => {
  const updates = {};
  if ('name' in req.body) updates.name = String(req.body.name || '').trim().slice(0, 60);
  if ('short_label' in req.body) updates.short_label = String(req.body.short_label || '').trim().slice(0, 20);
  if ('has_size' in req.body) updates.has_size = req.body.has_size ? 1 : 0;
  if ('is_case' in req.body) updates.is_case = req.body.is_case ? 1 : 0;
  if ('sort_order' in req.body) updates.sort_order = Number(req.body.sort_order) || 0;
  if ('active' in req.body) updates.active = req.body.active ? 1 : 0;
  const fields = Object.keys(updates);
  if (!fields.length) return res.status(400).json({ error: 'Nada para atualizar.' });
  const sets = fields.map((f, i) => `${f} = $${i + 1}`).join(', ');
  const { rows } = await q(
    `UPDATE catalog_products SET ${sets} WHERE id = $${fields.length + 1} RETURNING *`,
    [...Object.values(updates), req.params.id]
  );
  if (!rows.length) return res.status(404).json({ error: 'Produto não encontrado.' });
  res.json(rows[0]);
}));

app.delete('/api/catalog/:id', h(async (req, res) => {
  // Desativa em vez de apagar: pedidos antigos guardam o nome do produto.
  await q('UPDATE catalog_products SET active = 0 WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

// --- Fotos ---

app.get('/api/photo-sets', h(async (req, res) => res.json(await listPhotoSets(req))));

app.post('/api/photo-sets', h(async (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Informe o nome do conjunto.' });
  const { rows: max } = await q('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM photo_sets');
  const { rows } = await q('INSERT INTO photo_sets (name, sort_order) VALUES ($1, $2) RETURNING *', [
    name.slice(0, 60),
    max[0].next
  ]);
  res.status(201).json({ ...rows[0], photos: [] });
}));

app.put('/api/photo-sets/:id', h(async (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Informe o nome do conjunto.' });
  const { rows } = await q('UPDATE photo_sets SET name = $1 WHERE id = $2 RETURNING *', [name.slice(0, 60), req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'Conjunto não encontrado.' });
  res.json(rows[0]);
}));

app.delete('/api/photo-sets/:id', h(async (req, res) => {
  const { rows: photos } = await q('SELECT * FROM photos WHERE set_id = $1', [req.params.id]);
  for (const photo of photos) {
    try {
      await deleteFile(photo.drive_file_id);
    } catch (err) {
      console.error('Falha ao excluir foto do Drive:', err.message);
    }
  }
  await q('DELETE FROM photos WHERE set_id = $1', [req.params.id]);
  await q('DELETE FROM photo_sets WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

// Inicia o upload da foto: o navegador manda o arquivo direto para o Drive.
app.post('/api/photo-sets/:id/photos/session', h(async (req, res) => {
  const { rows } = await q('SELECT * FROM photo_sets WHERE id = $1', [req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'Conjunto não encontrado.' });
  const { name, mimeType, size } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Informe o nome do arquivo.' });
  if (mimeType && !PHOTO_MIMES.includes(mimeType)) {
    return res.status(400).json({ error: 'Envie uma imagem JPG, PNG ou WEBP.' });
  }
  try {
    const folderId = await ensurePhotosFolder();
    const uploadUrl = await createUploadSessionInFolder(folderId, { name, mimeType, size }, req.headers.origin);
    res.json({ uploadUrl });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
}));

// Registra a foto depois que o navegador terminou o upload.
app.post('/api/photo-sets/:id/photos', h(async (req, res) => {
  const { rows: sets } = await q('SELECT * FROM photo_sets WHERE id = $1', [req.params.id]);
  if (!sets.length) return res.status(404).json({ error: 'Conjunto não encontrado.' });
  const fileId = req.body?.file_id;
  if (!fileId) return res.status(400).json({ error: 'Informe o file_id do Drive.' });
  const meta = await getFileMeta(fileId);
  const { rows: max } = await q('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM photos WHERE set_id = $1', [
    sets[0].id
  ]);
  const { rows } = await q(
    'INSERT INTO photos (set_id, drive_file_id, name, mime_type, sort_order) VALUES ($1, $2, $3, $4, $5) RETURNING *',
    [sets[0].id, meta.id, meta.name, meta.mimeType || null, max[0].next]
  );
  res.status(201).json({ ...rows[0], url: `${baseUrl(req)}/api/photos/${rows[0].id}` });
}));

app.delete('/api/photos/:id', h(async (req, res) => {
  const { rows } = await q('SELECT * FROM photos WHERE id = $1', [req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'Foto não encontrada.' });
  try {
    await deleteFile(rows[0].drive_file_id);
  } catch (err) {
    console.error('Falha ao excluir do Drive (removendo só o registro):', err.message);
  }
  await q('DELETE FROM photos WHERE id = $1', [rows[0].id]);
  res.json({ ok: true });
}));

// ---------- Conversas acompanhadas (observador do WhatsApp) ----------

app.get('/api/watched-chats', h(async (req, res) => {
  const { rows } = await q('SELECT * FROM watched_chats ORDER BY last_message_at DESC NULLS LAST, phone ASC');
  const { rows: counts } = await q('SELECT phone, COUNT(*)::int AS n FROM chat_messages GROUP BY phone');
  const map = new Map(counts.map((r) => [r.phone, r.n]));
  res.json(rows.map((r) => ({ ...r, messages_count: map.get(r.phone) || 0 })));
}));

app.get('/api/watched-chats/:phone', h(async (req, res) => {
  const phone = normalizePhone(req.params.phone) || String(req.params.phone).replace(/\D/g, '');
  const { rows } = await q('SELECT * FROM watched_chats WHERE phone = $1', [phone]);
  if (!rows.length) return res.json({ phone, watched: false });
  const { rows: messages } = await q(
    'SELECT * FROM chat_messages WHERE phone = $1 ORDER BY id ASC LIMIT 300',
    [phone]
  );
  res.json({ ...rows[0], watched: true, messages });
}));

app.put('/api/watched-chats/:phone', h(async (req, res) => {
  const phone = normalizePhone(req.params.phone) || String(req.params.phone).replace(/\D/g, '');
  if (!phone) return res.status(400).json({ error: 'Telefone inválido.' });
  const { rows } = await q(
    `INSERT INTO watched_chats (phone, chat_name, added_by) VALUES ($1, $2, $3)
     ON CONFLICT (phone) DO UPDATE SET chat_name = COALESCE(EXCLUDED.chat_name, watched_chats.chat_name)
     RETURNING *`,
    [phone, req.body?.name ? String(req.body.name).slice(0, 120) : null, currentUser(req)]
  );
  res.json({ ...rows[0], watched: true });
}));

app.delete('/api/watched-chats/:phone', h(async (req, res) => {
  const phone = normalizePhone(req.params.phone) || String(req.params.phone).replace(/\D/g, '');
  await q('DELETE FROM watched_chats WHERE phone = $1', [phone]);
  res.json({ ok: true, watched: false });
}));

// --- Arquivos recebidos que ainda não têm pedido ---

app.get('/api/inbox-files', h(async (req, res) => {
  const { rows } = await q(
    'SELECT * FROM chat_files WHERE attached_order_id IS NULL ORDER BY created_at DESC, id DESC'
  );
  res.json(rows);
}));

// Move o arquivo da caixa de entrada para um pedido (vira anexo dele).
app.post('/api/inbox-files/:id/attach', h(async (req, res) => {
  const { rows } = await q('SELECT * FROM chat_files WHERE id = $1', [req.params.id]);
  const file = rows[0];
  if (!file) return res.status(404).json({ error: 'Arquivo não encontrado.' });
  if (file.attached_order_id) return res.status(400).json({ error: 'Esse arquivo já foi anexado a um pedido.' });
  const order = await getOrder(req.body?.order_id);
  if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });
  const category = req.body?.category === 'nota_fiscal' ? 'nota_fiscal' : 'arquivo';
  const { rows: created } = await q(
    `INSERT INTO attachments (order_id, drive_file_id, name, mime_type, size, web_view_link, category)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [order.id, file.drive_file_id, file.name, file.mime_type, file.size, file.web_view_link, category]
  );
  await q('UPDATE chat_files SET attached_order_id = $1 WHERE id = $2', [order.id, file.id]);
  await registrar(order.id, 'arquivo', currentUser(req), { anexo: created[0].id, nome: file.name, categoria: category });
  res.status(201).json(created[0]);
}));

app.delete('/api/inbox-files/:id', h(async (req, res) => {
  const { rows } = await q('SELECT * FROM chat_files WHERE id = $1', [req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'Arquivo não encontrado.' });
  try {
    await deleteFile(rows[0].drive_file_id);
  } catch (err) {
    console.error('Falha ao excluir do Drive (removendo só o registro):', err.message);
  }
  await q('DELETE FROM chat_files WHERE id = $1', [rows[0].id]);
  res.json({ ok: true });
}));

// ---------- Sugestões do analista ----------

// O que está esperando uma pessoa (tela Hoje, fila do Atendimento e avisos do menu). Só lê.
app.get('/api/painel', h(async (req, res) => res.json(await painel())));

// O que os outros fizeram desde o último "Ok, vi" desta pessoa.
app.get('/api/novidades', h(async (req, res) => res.json(await novidades({ usuario: currentUser(req), visto: req.query.visto }))));
app.put('/api/novidades/visto', h(async (req, res) => res.json(await marcarVisto(currentUser(req), req.body?.ate))));

app.get('/api/suggestions', h(async (req, res) => {
  const status = req.query.status === 'todas' ? null : req.query.status || 'pendente';
  const { rows } = await q(
    status
      ? 'SELECT * FROM order_suggestions WHERE status = $1 ORDER BY created_at DESC, id DESC'
      : 'SELECT * FROM order_suggestions ORDER BY created_at DESC, id DESC',
    status ? [status] : []
  );
  const orderIds = [...new Set(rows.map((r) => r.order_id).filter(Boolean))];
  const orderMap = new Map();
  for (const id of orderIds) {
    const order = await getOrder(id);
    if (order) orderMap.set(id, serializeOrder(order));
  }
  res.json(rows.map((r) => ({ ...serializeSuggestion(r), order: orderMap.get(r.order_id) || null })));
}));

// Separa os textos da placa a partir de uma conversa colada (aba Artes).
// Histórico das placas montadas na landing page.
app.get('/api/plates', h(async (req, res) => {
  const settings = await getSettings();
  res.json({ plates: await listPlates(), send_image: settings.plate_send_image !== 'false' });
}));

app.put('/api/plates-settings', h(async (req, res) => {
  const on = Boolean(req.body?.send_image);
  await setSettings({ plate_send_image: on ? 'true' : 'false' });
  res.json({ send_image: on });
}));

app.post('/api/plates/:id/foto', h(async (req, res) => {
  res.json(await savePlatePhoto(req.params.id, req.body?.jpg));
}));

app.get('/api/plates/:id/file/:kind', h(async (req, res) => {
  const plate = await getPlateById(req.params.id);
  const file = {
    svg: [plate?.svg_file_id, 'image/svg+xml', 'svg'],
    jpg: [plate?.jpg_file_id, 'image/jpeg', 'jpg'],
    foto: [plate?.foto_file_id, 'image/jpeg', 'jpg'],
    arte: [plate?.arte_file_id, 'image/png', 'png'],
    logo: [plate?.logo_file_id, plate?.logo_mime, (plate?.logo_mime || '').split('/')[1]?.replace('+xml', '').replace('jpeg', 'jpg')],
    logo2: [plate?.logo2_file_id, plate?.logo2_mime, (plate?.logo2_mime || '').split('/')[1]?.replace('+xml', '').replace('jpeg', 'jpg')]
  }[req.params.kind];
  if (!plate || !file?.[0]) return res.status(404).json({ error: 'Arquivo não encontrado.' });
  const buffer = await downloadFile(file[0]);
  res.setHeader('Content-Type', file[1] || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="placa-${String(plate.id).padStart(4, '0')}${req.params.kind === 'logo' ? '-logo1' : req.params.kind === 'logo2' ? '-logo2' : req.params.kind === 'foto' ? '-foto' : req.params.kind === 'arte' ? '-arte' : ''}.${file[2]}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(buffer);
}));

// Roda o analista na hora (o botão "Analisar agora").
app.post('/api/watched-chats/:phone/analyze', h(async (req, res) => {
  const phone = normalizePhone(req.params.phone) || String(req.params.phone).replace(/\D/g, '');
  const result = await analyzeChat(phone, { force: true });
  res.json(result.suggestion ? { ...result, suggestion: serializeSuggestion(result.suggestion) } : result);
}));

// Aceitar: cria o pedido sugerido, ou manda o pedido existente para produção
// quando a sugestão é de arte aprovada.
app.post('/api/suggestions/:id/accept', h(async (req, res) => {
  const { rows } = await q('SELECT * FROM order_suggestions WHERE id = $1', [req.params.id]);
  const suggestion = rows[0];
  if (!suggestion) return res.status(404).json({ error: 'Sugestão não encontrada.' });
  if (suggestion.status !== 'pendente') return res.status(400).json({ error: 'Essa sugestão já foi resolvida.' });

  const user = currentUser(req);
  const data = serializeSuggestion(suggestion).data;

  if (suggestion.kind === 'arte_aprovada') {
    const order = await getOrder(suggestion.order_id);
    if (!order) return res.status(404).json({ error: 'O pedido dessa sugestão não existe mais.' });
    await q(
      "UPDATE orders SET status = 'producao', delivered_at = NULL, etapa_desde = now(), updated_at = now(), updated_by = $2 WHERE id = $1",
      [order.id, user]
    );
    if (order.status !== 'producao') await registrar(order.id, 'etapa', user, { de: order.status, para: 'producao' });
    await q(
      'INSERT INTO order_comments (order_id, author, body) VALUES ($1, $2, $3)',
      [order.id, user, `Arte aprovada pelo cliente no WhatsApp.${data.evidencia ? `\n"${data.evidencia}"` : ''}`]
    );
    await q(
      "UPDATE order_suggestions SET status = 'aceita', resolved_at = now(), resolved_by = $2 WHERE id = $1",
      [suggestion.id, user]
    );
    return res.json({ ok: true, order: serializeOrder(await getOrder(order.id)) });
  }

  // Novo pedido: o corpo pode trazer correções feitas por você na tela.
  const body = req.body || {};
  const customerName = String(body.customer_name || data.cliente || suggestion.chat_name || '').trim();
  if (!customerName) return res.status(400).json({ error: 'Informe o nome do cliente.' });

  const descricao = [data.descricao, data.quantidade ? `Quantidade: ${data.quantidade}` : null]
    .filter(Boolean)
    .join('\n');

  const order = await createOrder(
    {
      customer_name: customerName,
      phone: suggestion.phone,
      description: body.description ?? descricao ?? null,
      product: body.product ?? data.produto ?? null,
      size: body.size ?? data.tamanho ?? null,
      value: body.value ?? data.valor ?? null,
      due_date: body.due_date ?? data.prazo ?? null
    },
    user
  );

  // Arquivos já recebidos deste cliente passam a ser anexos do pedido novo.
  const { rows: pendingFiles } = await q(
    'SELECT * FROM chat_files WHERE phone = $1 AND attached_order_id IS NULL',
    [suggestion.phone]
  );
  for (const file of pendingFiles) {
    await q(
      `INSERT INTO attachments (order_id, drive_file_id, name, mime_type, size, web_view_link, category)
       VALUES ($1, $2, $3, $4, $5, $6, 'material')`,
      [order.id, file.drive_file_id, file.name, file.mime_type, file.size, file.web_view_link]
    );
    await q('UPDATE chat_files SET attached_order_id = $1 WHERE id = $2', [order.id, file.id]);
  }

  await q(
    "UPDATE order_suggestions SET status = 'aceita', order_id = $2, resolved_at = now(), resolved_by = $3 WHERE id = $1",
    [suggestion.id, order.id, user]
  );
  res.status(201).json({ ok: true, order: serializeOrder(order), attached_files: pendingFiles.length });
}));

app.post('/api/suggestions/:id/dismiss', h(async (req, res) => {
  const { rowCount } = await q(
    "UPDATE order_suggestions SET status = 'descartada', resolved_at = now(), resolved_by = $2 WHERE id = $1 AND status = 'pendente'",
    [req.params.id, currentUser(req)]
  );
  if (!rowCount) return res.status(404).json({ error: 'Sugestão não encontrada ou já resolvida.' });
  res.json({ ok: true });
}));

// ---------- Upload da área de trabalho (arquivos do CorelDRAW) ----------
//
// O arquivo NÃO passa pelo servidor: devolvemos uma URL de upload do Google e
// o programinha manda direto para lá. Isso evita o limite de tamanho da Vercel.

// Descobre o pedido pelo começo do nome do arquivo ("0042 - fulano.cdr").
async function orderFromFileName(name) {
  const m = String(name || '').match(/^\s*#?(\d{1,6})/);
  if (!m) return null;
  const order = await getOrder(Number(m[1]));
  return order && !order.archived ? order : null;
}

app.post('/api/uploads/session', h(async (req, res) => {
  const { name, mimeType, size } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Informe o nome do arquivo.' });

  // Pedido explícito no corpo tem prioridade; senão tenta pelo nome do arquivo.
  let order = null;
  if (req.body?.order_id) order = await getOrder(req.body.order_id);
  if (!order) order = await orderFromFileName(name);

  try {
    const folderId = order ? await ensureOrderFolder(order) : await ensureInboxFolder();
    const uploadUrl = await createUploadSessionInFolder(folderId, { name, mimeType, size }, req.headers.origin);
    res.json({
      uploadUrl,
      order_id: order?.id || null,
      order_number: order ? formatOrderNumber(order.id) : null,
      target: order ? `pedido ${formatOrderNumber(order.id)}` : 'recebidos'
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
}));

// Registra o arquivo depois que o upload terminou. Se já existir outro com o
// mesmo nome no mesmo pedido, o antigo é substituído (o CorelDRAW salva várias
// vezes e não queremos 15 cópias do mesmo trabalho).
app.post('/api/uploads/register', h(async (req, res) => {
  const fileId = req.body?.file_id;
  if (!fileId) return res.status(400).json({ error: 'Informe o file_id do Drive.' });
  const meta = await getFileMeta(fileId);
  const order = req.body?.order_id ? await getOrder(req.body.order_id) : null;

  if (order) {
    const { rows: previous } = await q(
      'SELECT * FROM attachments WHERE order_id = $1 AND name = $2 AND drive_file_id <> $3',
      [order.id, meta.name, meta.id]
    );
    for (const old of previous) {
      try {
        await deleteFile(old.drive_file_id);
      } catch (err) {
        console.error('Falha ao excluir versão anterior no Drive:', err.message);
      }
      await q('DELETE FROM attachments WHERE id = $1', [old.id]);
    }
    const { rows } = await q(
      `INSERT INTO attachments (order_id, drive_file_id, name, mime_type, size, web_view_link, category)
       VALUES ($1, $2, $3, $4, $5, $6, 'arte') RETURNING *`,
      [order.id, meta.id, meta.name, meta.mimeType || null, meta.size ? Number(meta.size) : null, meta.webViewLink || null]
    );
    return res.status(201).json({ ...rows[0], replaced: previous.length, order_number: formatOrderNumber(order.id) });
  }

  const { rows } = await q(
    `INSERT INTO chat_files (phone, chat_name, drive_file_id, name, mime_type, size, web_view_link)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [
      'arquivo-local',
      req.body?.source || 'Computador',
      meta.id,
      meta.name,
      meta.mimeType || null,
      meta.size ? Number(meta.size) : null,
      meta.webViewLink || null
    ]
  );
  res.status(201).json(rows[0]);
}));

// ---------- Configurações ----------

// ---------- Hermes: painel de controle (login do sistema) ----------

app.get('/api/hermes/config', h(async (req, res) => {
  const s = await getSettings();
  const { rows } = await q('SELECT COUNT(*)::int AS n FROM hermes_events');
  res.json({
    enabled: s.hermes_enabled === '1',
    token: s.hermes_token || '',
    webhook_url: s.hermes_webhook_url || '',
    ai_url: s.hermes_ai_url || '',
    ai_key_set: Boolean(s.hermes_ai_key || process.env.HERMES_AI_KEY || process.env.HERMES_CLAUDE_KEY),
    engine: s.bot_engine === 'hermes' ? 'hermes' : 'off',
    base_url: baseUrl(req),
    endpoints: {
      ping: `${baseUrl(req)}/api/hermes/ping`,
      tools: `${baseUrl(req)}/api/hermes/tools`,
      call: `${baseUrl(req)}/api/hermes/call`
    },
    tools: TOOLS.map((t) => ({ name: t.name, description: t.description })),
    eventos: rows[0]?.n || 0
  });
}));

app.put('/api/hermes/config', h(async (req, res) => {
  const body = req.body || {};
  const patch = {};
  if ('enabled' in body) patch.hermes_enabled = body.enabled ? '1' : '0';
  if ('webhook_url' in body) patch.hermes_webhook_url = String(body.webhook_url || '').trim();
  if ('ai_url' in body) patch.hermes_ai_url = String(body.ai_url || '').trim();
  if ('ai_key' in body) patch.hermes_ai_key = String(body.ai_key || '').trim();
  if ('engine' in body) {
    if (!['hermes', 'off'].includes(body.engine)) {
      return res.status(400).json({ error: 'Pré-atendimento inválido. Use: hermes ou off.' });
    }
    patch.bot_engine = body.engine;
  }
  await setSettings(patch);
  res.json({ ok: true });
}));

// Gera uma chave nova (a antiga para de funcionar na hora).
app.post('/api/hermes/rotate-token', h(async (req, res) => {
  const token = crypto.randomBytes(24).toString('hex');
  await setSettings({ hermes_token: token });
  res.json({ token });
}));

// ---------- Muse: chave própria para o agente da Meta ----------
// Usa as mesmas rotas do Hermes (/api/hermes/ping, tools, call, arquivo).

app.get('/api/muse/config', h(async (req, res) => {
  const s = await getSettings();
  res.json({
    enabled: s.muse_enabled === '1',
    token: s.muse_token || '',
    endpoints: {
      ping: `${baseUrl(req)}/api/hermes/ping`,
      tools: `${baseUrl(req)}/api/hermes/tools`,
      call: `${baseUrl(req)}/api/hermes/call`,
      arquivo: `${baseUrl(req)}/api/hermes/arquivo?ref=`
    }
  });
}));

app.put('/api/muse/config', h(async (req, res) => {
  const body = req.body || {};
  if ('enabled' in body) await setSettings({ muse_enabled: body.enabled ? '1' : '0' });
  res.json({ ok: true });
}));

app.post('/api/muse/rotate-token', h(async (req, res) => {
  const token = crypto.randomBytes(24).toString('hex');
  await setSettings({ muse_token: token });
  res.json({ token });
}));

// Bate na VPS para conferir se o webhook do Hermes responde.
app.post('/api/hermes/test', h(async (req, res) => {
  const s = await getSettings();
  if (!s.hermes_webhook_url) return res.status(400).json({ error: 'Informe a URL do webhook do Hermes.' });
  if (s.hermes_enabled !== '1') return res.status(400).json({ error: 'Ligue a conexão com o Hermes antes de testar.' });
  res.json(await notifyHermes('teste', { mensagem: 'Teste de conexão do sistema Classul.' }));
}));

app.get('/api/hermes/events', h(async (req, res) => {
  const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));
  const { rows } = await q('SELECT * FROM hermes_events ORDER BY id DESC LIMIT $1', [limit]);
  res.json(rows);
}));

// Chaves sensíveis das abas com trava por PIN (Finanças e Ideal) nunca saem
// pela rota geral de configurações.
const FINANCE_SECRET_KEYS = ['finance_pin_hash', 'pluggy_client_id', 'pluggy_client_secret', 'lucas_pin_hash', 'ideal_sync_key_hash'];

app.get('/api/settings', h(async (req, res) => {
  const all = await getSettings();
  for (const k of FINANCE_SECRET_KEYS) delete all[k];
  res.json(all);
}));

app.put('/api/settings', h(async (req, res) => res.json(await setSettings(req.body || {}))));

// ---------- Mimaki (impressora UV) ----------
registerMimakiRoutes(app, h);

// ---------- Evolution API (utilitários) ----------

app.get('/api/evolution/instances', h(async (req, res) => {
  try {
    res.json(await fetchInstances());
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
}));

app.post('/api/evolution/test', h(async (req, res) => {
  const phone = normalizePhone(req.body?.number);
  if (!phone) return res.status(400).json({ error: 'Informe um número de telefone válido.' });
  try {
    await sendText(phone, req.body?.text || '✅ Teste de conexão do sistema Classul. Tudo funcionando!');
    res.json({ ok: true, phone });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
}));

export default app;

import pg from 'pg';
import crypto from 'crypto';
import { DEFAULT_QUICK_MESSAGES, DEFAULT_CATALOG } from './default-content.js';
import { ROTEIRO_ATENDIMENTO } from './atendimento.js';

export const STATUSES = ['novo', 'producao', 'pronto', 'entregue'];

const DEFAULT_SETTINGS_KEYS = [
  'plate_send_image',
  'google_plates_folder_id',
  // Agentes (tela Atendimento): pasta dos arquivos e a fase do atendente (arte vai direto ao cliente?).
  'google_agents_folder_id',
  'atendente_arte_automatica',
  'atendente_arte_pelo_mac',
  'evolution_url',
  'evolution_apikey',
  'evolution_instance',
  'msg_pronto_enabled',
  'msg_pronto_template',
  'msg_entregue_enabled',
  'msg_entregue_template',
  'google_client_id',
  'google_client_secret',
  'google_refresh_token',
  'google_folder_id',
  'google_photos_folder_id',
  'google_inbox_folder_id',
  'bot_enabled',
  'openai_api_key',
  'openai_model',
  'bot_test_number',
  'bot_ignore_numbers',
  'bot_products',
  'bot_system_prompt',
  'bot_webhook_secret',
  // Hermes: bot próprio rodando na VPS, que controla o sistema por ferramentas.
  'bot_engine',
  'hermes_enabled',
  'hermes_token',
  'hermes_webhook_url',
  // Orçamento em PDF pela extensão: rota de texto do Hermes (assinatura da OpenAI do Lucas).
  'hermes_ai_url',
  'hermes_ai_key',
  // Muse (agente da Meta): mesmas ferramentas do Hermes, com chave e interruptor próprios.
  'muse_enabled',
  'muse_token'
];

const DEFAULT_BOT_PRODUCTS =
  '- Placa de homenagem (tamanhos: 9x14, 12x17, 14x20, 16x25, 20x30 cm)\n' +
  '- Tarjeta plaqueta do Exército Brasileiro (EB) — plaqueta militar de identificação\n' +
  '- Placa de inauguração\n' +
  '- Placa em quadro (quadro de parede)\n' +
  '- Placa para jazigo\n' +
  '- Placa em aço inox escovado\n' +
  '- Pins e botons\n' +
  '- Estojo luxo de veludo — vendido também SOZINHO, sem placa (cores: preto, azul e vermelho; tamanhos para placas de 9x14, 12x17, 14x20, 16x25 e 20x30 cm)';

// O roteiro mora em lib/atendimento.js (bot interno e Hermes usam o mesmo).
export const DEFAULT_BOT_PROMPT = ROTEIRO_ATENDIMENTO;

function defaultSettings() {
  return {
    evolution_url: process.env.EVOLUTION_URL || '',
    evolution_apikey: process.env.EVOLUTION_APIKEY || '',
    evolution_instance: process.env.EVOLUTION_INSTANCE || '',
    msg_pronto_enabled: '1',
    msg_pronto_template:
      'Olá {nome}! 🎉\n\nSeu pedido {pedido} está PRONTO!\n\n🔑 Código de retirada: {codigo}\nInforme esse código na hora de pegar o pedido.\n\nJá pode combinar a retirada ou aguardar o envio. Qualquer dúvida estamos à disposição.\n\n— Classul',
    msg_entregue_enabled: '1',
    msg_entregue_template:
      'Olá {nome}! ✅\n\nSeu pedido {pedido} foi enviado/entregue.\n\nAgradecemos muito pela preferência! Se puder, deixe sua avaliação no Google, isso nos ajuda demais:\n🔗 https://g.page/r/CdrHqDugZPp5EBE/review\n\n— Classul',
    google_client_id: process.env.GOOGLE_CLIENT_ID || '',
    google_client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
    google_refresh_token: '',
    google_folder_id: '',
    google_photos_folder_id: '',
    google_inbox_folder_id: '',
    bot_enabled: '0',
    openai_api_key: process.env.OPENAI_API_KEY || '',
    openai_model: 'gpt-4o-mini',
    bot_test_number: '',
    // Números que o pré-atendimento nunca responde (família, fornecedores), um por linha.
    bot_ignore_numbers: '',
    bot_products: DEFAULT_BOT_PRODUCTS,
    bot_system_prompt: DEFAULT_BOT_PROMPT,
    bot_webhook_secret: crypto.randomBytes(16).toString('hex'),
    // 'interno' = bot de IA deste sistema; 'hermes' = o bot da VPS assume; 'off' = ninguém responde.
    bot_engine: 'off',
    hermes_enabled: '0',
    hermes_token: crypto.randomBytes(24).toString('hex'),
    hermes_webhook_url: '',
    hermes_ai_url: '',
    hermes_ai_key: '',
    muse_enabled: '0',
    muse_token: crypto.randomBytes(24).toString('hex')
  };
}

let pool = null;

// Hook usado apenas pelos testes (pg-mem).
export function _setPoolForTests(testPool) {
  pool = testPool;
}

export function getPool() {
  if (!pool) {
    const connectionString =
      process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.POSTGRES_PRISMA_URL;
    if (!connectionString) {
      throw new Error(
        'Banco de dados não configurado. Crie um Postgres (Storage → Neon) na Vercel ou defina DATABASE_URL.'
      );
    }
    pool = new pg.Pool({
      connectionString,
      max: 3,
      ssl: /localhost|127\.0\.0\.1/.test(connectionString) ? undefined : { rejectUnauthorized: false }
    });
  }
  return pool;
}

export const q = (text, params) => getPool().query(text, params);

let readyPromise = null;

// Garante o schema uma vez por cold start da função.
export function ensureSchema() {
  if (!readyPromise) {
    readyPromise = initSchema().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

async function initSchema() {
  await q(`
    CREATE TABLE IF NOT EXISTS orders (
      id SERIAL PRIMARY KEY,
      customer_name TEXT NOT NULL,
      phone TEXT,
      description TEXT,
      product_type TEXT,
      case_color TEXT,
      value TEXT,
      due_date TEXT,
      status TEXT NOT NULL DEFAULT 'novo',
      archived INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q(`
    CREATE TABLE IF NOT EXISTS message_log (
      id SERIAL PRIMARY KEY,
      order_id INTEGER NOT NULL,
      status_trigger TEXT NOT NULL,
      phone TEXT,
      body TEXT,
      success INTEGER NOT NULL DEFAULT 0,
      error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT ''
    )
  `);
  await q(`
    CREATE TABLE IF NOT EXISTS clients (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT,
      email TEXT,
      company TEXT,
      notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q(`
    CREATE TABLE IF NOT EXISTS attachments (
      id SERIAL PRIMARY KEY,
      order_id INTEGER NOT NULL,
      drive_file_id TEXT NOT NULL,
      name TEXT NOT NULL,
      mime_type TEXT,
      size BIGINT,
      web_view_link TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q(`
    CREATE TABLE IF NOT EXISTS bot_conversations (
      id SERIAL PRIMARY KEY,
      phone TEXT UNIQUE NOT NULL,
      push_name TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      handled_reason TEXT,
      handled_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q(`
    CREATE TABLE IF NOT EXISTS bot_messages (
      id SERIAL PRIMARY KEY,
      phone TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT,
      wa_message_id TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q(`
    CREATE TABLE IF NOT EXISTS employees (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      color TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  // Aparelhos conectados com nome + PIN (lib/login.js). Guarda só o hash do token.
  await q(`
    CREATE TABLE IF NOT EXISTS employee_sessions (
      token_hash TEXT PRIMARY KEY,
      employee_id INTEGER NOT NULL,
      device TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_seen_at TIMESTAMPTZ NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL
    )
  `);
  await q(`
    CREATE TABLE IF NOT EXISTS order_comments (
      id SERIAL PRIMARY KEY,
      order_id INTEGER NOT NULL,
      author TEXT,
      body TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q(`
    CREATE TABLE IF NOT EXISTS chat_assignments (
      phone TEXT PRIMARY KEY,
      employee TEXT,
      status TEXT,
      note TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  // Nome da conversa no WhatsApp → telefone, descoberto pela extensão ao abrir
  // os dados do contato. Compartilhado: um PC descobre, todos passam a saber.
  await q(`
    CREATE TABLE IF NOT EXISTS chat_contacts (
      chat_name TEXT PRIMARY KEY,
      phone TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  // Leads do site: cada clique num botão de WhatsApp vira uma linha aqui.
  await q(`
    CREATE TABLE IF NOT EXISTS leads (
      id SERIAL PRIMARY KEY,
      page TEXT,
      label TEXT,
      referrer TEXT,
      user_agent TEXT,
      utm_source TEXT,
      utm_medium TEXT,
      utm_campaign TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q('CREATE INDEX IF NOT EXISTS idx_leads_created_at ON leads (created_at)');
  await q(`
    CREATE TABLE IF NOT EXISTS plate_designs (
      id SERIAL PRIMARY KEY,
      token TEXT NOT NULL UNIQUE,
      data TEXT NOT NULL,
      jpg_file_id TEXT NOT NULL,
      svg_file_id TEXT NOT NULL,
      logo_file_id TEXT,
      logo_mime TEXT,
      ip_hash TEXT,
      page TEXT,
      utm_source TEXT,
      utm_campaign TEXT,
      phone TEXT,
      push_name TEXT,
      image_sent_at TIMESTAMPTZ,
      image_error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q('CREATE INDEX IF NOT EXISTS idx_plate_designs_created_at ON plate_designs (created_at)');
  await q('ALTER TABLE plate_designs ADD COLUMN IF NOT EXISTS logo2_file_id TEXT');
  await q('ALTER TABLE plate_designs ADD COLUMN IF NOT EXISTS logo2_mime TEXT');
  await q('ALTER TABLE plate_designs ADD COLUMN IF NOT EXISTS foto_file_id TEXT');
  await q('ALTER TABLE plate_designs ADD COLUMN IF NOT EXISTS arte_file_id TEXT');
  // Finanças pessoais (Open Finance via Pluggy): cada banco/cartão conectado é um "item".
  await q(`
    CREATE TABLE IF NOT EXISTS finance_items (
      item_id TEXT PRIMARY KEY,
      connector_name TEXT,
      connector_image TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  // Conteúdo servido à extensão (editável pela aba Extensão do sistema).
  await q(`
    CREATE TABLE IF NOT EXISTS quick_messages (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q(`
    CREATE TABLE IF NOT EXISTS photo_sets (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q(`
    CREATE TABLE IF NOT EXISTS photos (
      id SERIAL PRIMARY KEY,
      set_id INTEGER NOT NULL,
      drive_file_id TEXT NOT NULL,
      name TEXT NOT NULL,
      mime_type TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await q(`
    CREATE TABLE IF NOT EXISTS catalog_products (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      short_label TEXT,
      has_size INTEGER NOT NULL DEFAULT 0,
      is_case INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1
    )
  `);

  // Conversas acompanhadas: só as marcadas por você são observadas e analisadas.
  await q(`
    CREATE TABLE IF NOT EXISTS watched_chats (
      phone TEXT PRIMARY KEY,
      chat_name TEXT,
      added_by TEXT,
      last_message_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  // Histórico bruto da conversa acompanhada (o bot não responde nada aqui).
  await q(`
    CREATE TABLE IF NOT EXISTS chat_messages (
      id SERIAL PRIMARY KEY,
      phone TEXT NOT NULL,
      wa_message_id TEXT,
      from_me INTEGER NOT NULL DEFAULT 0,
      push_name TEXT,
      body TEXT,
      media_type TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  // Arquivo recebido no WhatsApp que ainda não tem pedido para morar.
  await q(`
    CREATE TABLE IF NOT EXISTS chat_files (
      id SERIAL PRIMARY KEY,
      phone TEXT NOT NULL,
      chat_name TEXT,
      drive_file_id TEXT NOT NULL,
      name TEXT NOT NULL,
      mime_type TEXT,
      size BIGINT,
      web_view_link TEXT,
      attached_order_id INTEGER,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);

  // Sugestões que o analista gera lendo a conversa acompanhada.
  // Nada entra no quadro sozinho: tudo espera sua confirmação.
  await q(`
    CREATE TABLE IF NOT EXISTS order_suggestions (
      id SERIAL PRIMARY KEY,
      phone TEXT NOT NULL,
      chat_name TEXT,
      order_id INTEGER,
      kind TEXT NOT NULL DEFAULT 'novo_pedido',
      stage TEXT,
      status TEXT NOT NULL DEFAULT 'pendente',
      summary TEXT,
      data TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      resolved_at TIMESTAMPTZ,
      resolved_by TEXT
    )
  `);

  // Registro das duas mãos da conversa com o Hermes: o que ele pediu ao sistema
  // e o que o sistema avisou para ele.
  await q(`
    CREATE TABLE IF NOT EXISTS hermes_events (
      id SERIAL PRIMARY KEY,
      direction TEXT NOT NULL,
      name TEXT NOT NULL,
      args TEXT,
      result TEXT,
      ok INTEGER NOT NULL DEFAULT 1,
      error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);

  // Quem fez o quê em cada pedido (lib/historico.js).
  await q(`
    CREATE TABLE IF NOT EXISTS order_events (
      id SERIAL PRIMARY KEY,
      order_id INTEGER NOT NULL,
      tipo TEXT NOT NULL,
      autor TEXT,
      dados TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);

  for (const ddl of [
    'ALTER TABLE orders ADD COLUMN IF NOT EXISTS client_id INTEGER',
    'ALTER TABLE orders ADD COLUMN IF NOT EXISTS drive_folder_id TEXT',
    'ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ',
    "ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'pendente'",
    'ALTER TABLE orders ADD COLUMN IF NOT EXISTS pickup_code TEXT',
    'ALTER TABLE orders ADD COLUMN IF NOT EXISTS pickup_time TEXT',
    // Venda de estojo avulso (sem placa) e o tamanho de placa que o estojo comporta.
    'ALTER TABLE orders ADD COLUMN IF NOT EXISTS case_only INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE orders ADD COLUMN IF NOT EXISTS case_size TEXT',
    // Tamanho vale para qualquer pedido: da placa, ou da placa que cabe no estojo avulso.
    'ALTER TABLE orders ADD COLUMN IF NOT EXISTS size TEXT',
    'UPDATE orders SET size = case_size WHERE size IS NULL AND case_size IS NOT NULL',
    // Produto vendido (catálogo do site). O antigo case_only vira o produto "Estojo avulso".
    'ALTER TABLE orders ADD COLUMN IF NOT EXISTS product TEXT',
    "UPDATE orders SET product = 'Estojo avulso' WHERE product IS NULL AND case_only = 1",
    'ALTER TABLE orders ADD COLUMN IF NOT EXISTS created_by TEXT',
    'ALTER TABLE orders ADD COLUMN IF NOT EXISTS updated_by TEXT',
    // Desde quando está na etapa atual. Vazio nos pedidos que não mudaram depois desta coluna.
    'ALTER TABLE orders ADD COLUMN IF NOT EXISTS etapa_desde TIMESTAMPTZ',
    // Até quando cada pessoa já viu as novidades da tela Hoje.
    'ALTER TABLE employees ADD COLUMN IF NOT EXISTS novidades_ate TIMESTAMPTZ',
    'ALTER TABLE employees ADD COLUMN IF NOT EXISTS pin_hash TEXT',
    'ALTER TABLE employees ADD COLUMN IF NOT EXISTS pin_fails INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE employees ADD COLUMN IF NOT EXISTS pin_locked_until TIMESTAMPTZ',
    'ALTER TABLE chat_assignments ADD COLUMN IF NOT EXISTS chat_name TEXT',
    "ALTER TABLE attachments ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'arquivo'",
    'ALTER TABLE finance_items ADD COLUMN IF NOT EXISTS label TEXT',
    'ALTER TABLE leads ADD COLUMN IF NOT EXISTS utm_source TEXT',
    'ALTER TABLE leads ADD COLUMN IF NOT EXISTS utm_medium TEXT',
    'ALTER TABLE leads ADD COLUMN IF NOT EXISTS utm_campaign TEXT',
    'ALTER TABLE watched_chats ADD COLUMN IF NOT EXISTS last_analysis_at TIMESTAMPTZ'
  ]) {
    try {
      await q(ddl);
    } catch {
      try {
        await q(ddl.replace(' IF NOT EXISTS', ''));
      } catch {
        // coluna já existe
      }
    }
  }
  // Pacote do Conector Mimaki, em partes conferidas por SHA-256 (lib/mimaki.js).
  await q('CREATE TABLE IF NOT EXISTS mimaki_conector (sha256 TEXT PRIMARY KEY, dados TEXT NOT NULL)');
  // Histórico da aba Mimaki. A chave é criada na tela, para repetir o envio sem duplicar.
  await q(`CREATE TABLE IF NOT EXISTS mimaki_impressoes (
    id TEXT PRIMARY KEY,
    nome TEXT NOT NULL,
    situacao TEXT NOT NULL,
    inicio TIMESTAMPTZ NOT NULL,
    duracao INTEGER,
    largura DOUBLE PRECISION NOT NULL,
    altura DOUBLE PRECISION NOT NULL,
    copias INTEGER NOT NULL,
    ajustes TEXT NOT NULL,
    miniatura TEXT NOT NULL DEFAULT '',
    erro TEXT NOT NULL DEFAULT '',
    usuario TEXT NOT NULL DEFAULT ''
  )`);
  await q('CREATE INDEX IF NOT EXISTS idx_mimaki_impressoes_inicio ON mimaki_impressoes (inicio)');
  // Índices das consultas mais repetidas: quadro, pedido aberto e histórico do cliente.
  await q('CREATE INDEX IF NOT EXISTS idx_orders_archived ON orders (archived)');
  await q('CREATE INDEX IF NOT EXISTS idx_orders_client_id ON orders (client_id)');
  await q('CREATE INDEX IF NOT EXISTS idx_attachments_order_id ON attachments (order_id)');
  await q('CREATE INDEX IF NOT EXISTS idx_message_log_order_id ON message_log (order_id)');
  await q('CREATE INDEX IF NOT EXISTS idx_order_comments_order_id ON order_comments (order_id)');
  await q('CREATE INDEX IF NOT EXISTS idx_order_events_order_id ON order_events (order_id)');
  await q('CREATE INDEX IF NOT EXISTS idx_order_events_created_at ON order_events (created_at)');

  // Uma consulta só: isto roda a cada vez que a função acorda.
  const padroes = Object.entries(defaultSettings());
  const marcas = padroes.map((_, i) => `($${i * 2 + 1}, $${i * 2 + 2})`).join(', ');
  await q(`INSERT INTO settings (key, value) VALUES ${marcas} ON CONFLICT (key) DO NOTHING`, padroes.flat());

  // Semeia o conteúdo da extensão só se as tabelas estiverem vazias — depois
  // disso, quem manda é o que o usuário editou no sistema.
  const { rows: qmCount } = await q('SELECT COUNT(*)::int AS n FROM quick_messages');
  if (!qmCount[0].n) {
    for (const [i, m] of DEFAULT_QUICK_MESSAGES.entries()) {
      await q('INSERT INTO quick_messages (title, body, sort_order) VALUES ($1, $2, $3)', [m.title, m.text, i]);
    }
  }
  const { rows: catCount } = await q('SELECT COUNT(*)::int AS n FROM catalog_products');
  if (!catCount[0].n) {
    for (const [i, p] of DEFAULT_CATALOG.entries()) {
      await q(
        'INSERT INTO catalog_products (name, short_label, has_size, is_case, sort_order) VALUES ($1, $2, $3, $4, $5)',
        [p.name, p.short_label, p.has_size, p.is_case, i]
      );
    }
  }
}

export async function getSettings() {
  const { rows } = await q('SELECT key, value FROM settings');
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export async function setSettings(partial) {
  for (const [key, value] of Object.entries(partial)) {
    if (!DEFAULT_SETTINGS_KEYS.includes(key)) continue;
    await q(
      'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
      [key, String(value ?? '')]
    );
  }
  return getSettings();
}

const TOKEN_KEY = 'classul_token';
const USER_KEY = 'classul_user';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setToken(token) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
  // quem entrar depois não herda Finanças, Notas e Ideal já destravados
  [NFE_TOKEN_KEY, FINANCE_TOKEN_KEY, IDEAL_TOKEN_KEY].forEach((k) => sessionStorage.removeItem(k));
  // nem os e-mails que ficaram guardados neste aparelho
  window.dispatchEvent(new Event('classul-saiu'));
  window.indexedDB?.deleteDatabase('classul-emails');
}

// Entrou com nome + PIN (sessão) ou com a senha geral?
export const entrouComPin = () => getToken().startsWith('cls_');

// Nomes com PIN já vistos neste aparelho: a tela de login mostra para tocar.
// Ficam só aqui; o servidor não revela a lista para quem não entrou.
const NOMES_KEY = 'classul_login_nomes';
export function nomesDoAparelho() {
  try {
    const nomes = JSON.parse(localStorage.getItem(NOMES_KEY));
    return Array.isArray(nomes) ? nomes.filter((n) => typeof n === 'string') : [];
  } catch {
    return [];
  }
}
export const guardarNomes = (nomes) => localStorage.setItem(NOMES_KEY, JSON.stringify([...new Set(nomes)]));

export async function entrarComPin(nome, pin) {
  const res = await fetch('/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nome, pin })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Não foi possível entrar agora.');
  setToken(data.token);
  setUser(data.nome);
  guardarNomes([...nomesDoAparelho(), data.nome]);
}

export function sairDoSistema() {
  if (entrouComPin()) {
    // encerra a sessão no servidor sem segurar a tela
    request('/api/login/sair', { method: 'POST' }).catch(() => {});
    setUser('');
  }
  clearToken();
}

export function getUser() {
  return localStorage.getItem(USER_KEY) || '';
}

export function setUser(name) {
  if (name) localStorage.setItem(USER_KEY, name);
  else localStorage.removeItem(USER_KEY);
  window.dispatchEvent(new Event('classul-user-changed'));
}

export class AuthError extends Error {}
// Lançado quando o PIN das finanças é exigido/expirou (403 com finance_locked).
export class FinanceLockError extends Error {}
// Lançado quando a senha do Ideal é exigida/expirou (403 com ideal_locked).
export class IdealLockError extends Error {}
// Lançado quando o PIN da aba Notas é exigido/expirou (403 com nfe_locked).
export class NfeLockError extends Error {}

const NFE_TOKEN_KEY = 'classul_nfe_token';
export function getNfeToken() {
  return sessionStorage.getItem(NFE_TOKEN_KEY) || '';
}
export function setNfeToken(token) {
  if (token) sessionStorage.setItem(NFE_TOKEN_KEY, token);
  else sessionStorage.removeItem(NFE_TOKEN_KEY);
}

const FINANCE_TOKEN_KEY = 'classul_finance_token';
export function getFinanceToken() {
  return sessionStorage.getItem(FINANCE_TOKEN_KEY) || '';
}
export function setFinanceToken(token) {
  if (token) sessionStorage.setItem(FINANCE_TOKEN_KEY, token);
  else sessionStorage.removeItem(FINANCE_TOKEN_KEY);
}

const IDEAL_TOKEN_KEY = 'classul_ideal_token';
export function getIdealToken() {
  return sessionStorage.getItem(IDEAL_TOKEN_KEY) || '';
}
export function setIdealToken(token) {
  if (token) sessionStorage.setItem(IDEAL_TOKEN_KEY, token);
  else sessionStorage.removeItem(IDEAL_TOKEN_KEY);
}

async function request(path, options = {}) {
  const user = getUser();
  const res = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${getToken()}`,
      ...(user ? { 'X-Classul-User': user } : {}),
      ...(options.headers || {})
    }
  });
  if (res.status === 401) throw new AuthError('Sessão inválida');
  const data = await res.json().catch(() => ({}));
  if (res.status === 403 && data.finance_locked) throw new FinanceLockError(data.error || 'Finanças bloqueadas');
  if (res.status === 403 && data.ideal_locked) throw new IdealLockError(data.error || 'Área bloqueada');
  if (res.status === 403 && data.nfe_locked) throw new NfeLockError(data.error || 'Notas bloqueadas');
  if (!res.ok) throw Object.assign(new Error(data.error || `Erro ${res.status}`), { status: res.status });
  return data;
}

// Como request(), mas envia o finance token da aba de Finanças.
function financeRequest(path, options = {}) {
  return request(path, {
    ...options,
    headers: { 'X-Finance-Token': getFinanceToken(), ...(options.headers || {}) }
  });
}

// Como request(), mas envia o token da senha do Ideal.
function idealRequest(path, options = {}) {
  return request(path, {
    ...options,
    headers: { 'X-Ideal-Token': getIdealToken(), ...(options.headers || {}) }
  });
}

// Como request(), mas envia o token da aba Notas.
function nfeRequest(path, options = {}) {
  return request(path, {
    ...options,
    headers: { 'X-Nfe-Token': getNfeToken(), ...(options.headers || {}) }
  });
}

// Baixa um arquivo da aba Notas (PDF/XML) como Blob.
async function nfeBlob(path) {
  const user = getUser();
  const res = await fetch(path, {
    headers: {
      Authorization: `Bearer ${getToken()}`,
      'X-Nfe-Token': getNfeToken(),
      ...(user ? { 'X-Classul-User': user } : {})
    }
  });
  if (res.status === 401) throw new AuthError('Sessão inválida');
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    if (res.status === 403 && data.nfe_locked) throw new NfeLockError(data.error);
    throw new Error(data.error || `Erro ${res.status}`);
  }
  return res.blob();
}

const json = (body) => JSON.stringify(body);

// Sem resposta clara do servidor (internet caiu, erro 5xx): a nota PODE ter sido emitida.
export const envioIncerto = (err) =>
  !(err instanceof AuthError || err instanceof NfeLockError) && (!err.status || err.status >= 500);

export const nfeApi = {
  status: () => request('/api/nfe/status'),
  setPin: (pin, currentPin) => request('/api/nfe/pin', { method: 'POST', body: json({ pin, current_pin: currentPin }) }),
  unlock: (pin) => request('/api/nfe/unlock', { method: 'POST', body: json({ pin }) }),
  config: () => nfeRequest('/api/nfe/config'),
  saveConfig: (data) => nfeRequest('/api/nfe/config', { method: 'PUT', body: json(data) }),
  saveCert: (pfx, senha) => nfeRequest('/api/nfe/certificado', { method: 'POST', body: json({ pfx, senha }) }),
  sefazStatus: () => nfeRequest('/api/nfe/sefaz-status'),
  saveLogo: (imagem) => nfeRequest('/api/nfe/logo', { method: 'POST', body: json({ imagem }) }),
  logo: () => nfeBlob('/api/nfe/logo'),
  produtos: () => nfeRequest('/api/nfe/produtos'),
  saveProduto: (id, data) =>
    nfeRequest(id ? `/api/nfe/produtos/${id}` : '/api/nfe/produtos', { method: id ? 'PUT' : 'POST', body: json(data) }),
  clientes: (q = '') => nfeRequest(`/api/nfe/clientes${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  saveCliente: (id, data) =>
    nfeRequest(id ? `/api/nfe/clientes/${id}` : '/api/nfe/clientes', { method: id ? 'PUT' : 'POST', body: json(data) }),
  buscarIE: (cnpj, uf) => nfeRequest(`/api/nfe/buscar-ie?cnpj=${cnpj}&uf=${uf}`),
  ultimaDoCliente: (id) => nfeRequest(`/api/nfe/clientes/${id}/ultima`),
  copiaNota: (id) => nfeRequest(`/api/nfe/notas/${id}/copia`),
  resumo: (ambiente) => nfeRequest(`/api/nfe/resumo${ambiente ? `?ambiente=${ambiente}` : ''}`),
  totais: (params = {}) => nfeRequest(`/api/nfe/notas/totais?${new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null))}`),
  numerosPulados: () => nfeRequest('/api/nfe/numeros-pulados'),
  notas: (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();
    return nfeRequest(`/api/nfe/notas${qs ? `?${qs}` : ''}`);
  },
  nota: (id) => nfeRequest(`/api/nfe/notas/${id}`),
  emitir: (data) => nfeRequest('/api/nfe/emitir', { method: 'POST', body: json(data) }),
  consultar: (id) => nfeRequest(`/api/nfe/notas/${id}/consultar`, { method: 'POST' }),
  cancelar: (id, justificativa) => nfeRequest(`/api/nfe/notas/${id}/cancelar`, { method: 'POST', body: json({ justificativa }) }),
  cce: (id, correcao) => nfeRequest(`/api/nfe/notas/${id}/cce`, { method: 'POST', body: json({ correcao }) }),
  whatsapp: (id, telefone, mensagem) =>
    nfeRequest(`/api/nfe/notas/${id}/whatsapp`, { method: 'POST', body: json({ telefone, mensagem }) }),
  danfe: (id) => nfeBlob(`/api/nfe/notas/${id}/danfe`),
  xml: (id) => nfeBlob(`/api/nfe/notas/${id}/xml`),
  eventoXml: (id) => nfeBlob(`/api/nfe/eventos/${id}/xml`),
  eventoPdf: (id) => nfeBlob(`/api/nfe/eventos/${id}/pdf`),
  mesZip: (mes, ambiente) => nfeBlob(`/api/nfe/mes/${mes}/zip?ambiente=${ambiente}`),
  inutilizar: (data) => nfeRequest('/api/nfe/inutilizar', { method: 'POST', body: json(data) }),
  inutilizacoes: () => nfeRequest('/api/nfe/inutilizacoes'),
  consultarChave: (chave) => nfeRequest('/api/nfe/consultar-chave', { method: 'POST', body: json({ chave }) }),
  importar: (lote) => nfeRequest('/api/nfe/importar', { method: 'POST', body: json(lote) })
};

// Faturamento: só precisa do login (as notas autorizadas já foram emitidas com o PIN).
export const faturamentoApi = {
  painel: (filtros = {}) => {
    const qs = new URLSearchParams(Object.entries(filtros).filter(([, v]) => v !== '' && v != null)).toString();
    return request(`/api/faturamento${qs ? `?${qs}` : ''}`);
  }
};

export const api = {
  painel: () => request('/api/painel'),
  novidades: (visto = '') => request(`/api/novidades${visto ? `?visto=${encodeURIComponent(visto)}` : ''}`),
  novidadesVistas: (ate) => request('/api/novidades/visto', { method: 'PUT', body: json({ ate }) }),
  historico: (id) => request(`/api/orders/${id}/historico`),
  listChats: () => request('/api/chats'),
  listOrders: (archived = false) => request(`/api/orders${archived ? '?archived=1' : ''}`),
  getOrder: (id) => request(`/api/orders/${id}`),
  createOrder: (data) => request('/api/orders', { method: 'POST', body: JSON.stringify(data) }),
  updateOrder: (id, data) => request(`/api/orders/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  moveOrder: (id, status) =>
    request(`/api/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  notifyOrder: (id, status) =>
    request(`/api/orders/${id}/notify`, { method: 'POST', body: JSON.stringify({ status }) }),
  archiveOrder: (id, archived) =>
    request(`/api/orders/${id}/archive`, { method: 'PATCH', body: JSON.stringify({ archived }) }),
  deleteOrder: (id) => request(`/api/orders/${id}`, { method: 'DELETE' }),
  listClients: (search = '') =>
    request(`/api/clients${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  getClient: (id) => request(`/api/clients/${id}`),
  createClient: (data) => request('/api/clients', { method: 'POST', body: JSON.stringify(data) }),
  updateClient: (id, data) => request(`/api/clients/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteClient: (id) => request(`/api/clients/${id}`, { method: 'DELETE' }),
  googleStatus: () => request('/api/google/status'),
  googleAuthUrl: () => request('/api/google/auth-url'),
  createUploadSession: (orderId, meta) =>
    request(`/api/orders/${orderId}/attachments/session`, { method: 'POST', body: JSON.stringify(meta) }),
  registerAttachment: (orderId, fileId, category = 'arquivo') =>
    request(`/api/orders/${orderId}/attachments`, {
      method: 'POST',
      body: JSON.stringify({ file_id: fileId, category })
    }),
  getLeads: () => request('/api/leads'),
  getPlates: () => request('/api/plates'),
  savePlatesSettings: (data) => request('/api/plates-settings', { method: 'PUT', body: JSON.stringify(data) }),
  getPlateArt: async (id) => {
    const res = await fetch(`/api/plates/${id}/file/arte`, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (res.status === 401) throw new AuthError('Sessão inválida');
    if (!res.ok) throw new Error('Não encontrei a arte desta placa.');
    return res.blob();
  },
  savePlatePhoto: (id, jpg) => request(`/api/plates/${id}/foto`, { method: 'POST', body: JSON.stringify({ jpg }) }),
  downloadPlateFile: async (id, kind) => {
    const res = await fetch(`/api/plates/${id}/file/${kind}`, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (res.status === 401) throw new AuthError('Sessão inválida');
    if (!res.ok) throw new Error('Não foi possível baixar o arquivo.');
    const name = (res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/)?.[1] || `placa-${id}.${kind}`;
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  },
  deleteAttachment: (id) => request(`/api/attachments/${id}`, { method: 'DELETE' }),
  getSettings: () => request('/api/settings'),
  saveSettings: (data) => request('/api/settings', { method: 'PUT', body: JSON.stringify(data) }),
  listEmployees: () => request('/api/employees'),
  createEmployee: (data) => request('/api/employees', { method: 'POST', body: JSON.stringify(data) }),
  deleteEmployee: (id, senha) => request(`/api/employees/${id}`, { method: 'DELETE', body: JSON.stringify({ senha }) }),
  definirPin: (id, pin, senha) => request(`/api/employees/${id}/pin`, { method: 'PUT', body: JSON.stringify({ pin, senha }) }),
  removerPin: (id, senha) => request(`/api/employees/${id}/pin`, { method: 'DELETE', body: JSON.stringify({ senha }) }),
  addComment: (orderId, body) =>
    request(`/api/orders/${orderId}/comments`, { method: 'POST', body: JSON.stringify({ body }) }),
  deleteComment: (id) => request(`/api/comments/${id}`, { method: 'DELETE' }),
  botStatus: () => request('/api/bot/status'),
  botSetupWebhook: () => request('/api/bot/setup-webhook', { method: 'POST' }),
  // ---- Hermes (bot na VPS) ----
  hermesConfig: () => request('/api/hermes/config'),
  hermesSaveConfig: (data) => request('/api/hermes/config', { method: 'PUT', body: JSON.stringify(data) }),
  hermesRotateToken: () => request('/api/hermes/rotate-token', { method: 'POST' }),
  hermesTest: () => request('/api/hermes/test', { method: 'POST' }),
  museConfig: () => request('/api/muse/config'),
  museSaveConfig: (data) => request('/api/muse/config', { method: 'PUT', body: JSON.stringify(data) }),
  museRotateToken: () => request('/api/muse/rotate-token', { method: 'POST' }),
  hermesEvents: (limit = 40) => request(`/api/hermes/events?limit=${limit}`),
  // Conteúdo servido à extensão
  getExtensionConfig: () => request('/api/extension/config'),
  listQuickMessages: () => request('/api/quick-messages'),
  createQuickMessage: (data) => request('/api/quick-messages', { method: 'POST', body: JSON.stringify(data) }),
  updateQuickMessage: (id, data) =>
    request(`/api/quick-messages/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteQuickMessage: (id) => request(`/api/quick-messages/${id}`, { method: 'DELETE' }),
  reorderQuickMessages: (ids) => request('/api/quick-messages-order', { method: 'PUT', body: JSON.stringify({ ids }) }),
  listCatalog: () => request('/api/catalog'),
  createCatalogProduct: (data) => request('/api/catalog', { method: 'POST', body: JSON.stringify(data) }),
  updateCatalogProduct: (id, data) => request(`/api/catalog/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteCatalogProduct: (id) => request(`/api/catalog/${id}`, { method: 'DELETE' }),
  listPhotoSets: () => request('/api/photo-sets'),
  createPhotoSet: (name) => request('/api/photo-sets', { method: 'POST', body: JSON.stringify({ name }) }),
  updatePhotoSet: (id, name) => request(`/api/photo-sets/${id}`, { method: 'PUT', body: JSON.stringify({ name }) }),
  deletePhotoSet: (id) => request(`/api/photo-sets/${id}`, { method: 'DELETE' }),
  createPhotoSession: (setId, meta) =>
    request(`/api/photo-sets/${setId}/photos/session`, { method: 'POST', body: JSON.stringify(meta) }),
  registerPhoto: (setId, fileId) =>
    request(`/api/photo-sets/${setId}/photos`, { method: 'POST', body: JSON.stringify({ file_id: fileId }) }),
  deletePhoto: (id) => request(`/api/photos/${id}`, { method: 'DELETE' }),
  // Observador de conversas do WhatsApp
  listWatchedChats: () => request('/api/watched-chats'),
  getWatchedChat: (phone) => request(`/api/watched-chats/${phone}`),
  unwatchChat: (phone) => request(`/api/watched-chats/${phone}`, { method: 'DELETE' }),
  listSuggestions: () => request('/api/suggestions'),
  acceptSuggestion: (id, data = {}) =>
    request(`/api/suggestions/${id}/accept`, { method: 'POST', body: JSON.stringify(data) }),
  dismissSuggestion: (id) => request(`/api/suggestions/${id}/dismiss`, { method: 'POST' }),
  analyzeChat: (phone) => request(`/api/watched-chats/${phone}/analyze`, { method: 'POST' }),
  listInboxFiles: () => request('/api/inbox-files'),
  attachInboxFile: (id, orderId, category = 'arquivo') =>
    request(`/api/inbox-files/${id}/attach`, {
      method: 'POST',
      body: JSON.stringify({ order_id: orderId, category })
    }),
  deleteInboxFile: (id) => request(`/api/inbox-files/${id}`, { method: 'DELETE' }),
  listInstances: () => request('/api/evolution/instances'),
  testMessage: (number) =>
    request('/api/evolution/test', { method: 'POST', body: JSON.stringify({ number }) }),
  // ---- Finanças ----
  financeStatus: () => request('/api/finance/status'),
  financeSetPin: (pin, currentPin) =>
    request('/api/finance/pin', { method: 'POST', body: JSON.stringify({ pin, current_pin: currentPin }) }),
  financeUnlock: (pin) => request('/api/finance/unlock', { method: 'POST', body: JSON.stringify({ pin }) }),
  financeConfig: () => financeRequest('/api/finance/config'),
  financeSaveConfig: (data) => financeRequest('/api/finance/config', { method: 'PUT', body: JSON.stringify(data) }),
  financeConnectToken: (itemId) =>
    financeRequest('/api/finance/connect-token', { method: 'POST', body: JSON.stringify({ item_id: itemId }) }),
  financeAddItem: (itemId) =>
    financeRequest('/api/finance/items', { method: 'POST', body: JSON.stringify({ item_id: itemId }) }),
  financeRenameItem: (itemId, label) =>
    financeRequest(`/api/finance/items/${itemId}`, { method: 'PUT', body: JSON.stringify({ label }) }),
  financeRemoveItem: (itemId) => financeRequest(`/api/finance/items/${itemId}`, { method: 'DELETE' }),
  financeSummary: (days) => financeRequest(`/api/finance/summary${days ? `?days=${days}` : ''}`),
  quoteProdutos: () => request('/api/quotes/produtos'),
  quoteDefaults: () => request('/api/quotes/defaults'),
  quoteAnalyze: (messages, contact) => request('/api/quotes/analyze', { method: 'POST', body: JSON.stringify({ messages, contact }) }),
  quoteTask: (id) => request(`/api/quotes/task/${encodeURIComponent(id)}`),
  quotePdf: (quote) => request('/api/quotes/pdf', { method: 'POST', body: JSON.stringify({ quote }) }),
  // ---- Ideal (área secreta, dados do iPhone) ----
  idealStatus: () => request('/api/ideal/status'),
  idealSetPin: (pin, currentPin) =>
    request('/api/ideal/pin', { method: 'POST', body: JSON.stringify({ pin, current_pin: currentPin }) }),
  idealUnlock: (pin) => request('/api/ideal/unlock', { method: 'POST', body: JSON.stringify({ pin }) }),
  idealSnapshot: () => idealRequest('/api/ideal/snapshot'),
  idealSyncKey: () => idealRequest('/api/ideal/sync-key', { method: 'POST' }),
  idealAction: (type, payload) => idealRequest('/api/ideal/actions', { method: 'POST', body: JSON.stringify({ type, payload }) }),
  idealCancelAction: (id) => idealRequest(`/api/ideal/actions/${id}`, { method: 'DELETE' }),
  // Estudos do Ideal (guardados no sistema): GET sem corpo, POST com corpo.
  idealStudy: (path, body) =>
    idealRequest(`/api/ideal/study${path}`, body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) })
};

// ---- Agentes (chats do Hermes com o Lucas) ----
async function agenteBlob(ref) {
  const res = await fetch(`/api/agentes/arquivo?ref=${encodeURIComponent(ref)}`, {
    headers: { Authorization: `Bearer ${getToken()}` }
  });
  if (res.status === 401) throw new AuthError('Sessão inválida');
  if (!res.ok) throw new Error('Não consegui abrir o arquivo.');
  return res.blob();
}

export const agentesApi = {
  listar: () => request('/api/agentes'),
  mensagens: (slug) => request(`/api/agentes/${encodeURIComponent(slug)}/mensagens`),
  escrever: (slug, texto) => request(`/api/agentes/${encodeURIComponent(slug)}/mensagens`, { method: 'POST', body: json({ texto }) }),
  decidir: (id, decisao, resposta) => request(`/api/agentes/mensagens/${id}/decidir`, { method: 'POST', body: json({ decisao, resposta }) }),
  aprovarNf: (id) => nfeRequest(`/api/agentes/mensagens/${id}/aprovar-nf`, { method: 'POST', body: '{}' }),
  arteAutomatica: (ligado) => request('/api/agentes/arte-automatica', { method: 'PUT', body: json({ ligado }) }),
  artePeloMac: (ligado) => request('/api/agentes/arte-pelo-mac', { method: 'PUT', body: json({ ligado }) }),
  arquivo: agenteBlob,
  // A DANFE (nfe:...) abre pela rota das Notas, que já exige o PIN.
  danfe: (notaId) => nfeBlob(`/api/nfe/notas/${notaId}/danfe`)
};

// ---- Testar atendente (conversas falsas com o Hermes) ----
export const testesApi = {
  listar: () => request('/api/testes'),
  criar: (nome) => request('/api/testes', { method: 'POST', body: json({ nome }) }),
  mensagens: (tel) => request(`/api/testes/${tel}`),
  escrever: (tel, body) => request(`/api/testes/${tel}/mensagens`, { method: 'POST', body: json(body) }),
  apagar: (tel) => request(`/api/testes/${tel}`, { method: 'DELETE' }),
  arquivo: async (id) => {
    const res = await fetch(`/api/testes/arquivo/${id}`, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (res.status === 401) throw new AuthError('Sessão inválida');
    if (!res.ok) throw new Error('Não consegui abrir o arquivo.');
    return res.blob();
  }
};

// ---- Caixa de e-mails @classul.com.br ----
const qs = (o) => new URLSearchParams(o).toString();
export const emailsApi = {
  contas: () => request('/api/emails/contas'),
  editar: (id, dados) => request(`/api/emails/contas/${encodeURIComponent(id)}`, { method: 'PUT', body: json(dados) }),
  listar: (id, { pasta, pular = 0, busca = '', filtro = '', contar = '' }) => request(`/api/emails/${id}/mensagens?${qs({ pasta, pular, busca, filtro, contar })}`),
  novos: (desde) => request(`/api/emails/novos?${qs({ desde })}`),
  previas: (alvos) => request('/api/emails/previas', { method: 'POST', body: json({ alvos }) }),
  contatos: () => request('/api/emails/contatos'),
  pessoa: (email, nome) => request(`/api/emails/pessoa?${qs({ email, nome })}`),
  guardarPessoa: (orderId, email) => request('/api/emails/pessoa', { method: 'POST', body: json({ order_id: orderId, email }) }),
  ler: (id, pasta, uid) => request(`/api/emails/${id}/mensagens/${encodeURIComponent(uid)}?${qs({ pasta })}`),
  agir: (id, dados) => request(`/api/emails/${id}/acoes`, { method: 'POST', body: json(dados) }),
  enviar: (id, dados) => request(`/api/emails/${id}/enviar`, { method: 'POST', body: json(dados) }),
  anexo: async (id, pasta, uid, parte) => {
    const res = await fetch(`/api/emails/${id}/mensagens/${encodeURIComponent(uid)}/anexo?${qs({ pasta, parte })}`, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (res.status === 401) throw new AuthError('Sessão inválida');
    if (!res.ok) throw new Error('Não consegui baixar o anexo.');
    return res.blob();
  }
};

// ---- Pacote do Conector Mimaki (o que fala com a impressora está em mimaki.js) ----
const conectorParte = async (n, options = {}) => {
  const res = await fetch(`/api/mimaki/conector/${n}`, {
    ...options,
    headers: { Authorization: `Bearer ${getToken()}`, ...(options.headers || {}) }
  });
  if (res.status === 401) throw new AuthError('Sessão inválida');
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Erro ${res.status}`);
  return res;
};
export const conectorApi = {
  info: () => request('/api/mimaki/conector'),
  baixar: (n) => conectorParte(n).then((r) => r.blob()),
  guardar: (n, pedaco) => conectorParte(n, { method: 'PUT', body: pedaco, headers: { 'Content-Type': 'application/octet-stream' } })
};
export const impressoesApi = {
  listar: ({ antes = '', busca = '' } = {}) => request(`/api/mimaki/impressoes?${qs({ antes, busca })}`),
  salvar: ({ id, ...dados }) => request(`/api/mimaki/impressoes/${id}`, { method: 'PUT', body: json(dados) })
};

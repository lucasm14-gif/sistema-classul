// O que a aba E-mails já leu, para a tela abrir na hora e se atualizar por trás.
// Fica na memória e neste aparelho (IndexedDB); sair do sistema apaga.
import { useEffect, useSyncExternalStore } from 'react';
import { emailsApi, getToken } from './api';
import { irPara } from './rota';

export const chaveMsg = (m) => `${m.caixa}|${m.uid}`;
export const nomeDe = (p) => p?.nome || p?.email || 'Sem remetente';
export const completo = (p) => (p.nome ? `${p.nome} <${p.email}>` : p.email);
export const tamanho = (n) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1).replace('.', ',')} MB`);
export const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// ---------- Endereço ----------
// #emails/vendas · #emails/todas~talvez · #emails/vendas~Sent/<mensagem>
export const enderecoDe = ({ caixa, pasta = 'INBOX' }, m) =>
  `emails/${encodeURIComponent(caixa)}${pasta === 'INBOX' ? '' : `~${encodeURIComponent(pasta)}`}${m ? `/${encodeURIComponent(`${m.caixa}|${m.pasta}|${m.uid}`)}` : ''}`;

const decifrar = (s) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return '';
  }
};
export function lerEndereco(sub, item) {
  const i = sub.indexOf('~');
  const [caixa, pasta, ...uid] = decifrar(item).split('|');
  return {
    caixa: decifrar(i < 0 ? sub : sub.slice(0, i)),
    pasta: i < 0 ? 'INBOX' : decifrar(sub.slice(i + 1)),
    aberta: uid.length ? { caixa, pasta, uid: uid.join('|') } : null
  };
}

// ---------- Guardados ----------

const GUARDAR = 150; // mensagens no aparelho
const DIAS = 21;
let listas = new Map(); // lugar → { total, mensagens, … } | contas
let msgs = new Map();
let acordou = null;
let versao = 0;
const ouvintes = new Set();
const avisar = () => {
  versao++;
  ouvintes.forEach((f) => f());
};
const ouvir = (f) => {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
};
export const useCorreio = () => useSyncExternalStore(ouvir, () => versao);

let conexao = null;
function disco() {
  conexao ??= new Promise((ok) => {
    try {
      const r = indexedDB.open('classul-emails', 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('listas');
        r.result.createObjectStore('msgs').createIndex('em', 'em');
      };
      r.onsuccess = () => {
        r.result.onversionchange = () => r.result.close();
        ok(r.result);
      };
      r.onerror = () => ok(null);
      r.onblocked = () => ok(null);
    } catch {
      ok(null); // navegação anônima: segue só com a memória
    }
  });
  return conexao;
}
const pronto = (pedido) => new Promise((ok) => {
  pedido.onsuccess = () => ok(pedido.result);
  pedido.onerror = () => ok(undefined);
});
async function noDisco(loja, modo, fazer) {
  const db = await disco();
  if (!db) return undefined;
  try {
    return await fazer(db.transaction(loja, modo).objectStore(loja));
  } catch {
    return undefined; // disco cheio ou banco fechado: é só um guardado
  }
}

// Traz de volta o que ficou da última vez.
export function acordar() {
  acordou ??= noDisco('listas', 'readonly', async (l) => {
    const [ks, vs] = await Promise.all([pronto(l.getAllKeys()), pronto(l.getAll())]);
    (ks || []).forEach((k, i) => listas.has(k) || listas.set(k, vs[i]));
    if (ks?.length) avisar();
  }).then(() => {
    setTimeout(limparVelhas, 5000);
  });
  return acordou;
}

const limparVelhas = () =>
  noDisco('msgs', 'readwrite', async (l) => {
    let sobra = (await pronto(l.count())) - GUARDAR;
    const corte = Date.now() - DIAS * 864e5;
    l.index('em').openCursor().onsuccess = (e) => {
      const c = e.target.result;
      if (!c || (sobra <= 0 && c.value.em > corte)) return;
      sobra--;
      c.delete();
      c.continue();
    };
  });

window.addEventListener('classul-saiu', () => {
  listas = new Map();
  msgs = new Map();
  pessoas.clear();
  contatos = null;
  acordou = null;
  conexao?.then((db) => db?.close());
  conexao = null;
  avisar();
});

export const guardado = (k) => listas.get(k);
export function guardar(k, valor, { noAparelho = true } = {}) {
  listas.set(k, valor);
  if (noAparelho) noDisco('listas', 'readwrite', (l) => l.put(valor.mensagens ? { ...valor, mensagens: valor.mensagens.slice(0, 60) } : valor, k));
  avisar();
}

export const mensagem = (k) => msgs.get(k);
export async function mensagemDoDisco(k) {
  const m = await noDisco('msgs', 'readonly', (l) => pronto(l.get(k)));
  if (m && !msgs.has(k)) msgs.set(k, m.msg);
  return msgs.get(k);
}
export function guardarMensagem(m) {
  const k = chaveMsg(m);
  msgs.delete(k);
  msgs.set(k, m);
  if (msgs.size > 200) msgs.delete(msgs.keys().next().value);
  if (m.html.length + m.texto.length < 400e3) noDisco('msgs', 'readwrite', (l) => l.put({ em: Date.now(), msg: m }, k));
}

// Muda (ou tira, com `novo` nulo) as mensagens em todas as listas onde aparecem.
export function mudar(chaves, novo) {
  const quais = new Set(chaves);
  for (const [k, l] of listas) {
    if (!l.mensagens?.some((m) => quais.has(chaveMsg(m)))) continue;
    listas.set(k, {
      ...l,
      total: novo ? l.total : l.total - l.mensagens.filter((m) => quais.has(chaveMsg(m))).length,
      mensagens: novo ? l.mensagens.map((m) => (quais.has(chaveMsg(m)) ? { ...m, ...novo } : m)) : l.mensagens.filter((m) => !quais.has(chaveMsg(m)))
    });
  }
  avisar();
}

// ---------- Deixar pronto ----------
// Busca, sem marcar como lidas, as mensagens que devem ser abertas em seguida.

const vindo = new Map(); // chave → promessa
export function adiantar(lista) {
  const faltam = lista.filter((m) => !msgs.has(chaveMsg(m)) && !vindo.has(chaveMsg(m))).slice(0, 8);
  if (!faltam.length || navigator.connection?.saveData) return;
  const p = emailsApi
    .previas(faltam.map(({ caixa, pasta, uid }) => ({ caixa, pasta, uid })))
    .then((r) => r.forEach(guardarMensagem), () => {}) // era só um adianto: abrir a mensagem busca de novo
    .finally(() => faltam.forEach((m) => vindo.delete(chaveMsg(m))));
  faltam.forEach((m) => vindo.set(chaveMsg(m), p));
}
export const chegando = (k) => vindo.get(k);

// ---------- Pessoas ----------

const pessoas = new Map();
export function pessoa(email, nome) {
  if (!pessoas.has(email)) {
    const p = emailsApi.pessoa(email, nome).catch(() => {
      pessoas.delete(email);
      return null;
    });
    pessoas.set(email, p);
  }
  return pessoas.get(email);
}
export const esquecerPessoa = (email) => pessoas.delete(email);

let contatos = null;
export function carregarContatos() {
  contatos ??= emailsApi.contatos().catch(() => {
    contatos = null;
    return [];
  });
  return contatos;
}

// ---------- Rascunhos e envio ----------
// O texto fica neste aparelho até o e-mail sair: fechar sem querer não perde nada.

const RASCUNHOS = 'classul_email_rascunhos';
const lerRascunhos = () => {
  try {
    return JSON.parse(localStorage.getItem(RASCUNHOS)) || {};
  } catch {
    return {};
  }
};
let rascunhos = lerRascunhos();
export const rascunho = (chave) => (saindo.has(chave) ? null : rascunhos[chave] || null);
export function guardarRascunho(chave, f) {
  const havia = Boolean(rascunhos[chave]);
  const { anexos, ...resto } = f || {};
  rascunhos = { ...lerRascunhos() };
  if (f?.texto?.trim()) rascunhos[chave] = { ...resto, em: Date.now() };
  else delete rascunhos[chave];
  const novos = Object.entries(rascunhos).sort((a, b) => b[1].em - a[1].em).slice(0, 30);
  localStorage.setItem(RASCUNHOS, JSON.stringify(Object.fromEntries(novos)));
  if (havia !== Boolean(rascunhos[chave])) avisar();
}

// caixa usada no último envio: a sugestão para o próximo e-mail novo
const ULTIMA = 'classul_email_de';
export const ultimaCaixa = () => localStorage.getItem(ULTIMA) || '';
const ESPERA = 8000; // tempo para se arrepender: o mesmo do aviso com "Desfazer"
const saindo = new Set();
export const estaSaindo = (chave) => saindo.has(chave);
window.addEventListener('beforeunload', (e) => {
  if (saindo.size) e.preventDefault();
});

let paraReabrir = null;
export const pegarReaberto = () => {
  const f = paraReabrir;
  paraReabrir = null;
  return f;
};
function reabrir(f) {
  paraReabrir = f;
  irPara(f.endereco);
  avisar();
}

const lerBase64 = (arquivo) =>
  new Promise((ok, falha) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1] || '');
    r.onerror = () => falha(new Error(`Não consegui ler ${arquivo.name}.`));
    r.readAsDataURL(arquivo);
  });

// Segura o envio por alguns segundos. Continua valendo se a pessoa for para outra tela.
export function mandar(f, { toast, onAuthError }) {
  guardarRascunho(f.chave, f);
  localStorage.setItem(ULTIMA, f.conta);
  saindo.add(f.chave);
  avisar();
  let foi = false;
  const largar = () => {
    saindo.delete(f.chave);
    avisar();
  };
  const tempo = setTimeout(async () => {
    foi = true;
    try {
      const anexos = await Promise.all(f.anexos.map(async (a) => ({ nome: a.name, tipo: a.type, base64: await lerBase64(a) })));
      const r = await emailsApi.enviar(f.conta, { para: f.para.join(', '), cc: f.cc.join(', '), cco: f.cco.join(', '), assunto: f.assunto, texto: f.texto, origem: f.origem, anexos });
      guardarRascunho(f.chave, null);
      largar();
      if (f.origem?.modo === 'responder') mudar([`${f.conta}|${f.origem.uid}`], { respondida: true });
      toast(r.aviso || 'E-mail enviado.', r.aviso ? 'info' : 'success');
      window.dispatchEvent(new CustomEvent('classul-email-enviado', { detail: f }));
    } catch (err) {
      largar();
      if (!onAuthError(err)) toast(`O e-mail não saiu. ${err.message}`, 'error', 15000, { rotulo: 'Abrir', fazer: () => reabrir(f) });
    }
  }, ESPERA);
  toast(`Enviando para ${f.para[0]}${f.para.length > 1 ? ` e mais ${f.para.length - 1}` : ''}.`, 'info', ESPERA, {
    rotulo: 'Desfazer',
    fazer: () => {
      if (foi) return toast('Não deu tempo: o e-mail já saiu.', 'info');
      clearTimeout(tempo);
      largar();
      reabrir(f);
    }
  });
}

// ---------- Número no menu ----------
// Quantas não lidas chegaram desde a última vez que a aba foi vista neste aparelho.

const VISTO = 'classul_emails_visto';
let novos = 0;
export function marcarVisto() {
  localStorage.setItem(VISTO, String(Math.floor(Date.now() / 1000)));
  if (novos) {
    novos = 0;
    avisar();
  }
}
export const useNovosEmails = () => useSyncExternalStore(ouvir, () => novos);

// Uma vez só, no App. Com a aba aberta não precisa: ela mesma se atualiza.
export function useVigiaDeEmails(ligada) {
  useEffect(() => {
    if (!ligada) return undefined;
    const ver = async () => {
      if (document.hidden || !getToken()) return;
      try {
        const r = await emailsApi.novos(localStorage.getItem(VISTO) || '');
        if (r.novos === novos) return;
        novos = r.novos;
        avisar();
      } catch {
        // é só um número: a aba mostra o erro quando for aberta
      }
    };
    const primeira = setTimeout(ver, 4000); // depois do que a tela aberta precisa
    const id = setInterval(ver, 5 * 60e3);
    return () => {
      clearTimeout(primeira);
      clearInterval(id);
    };
  }, [ligada]);
}

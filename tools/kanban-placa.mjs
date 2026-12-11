#!/usr/bin/env node
// Placa aprovada pelo Lucas -> pedido do Kanban com o vetor anexado.
// A Muse varre o WhatsApp de hora em hora e cria pedidos; aqui a gente ANEXA no
// pedido que ela já criou e só cria um novo se não existir (ela então encontra
// pelo telefone e completa valor e prazo). Nunca move etapa nem apaga nada.
//
//   node tools/kanban-placa.mjs pendentes
//   node tools/kanban-placa.mjs enviar placa.svg [vetor-cmyk.pdf arte.jpg foto.jpg]
//        --pedido 34 | --telefone 51999999999 | --cliente "Nome"
//        [--criar --tamanho 16x25 --estojo preto --descricao "..." --valor 378,00 --entrega AAAA-MM-DD]
//        [--com-foto] [--confirmar]
//
// Sem --confirmar só mostra o que faria. Com --confirmar grava no sistema de
// VERDADE: use só depois de o Lucas aprovar aquela placa.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = {};
const arqEnv = path.join(RAIZ, '.env');
if (fs.existsSync(arqEnv)) {
  for (const linha of fs.readFileSync(arqEnv, 'utf8').split('\n')) {
    const m = linha.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}
Object.assign(env, process.env);
const BASE = String(env.SISTEMA_URL || 'https://sistema-classul.vercel.app').replace(/\/+$/, '');
const MIMES = { svg: 'image/svg+xml', pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };

const ext = (p) => path.extname(p).slice(1).toLowerCase();
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const num = (o) => String(o.id).padStart(4, '0');
// DDD + 8 últimos dígitos: ignora o 55 e o nono dígito, que o WhatsApp às vezes omite.
const chave = (t) => {
  let d = String(t || '').replace(/\D/g, '');
  if (d.length >= 12 && d.startsWith('55')) d = d.slice(2);
  return d.length >= 10 ? d.slice(0, 2) + d.slice(-8) : null;
};

async function api(metodo, rota, corpo) {
  const res = await fetch(BASE + rota, {
    method: metodo,
    headers: {
      Authorization: `Bearer ${env.API_TOKEN}`,
      'X-Classul-User': 'Claude (Mac)',
      ...(corpo ? { 'Content-Type': 'application/json' } : {})
    },
    body: corpo ? JSON.stringify(corpo) : undefined
  });
  const txt = await res.text();
  if (!res.ok) throw new Error(`${metodo} ${rota}: ${res.status} ${txt.slice(0, 300)}`);
  return JSON.parse(txt);
}

// Só o que ainda vai para a produção: cliente antigo com pedido pronto/entregue é pedido novo.
const abertos = async () => (await api('GET', '/api/orders')).filter((o) => ['novo', 'producao'].includes(o.status));

const resumo = (o) =>
  `#${num(o)} [${o.status}] ${o.customer_name} ${o.phone || 'sem telefone'} | ${o.size || '?'} estojo ${o.case_color || '?'} | entrega ${o.due_date || '?'}\n` +
  `      ${String(o.description || '').replace(/\s+/g, ' ').slice(0, 220)}`;

async function pendentes() {
  let n = 0;
  for (const o of await abertos()) {
    const { attachments } = await api('GET', `/api/orders/${o.id}`);
    if (attachments.some((a) => ext(a.name) === 'svg')) continue;
    n++;
    console.log(resumo(o));
  }
  console.log(n ? `\n${n} pedido(s) em aberto sem SVG.` : 'Todos os pedidos em aberto já têm SVG.');
}

async function acharPedido(v) {
  if (v.pedido) {
    const id = parseInt(v.pedido.replace(/\D/g, ''), 10);
    const o = await api('GET', `/api/orders/${id}`);
    if (o.archived) throw new Error(`O pedido #${num(o)} está arquivado.`);
    return o;
  }
  if (v.telefone && !chave(v.telefone)) throw new Error('Telefone incompleto: mande com o DDD.');
  if (!v.telefone && !v.cliente) throw new Error('Diga --pedido, --telefone ou --cliente.');
  const lista = await abertos();
  const partes = norm(v.cliente).split(/[^a-z0-9]+/).filter(Boolean);
  const porNome = partes.length ? lista.filter((o) => partes.every((p) => norm(o.customer_name).includes(p))) : [];
  const porFone = v.telefone ? lista.filter((o) => chave(o.phone) === chave(v.telefone)) : [];
  const achados = v.telefone ? porFone : porNome;
  if (achados.length > 1) {
    throw new Error(`Mais de um pedido em aberto; escolha com --pedido:\n${achados.map(resumo).join('\n')}`);
  }
  if (!achados.length && porNome.length) {
    throw new Error(`Nenhum pedido com esse telefone, mas há com esse nome. Se for um deles use --pedido:\n${porNome.map(resumo).join('\n')}`);
  }
  return achados[0] || null;
}

async function anexar(order, arquivo, nome) {
  const tipo = MIMES[ext(arquivo)];
  const corpo = fs.readFileSync(arquivo);
  const s = await api('POST', '/api/uploads/session', { name: nome, mimeType: tipo, size: corpo.length, order_id: order.id });
  if (s.order_id !== order.id) throw new Error('O sistema não reconheceu o pedido no envio.');
  const r = await fetch(s.uploadUrl, { method: 'PUT', headers: { 'Content-Type': tipo }, body: corpo });
  if (!r.ok) throw new Error(`O Google Drive recusou ${nome} (${r.status}).`);
  await api('POST', '/api/uploads/register', { file_id: (await r.json()).id, order_id: order.id });
  console.log(`  anexado: ${nome}`);
}

async function enviar(arquivos, v) {
  for (const a of arquivos) {
    if (!fs.existsSync(a)) throw new Error(`Não achei o arquivo ${a}`);
    if (!MIMES[ext(a)]) throw new Error(`Tipo de arquivo não aceito: ${a}`);
    if (ext(a) === 'svg') {
      const svg = fs.readFileSync(a, 'utf8');
      if (!/<svg[\s>]/.test(svg)) throw new Error(`${a} não é um SVG.`);
      // Vetor de produção não leva texto solto (troca de fonte no Corel) nem logo em imagem.
      if (/<text[\s>]/.test(svg)) throw new Error(`${a} tem texto que não virou curva.`);
      if (/<image[\s>]/.test(svg) && !v['com-foto']) throw new Error(`${a} ainda tem imagem dentro: vetorize a logo (ou --com-foto, se a placa leva foto mesmo).`);
    }
  }
  if (!arquivos.some((a) => ext(a) === 'svg')) throw new Error('Falta o arquivo .svg da placa.');
  if (new Set(arquivos.map((a) => path.basename(a))).size !== arquivos.length) throw new Error('Há dois arquivos com o mesmo nome.');

  let order = await acharPedido(v);
  const novo = !order;
  if (novo) {
    const falta = ['cliente', 'telefone', 'tamanho', 'descricao'].filter((k) => !v[k]);
    if (!v.criar || falta.length) {
      throw new Error(`Nenhum pedido em aberto. Para criar: --criar${falta.length ? ` e falta ${falta.map((f) => '--' + f).join(', ')}` : ''}.`);
    }
  }
  console.log(novo ? `NOVO pedido: ${v.cliente} ${v.telefone} ${v.tamanho}` : `Pedido encontrado:\n${resumo(order)}`);
  console.log(`Arquivos: ${arquivos.map((a) => path.basename(a)).join(', ')}`);
  if (!v.confirmar) return console.log('\nNada foi gravado. Confira se é a placa deste pedido e repita com --confirmar.');

  if (novo) {
    order = await api('POST', '/api/orders', {
      customer_name: v.cliente,
      phone: v.telefone,
      product: 'Placa de homenagem',
      size: v.tamanho,
      case_color: v.estojo,
      description: v.descricao,
      value: v.valor,
      due_date: v.entrega
    });
    console.log(`Criado o pedido #${num(order)}. Se algo falhar daqui em diante, repita com --pedido ${order.id}.`);
  }

  // O registro do sistema substitui (apaga) anexo de mesmo nome: a versão nova ganha v2, v3…
  const usados = new Set((await api('GET', `/api/orders/${order.id}`)).attachments.map((a) => a.name));
  const nomes = [];
  for (const a of arquivos) {
    const e = path.extname(a);
    const base = `${num(order)} - ${path.basename(a, e)}`;
    let nome = base + e;
    for (let n = 2; usados.has(nome); n++) nome = `${base} v${n}${e}`;
    usados.add(nome);
    await anexar(order, a, nome);
    nomes.push(nome);
  }
  const completo = await api('GET', `/api/orders/${order.id}`);
  const faltam = nomes.filter((n) => !completo.attachments.some((a) => a.name === n));
  if (faltam.length) throw new Error(`O pedido #${num(order)} não mostra: ${faltam.join(', ')}`);

  const vazios = [['value', 'valor'], ['due_date', 'data de entrega'], ['case_color', 'cor do estojo']]
    .filter(([k]) => !completo[k]).map(([, r]) => r);
  await api('POST', `/api/orders/${order.id}/comments`, {
    body: `ARTE FINAL APROVADA pelo Lucas. Vetor para produção: ${nomes.filter((n) => ext(n) === 'svg').join(', ')}.` +
      (vazios.length ? `\nMuse: complete neste pedido: ${vazios.join(', ')}. Não crie outro pedido para esta placa.` : '')
  });
  console.log(`Pronto: pedido #${num(order)} com o SVG.${vazios.length ? ` Ainda falta: ${vazios.join(', ')}.` : ''}`);
}

try {
  if (!env.API_TOKEN) throw new Error('Falta API_TOKEN no .env da raiz do sistema.');
  const texto = { type: 'string' };
  const sim = { type: 'boolean' };
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      pedido: texto, telefone: texto, cliente: texto, tamanho: texto, estojo: texto,
      descricao: texto, valor: texto, entrega: texto, criar: sim, confirmar: sim, 'com-foto': sim
    }
  });
  const [cmd, ...arquivos] = positionals;
  if (cmd === 'pendentes') await pendentes();
  else if (cmd === 'enviar' && arquivos.length) await enviar(arquivos, values);
  else throw new Error('Uso: kanban-placa.mjs pendentes | enviar placa.svg [outros] --pedido N [--confirmar]');
} catch (err) {
  console.error('Erro:', err.message);
  process.exitCode = 1;
}

// Aba Mimaki: histórico de impressões e pacote do Conector Mimaki (conector-mimaki/).
// O pacote leva os perfis de cor da máquina, que não podem ir para o repositório público. Por isso
// ele fica no banco, em partes, e só quem está logado baixa. Cada parte é conferida pelo SHA-256
// de lib/mimaki-pacote.js: ninguém consegue trocar o programa que os computadores instalam.
import crypto from 'crypto';
import express from 'express';
import { q } from './db.js';
import { PACOTE } from './mimaki-pacote.js';

const PAGINA = 24;
const SITUACOES = ['imprimindo', 'terminou', 'falhou', 'incerta'];
const DIA = 86400000;
const AJUSTES = ['x', 'y', 'escalaX', 'escalaY', 'giro', 'espelho', 'colunas', 'linhas', 'entreX', 'entreY', 'corteCima', 'corteBaixo', 'corteEsq', 'corteDir'];

function conferir(id, b) {
  const texto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const numero = (v, min, max) => (typeof v === 'number' && v >= min && v <= max ? v : null);
  const inicio = new Date(b.inicio);
  const aj = b.ajustes || {};
  const d = {
    id,
    nome: texto(b.nome, 200),
    situacao: b.situacao,
    // relógio adiantado no computador da máquina não joga a impressão para o futuro
    inicio: Number.isNaN(inicio.getTime()) ? null : new Date(Math.min(inicio.getTime(), Date.now())).toISOString(),
    duracao: Number.isInteger(b.duracao) ? numero(b.duracao, 0, 7 * 86400) : null,
    largura: numero(b.largura, 0.1, 5000),
    altura: numero(b.altura, 0.1, 5000),
    copias: Number.isInteger(b.copias) ? numero(b.copias, 1, 200000) : null,
    ajustes: JSON.stringify(Object.fromEntries(AJUSTES.filter((k) => Number.isFinite(aj[k])).map((k) => [k, aj[k]]))),
    miniatura: /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(b.miniatura) && b.miniatura.length <= 80000 ? b.miniatura : '',
    erro: texto(b.erro, 300)
  };
  const vale = /^[\w-]{10,64}$/.test(id) && d.nome && SITUACOES.includes(d.situacao) && d.inicio && d.largura && d.altura && d.copias;
  return vale ? d : null;
}

const paraTela = (r) => ({
  ...r,
  inicio: new Date(r.inicio).toISOString(),
  ajustes: JSON.parse(r.ajustes),
  // A tela que acompanhava foi fechada e ninguém viu o fim.
  situacao: r.situacao === 'imprimindo' && Date.now() - new Date(r.inicio) > DIA / 2 ? 'incerta' : r.situacao
});

// Peças impressas hoje, em 7 dias e no mês, no fuso de São Paulo. O que falhou não conta.
async function resumo() {
  const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const desde = {
    hoje: new Date(`${hoje}T00:00:00-03:00`).getTime(),
    mes: new Date(`${hoje.slice(0, 8)}01T00:00:00-03:00`).getTime()
  };
  desde.semana = desde.hoje - 6 * DIA;
  const { rows } = await q("SELECT inicio, copias FROM mimaki_impressoes WHERE inicio >= $1 AND situacao <> 'falhou'", [new Date(Math.min(desde.mes, desde.semana)).toISOString()]);
  const somar = (t) => rows.filter((r) => new Date(r.inicio) >= t).reduce((s, r) => ({ impressoes: s.impressoes + 1, pecas: s.pecas + r.copias }), { impressoes: 0, pecas: 0 });
  return { hoje: somar(desde.hoje), semana: somar(desde.semana), mes: somar(desde.mes) };
}

async function guardadas() {
  const { rows } = await q('SELECT sha256 FROM mimaki_conector');
  const tem = new Set(rows.map((r) => r.sha256));
  return PACOTE.partes.map((sha) => tem.has(sha));
}

export function registerMimakiRoutes(app, h) {
  const parte = (req) => {
    const n = Number(req.params.n);
    return Number.isInteger(n) ? PACOTE.partes[n] : undefined;
  };

  app.get('/api/mimaki/conector', h(async (req, res) => {
    const { versao, arquivo, tamanho, bloco } = PACOTE;
    res.json({ versao, arquivo, tamanho, bloco, partes: await guardadas() });
  }));

  app.get('/api/mimaki/conector/:n', h(async (req, res) => {
    const sha = parte(req);
    const { rows } = sha ? await q('SELECT dados FROM mimaki_conector WHERE sha256 = $1', [sha]) : { rows: [] };
    if (!rows.length) return res.status(404).json({ error: 'O conector ainda não foi guardado no sistema.' });
    res.type('application/octet-stream').send(Buffer.from(rows[0].dados, 'base64'));
  }));

  app.put('/api/mimaki/conector/:n', express.raw({ type: 'application/octet-stream', limit: '4mb' }), h(async (req, res) => {
    const sha = parte(req);
    const corpo = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!sha || crypto.createHash('sha256').update(corpo).digest('hex') !== sha) {
      return res.status(400).json({ error: `Este não é o ${PACOTE.arquivo} da versão ${PACOTE.versao}.` });
    }
    await q('INSERT INTO mimaki_conector (sha256, dados) VALUES ($1, $2) ON CONFLICT (sha256) DO NOTHING', [sha, corpo.toString('base64')]);
    const partes = await guardadas();
    if (partes.every(Boolean)) {
      // versão nova completa: as partes da antiga não servem mais
      const marcas = PACOTE.partes.map((_, i) => `$${i + 1}`).join(', ');
      await q(`DELETE FROM mimaki_conector WHERE sha256 NOT IN (${marcas})`, PACOTE.partes);
    }
    res.json({ partes });
  }));

  // ---- Histórico de impressões ----
  app.get('/api/mimaki/impressoes', h(async (req, res) => {
    const filtros = [];
    const valores = [];
    const antes = new Date(String(req.query.antes || ''));
    if (!Number.isNaN(antes.getTime())) filtros.push(`inicio < $${valores.push(antes.toISOString())}`);
    const busca = String(req.query.busca || '').trim().slice(0, 100);
    if (busca) filtros.push(`nome ILIKE $${valores.push(`%${busca}%`)}`);
    const { rows } = await q(
      `SELECT * FROM mimaki_impressoes ${filtros.length ? `WHERE ${filtros.join(' AND ')}` : ''} ORDER BY inicio DESC LIMIT ${PAGINA + 1}`,
      valores
    );
    res.json({ itens: rows.slice(0, PAGINA).map(paraTela), mais: rows.length > PAGINA, resumo: await resumo() });
  }));

  // Repetir o mesmo envio é seguro: cria uma vez, e depois de encerrada a impressão não muda mais.
  app.put('/api/mimaki/impressoes/:id', h(async (req, res) => {
    const d = conferir(req.params.id, req.body || {});
    if (!d) return res.status(400).json({ error: 'Impressão inválida.' });
    const usuario = String(req.headers['x-classul-user'] || '').trim().slice(0, 60);
    await q(
      `INSERT INTO mimaki_impressoes (id, nome, situacao, inicio, largura, altura, copias, ajustes, miniatura, usuario)
       VALUES ($1, $2, 'imprimindo', $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (id) DO NOTHING`,
      [d.id, d.nome, d.inicio, d.largura, d.altura, d.copias, d.ajustes, d.miniatura, usuario]
    );
    if (d.situacao !== 'imprimindo') {
      await q("UPDATE mimaki_impressoes SET situacao = $2, duracao = $3, erro = $4 WHERE id = $1 AND situacao = 'imprimindo'", [d.id, d.situacao, d.duracao, d.erro]);
    }
    res.json({ ok: true });
  }));
}

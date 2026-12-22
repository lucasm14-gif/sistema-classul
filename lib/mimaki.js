// Aba Mimaki: guarda e entrega o pacote do Conector Mimaki (conector-mimaki/).
// O pacote leva os perfis de cor da máquina, que não podem ir para o repositório público. Por isso
// ele fica no banco, em partes, e só quem está logado baixa. Cada parte é conferida pelo SHA-256
// de lib/mimaki-pacote.js: ninguém consegue trocar o programa que os computadores instalam.
import crypto from 'crypto';
import express from 'express';
import { q } from './db.js';
import { PACOTE } from './mimaki-pacote.js';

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
}

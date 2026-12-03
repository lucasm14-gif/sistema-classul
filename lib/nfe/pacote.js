// Pacote do mês para o contador: um ZIP com tudo o que foi emitido no mês.
//
//   NFe-Classul-2026-11/
//     XML/      <chave>-procNFe.xml de cada nota autorizada ou cancelada
//     PDF/      DANFE de cada nota (as canceladas saem com a tarja)
//     Eventos/  XML de cancelamento, carta de correção (com PDF) e inutilização
//     resumo.csv  uma linha por nota (abre no Excel), com o total das autorizadas
//
// Mês no fuso de Brasília, igual à lista. ~90 notas no pior mês: ~1–2 MB, poucos segundos.
import { zipSync, strToU8 } from 'fflate';
import { q } from '../db.js';
import * as svc from './service.js';
import { gerarDacce, gerarDanfe } from './danfe.js';

const pad = (n, w = 6) => String(n ?? '').padStart(w, '0');
const nomeNota = (n) => `NFe-${pad(n.numero)}-serie${n.serie}`;
const brl = (v) => Number(v || 0).toFixed(2).replace('.', ',');
const csvCell = (v) => {
  const s = String(v ?? '');
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const dataBR = (iso) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '') : '';

export function intervaloDoMes(mes) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(mes || ''))) throw new svc.NfeError('Mês inválido (use AAAA-MM).');
  const [y, m] = mes.split('-').map(Number);
  return [new Date(Date.UTC(y, m - 1, 1, 3)).toISOString(), new Date(Date.UTC(y, m, 1, 3)).toISOString()];
}

export async function pacoteDoMes({ mes, ambiente }) {
  const [ini, fim] = intervaloDoMes(mes);
  const amb = Number(ambiente) === 2 ? 2 : 1;
  const { rows: notas } = await q(
    `SELECT id, numero, serie, chave, situacao, cliente_nome, cliente_doc, cliente_uf, valor_total, nat_op, dh_emissao, protocolo, xml, xml_proc
       FROM nfe_notas
      WHERE ambiente = $1 AND dh_emissao >= $2 AND dh_emissao < $3 AND situacao IN ('autorizada', 'cancelada')
      ORDER BY serie, numero`,
    [amb, ini, fim]
  );
  const ids = notas.map((n) => n.id);
  const { rows: eventos } = await q(
    `SELECT id, nota_id, tipo, seq, numero_ini, numero_fim, serie, xml
       FROM nfe_eventos
      WHERE ambiente = $1 AND xml IS NOT NULL
        AND (nota_id = ANY($2::int[]) OR (nota_id IS NULL AND created_at >= $3 AND created_at < $4))
      ORDER BY id`,
    [amb, ids, ini, fim]
  );
  if (!notas.length && !eventos.length) throw new svc.NfeError(`Nenhuma nota emitida em ${mes.split('-').reverse().join('/')}.`, 404);

  const pasta = `NFe-Classul-${mes}${amb === 2 ? '-homologacao' : ''}`;
  const files = {};
  const logo = await svc.getLogo();
  const porId = new Map(notas.map((n) => [n.id, n]));

  for (const n of notas) {
    const xml = n.xml_proc || n.xml;
    if (!xml) continue;
    files[`${pasta}/XML/${n.chave || nomeNota(n)}-procNFe.xml`] = [strToU8(xml), { level: 6 }];
    try {
      const pdf = await gerarDanfe(xml, { cancelada: n.situacao === 'cancelada', logo });
      files[`${pasta}/PDF/${nomeNota(n)}${n.situacao === 'cancelada' ? '-CANCELADA' : ''}.pdf`] = [new Uint8Array(pdf), { level: 0 }];
    } catch {
      /* DANFE quebrado não impede o pacote: o XML é o que vale */
    }
  }
  for (const e of eventos) {
    const n = porId.get(e.nota_id);
    const base =
      e.tipo === 'inutilizacao'
        ? `inutilizacao-serie${e.serie}-${pad(e.numero_ini)}-a-${pad(e.numero_fim)}`
        : `${n ? nomeNota(n) : `evento-${e.id}`}-${e.tipo === 'cce' ? `carta-correcao-${e.seq}` : e.tipo}`;
    files[`${pasta}/Eventos/${base}.xml`] = [strToU8(e.xml), { level: 6 }];
    if (e.tipo === 'cce' && n) {
      try {
        files[`${pasta}/Eventos/${base}.pdf`] = [new Uint8Array(await gerarDacce(e.xml, n.xml_proc || n.xml, { logo })), { level: 0 }];
      } catch {
        /* idem */
      }
    }
  }

  const autorizadas = notas.filter((n) => n.situacao === 'autorizada');
  const total = autorizadas.reduce((s, n) => s + Number(n.valor_total || 0), 0);
  const linhas = [
    ['Número', 'Série', 'Emissão', 'Situação', 'Cliente', 'CPF/CNPJ', 'UF', 'Natureza', 'Valor (R$)', 'Protocolo', 'Chave'],
    ...notas.map((n) => [n.numero, n.serie, dataBR(n.dh_emissao), n.situacao, n.cliente_nome, n.cliente_doc, n.cliente_uf, n.nat_op, brl(n.valor_total), n.protocolo, n.chave]),
    [],
    ['', '', '', `${autorizadas.length} autorizadas`, `${notas.length - autorizadas.length} canceladas`, '', '', 'Total autorizado', brl(total)]
  ];
  // BOM + ";" para o Excel em português abrir certo.
  files[`${pasta}/resumo.csv`] = [strToU8('﻿' + linhas.map((l) => l.map(csvCell).join(';')).join('\r\n')), { level: 6 }];

  return { nome: `${pasta}.zip`, zip: Buffer.from(zipSync(files)), qtd: notas.length };
}

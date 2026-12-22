// Monta o conector-mimaki.zip e atualiza lib/mimaki-pacote.js com o SHA-256 de cada parte.
// Uso: node tools/mimaki/empacotar.mjs <pasta com gs/ e dados/> <saida.zip>
// As pastas gs/ e dados/ não estão no repositório: pegue de um conector-mimaki.zip anterior.
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { zipSync } from 'fflate';

const [base, saida] = process.argv.slice(2);
if (!base || !saida) throw new Error('Uso: node tools/mimaki/empacotar.mjs <pasta com gs/ e dados/> <saida.zip>');

const BLOCO = 3 * 1024 * 1024; // cabe no limite de 4,5 MB por requisição da Vercel
const fonte = new URL('../../conector-mimaki/', import.meta.url);
const arquivos = {};
for (const nome of fs.readdirSync(fonte)) {
  // Windows antigo só entende quebra de linha CRLF nos .bat e .txt
  const texto = fs.readFileSync(new URL(nome, fonte), 'utf8').replace(/\r?\n/g, '\r\n');
  arquivos[`conector-mimaki/${nome}`] = Buffer.from(texto);
}
for (const pasta of ['gs', 'dados']) {
  for (const nome of fs.readdirSync(path.join(base, pasta))) arquivos[`conector-mimaki/${pasta}/${nome}`] = fs.readFileSync(path.join(base, pasta, nome));
}
for (const n of ['gs/gswin64c.exe', 'gs/gsdll64.dll', 'dados/dados.bin', 'dados/maquina.icc', 'dados/cmyk.icc', 'dados/rgb.icc']) {
  if (!arquivos[`conector-mimaki/${n}`]) throw new Error(`Faltou ${n}`);
}

const versao = fs.readFileSync(new URL('Conector.cs', fonte), 'utf8').match(/VERSAO = "([\d.]+)"/)[1];
const zip = Buffer.from(zipSync(arquivos, { level: 9, mtime: new Date('2026-01-01T12:00:00') }));
fs.writeFileSync(saida, zip);
const partes = [];
for (let i = 0; i < zip.length; i += BLOCO) partes.push(crypto.createHash('sha256').update(zip.subarray(i, i + BLOCO)).digest('hex'));
const pacote = { versao, arquivo: 'conector-mimaki.zip', tamanho: zip.length, bloco: BLOCO, partes };
fs.writeFileSync(
  new URL('../../lib/mimaki-pacote.js', import.meta.url),
  `// Gerado por tools/mimaki/empacotar.mjs. Não edite à mão.\nexport const PACOTE = ${JSON.stringify(pacote, null, 2)};\n`
);
console.log(`${saida}: versão ${versao}, ${zip.length} bytes, ${partes.length} partes`);

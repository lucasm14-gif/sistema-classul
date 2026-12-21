// Login por nome + PIN. Cada funcionário tem o seu PIN de 6 números; ao entrar, o aparelho
// recebe uma sessão própria, que pode ser encerrada sem mexer nas outras.
// A senha geral (API_TOKEN) continua valendo: é a reserva e é ela que administra os PINs.
import crypto from 'crypto';
import { promisify } from 'util';
import { q } from './db.js';

const scrypt = promisify(crypto.scrypt);
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

const PREFIXO = 'cls_';
const DIAS_SESSAO = 60; // sem usar o sistema
const TENTATIVAS = 5;
const DIA = 864e5;

export class LoginError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function ehSenhaGeral(valor) {
  const senha = process.env.API_TOKEN;
  if (!senha || !valor) return false;
  return crypto.timingSafeEqual(Buffer.from(sha256(valor)), Buffer.from(sha256(senha)));
}

async function gerarHash(pin) {
  const sal = crypto.randomBytes(16).toString('hex');
  return `${sal}:${(await scrypt(pin, sal, 32)).toString('hex')}`;
}

async function confere(pin, guardado) {
  const [sal, hash] = guardado.split(':');
  return crypto.timingSafeEqual(await scrypt(pin, sal, 32), Buffer.from(hash, 'hex'));
}

// 111111, 123456, 987654: os primeiros que qualquer um tenta.
function pinFraco(pin) {
  const passos = [...pin].slice(1).map((d, i) => Number(d) - Number(pin[i]));
  return [0, 1, -1].some((p) => passos.every((x) => x === p));
}

// 5 erros: 15 min; depois 30 min, 1 h, 2 h… até 24 h.
const esperaMs = (falhas) => Math.min(15 * 60e3 * 2 ** (Math.floor(falhas / TENTATIVAS) - 1), DIA);

export async function entrar({ nome, pin, aparelho } = {}) {
  const limpo = String(nome || '').trim();
  const digitos = String(pin || '').trim();
  if (!limpo || !/^\d{6}$/.test(digitos)) throw new LoginError('Informe o nome e o PIN de 6 números.');

  const { rows } = await q('SELECT id, name, pin_hash, pin_fails FROM employees WHERE LOWER(name) = LOWER($1) AND active = 1 AND pin_hash IS NOT NULL LIMIT 1', [limpo]);
  const pessoa = rows[0];
  if (!pessoa) {
    await scrypt(digitos, 'sem-cadastro', 32); // mesmo tempo de resposta de um nome que existe
    throw new LoginError('Nome ou PIN incorreto.', 401);
  }

  // Conta a tentativa ANTES de conferir: pedidos simultâneos não ganham chutes extras.
  const agora = new Date();
  const falhas = Number(pessoa.pin_fails) + 1;
  const trava = falhas % TENTATIVAS === 0 ? new Date(agora.getTime() + esperaMs(falhas)) : null;
  const { rows: vez } = await q(
    `UPDATE employees SET pin_fails = $1, pin_locked_until = $2
      WHERE id = $3 AND pin_fails = $4 AND (pin_locked_until IS NULL OR pin_locked_until <= $5) RETURNING id`,
    [falhas, trava, pessoa.id, pessoa.pin_fails, agora]
  );
  if (!vez.length) throw new LoginError('Muitas tentativas. Espere alguns minutos ou entre com a senha.', 429);

  if (!(await confere(digitos, pessoa.pin_hash))) {
    if (trava) throw new LoginError(`PIN errado ${TENTATIVAS} vezes. Espere ${Math.round(esperaMs(falhas) / 60e3)} minutos ou entre com a senha.`, 429);
    throw new LoginError('Nome ou PIN incorreto.', 401);
  }

  await q('UPDATE employees SET pin_fails = 0, pin_locked_until = NULL WHERE id = $1', [pessoa.id]);
  await q('DELETE FROM employee_sessions WHERE expires_at < $1', [agora]);
  const token = PREFIXO + crypto.randomBytes(32).toString('base64url');
  await q('INSERT INTO employee_sessions (token_hash, employee_id, device, last_seen_at, expires_at) VALUES ($1, $2, $3, $4, $5)', [
    sha256(token),
    pessoa.id,
    String(aparelho || '').slice(0, 200) || null,
    agora,
    new Date(agora.getTime() + DIAS_SESSAO * DIA)
  ]);
  return { token, nome: pessoa.name };
}

// Quem é o dono deste token? null = sessão inexistente, vencida ou de quem perdeu o acesso.
export async function sessao(token) {
  if (!String(token || '').startsWith(PREFIXO)) return null;
  const hash = sha256(token);
  const { rows } = await q(
    `SELECT s.last_seen_at, s.expires_at, e.id, e.name FROM employee_sessions s
       JOIN employees e ON e.id = s.employee_id
      WHERE s.token_hash = $1 AND e.active = 1`,
    [hash]
  );
  const s = rows[0];
  const agora = Date.now();
  if (!s || new Date(s.expires_at).getTime() < agora) return null;
  // renova no máximo uma vez por dia, para não gravar a cada requisição
  if (agora - new Date(s.last_seen_at).getTime() > DIA) {
    await q('UPDATE employee_sessions SET last_seen_at = $1, expires_at = $2 WHERE token_hash = $3', [
      new Date(agora),
      new Date(agora + DIAS_SESSAO * DIA),
      hash
    ]);
  }
  return { id: s.id, nome: s.name };
}

export const sair = (token) => q('DELETE FROM employee_sessions WHERE token_hash = $1', [sha256(token)]);

export async function definirPin(id, pin) {
  const digitos = String(pin || '').trim();
  if (!/^\d{6}$/.test(digitos)) throw new LoginError('O PIN precisa ter 6 números.');
  if (pinFraco(digitos)) throw new LoginError('Esse PIN é fácil de adivinhar. Evite sequências e números repetidos.');
  const { rows } = await q('UPDATE employees SET pin_hash = $1, pin_fails = 0, pin_locked_until = NULL WHERE id = $2 AND active = 1 RETURNING id', [
    await gerarHash(digitos),
    id
  ]);
  if (!rows.length) throw new LoginError('Funcionário não encontrado.', 404);
  // PIN novo derruba os aparelhos que entraram com o antigo
  await q('DELETE FROM employee_sessions WHERE employee_id = $1', [id]);
}

export async function removerAcesso(id) {
  await q('UPDATE employees SET pin_hash = NULL, pin_fails = 0, pin_locked_until = NULL WHERE id = $1', [id]);
  await q('DELETE FROM employee_sessions WHERE employee_id = $1', [id]);
}

// Lista para as telas. Nunca devolve o hash do PIN.
export async function funcionarios() {
  const { rows } = await q('SELECT id, name, color, active, created_at, pin_hash FROM employees WHERE active = 1 ORDER BY name ASC');
  return rows.map(({ pin_hash, ...e }) => ({ ...e, tem_pin: Boolean(pin_hash) }));
}

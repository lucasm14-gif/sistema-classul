// Conexão com a hospedagem dos e-mails (SSH). Abrir leva uns 3 segundos; cada pedido depois
// disso, uma ida e volta. Por isso ela fica aberta e é reaproveitada enquanto o servidor
// (função da Vercel) estiver de pé, com até 3 programas da ponte atendendo ao mesmo tempo.
//
// A Vercel congela a função entre pedidos, então a conexão guardada pode estar morta: depois
// de um tempo parada ela é testada antes, e leitura que cair no meio é refeita em uma nova.
// Escrita (enviar, mover) nunca se repete sozinha.
import ssh2 from 'ssh2';

const PARADA = 20e3; // parada há mais que isso: testar antes de usar
const TESTE = 1500; // quanto esperar pelo teste
const FECHAR = 4 * 60e3; // a ponte encerra sozinha com 5 min
const CANAIS = 3;
const LIMITE_RESPOSTA = 64 * 1024 * 1024;

export class EmailError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// { r } ou { erro } em uma linha de JSON e, quando há arquivo, os bytes dele em seguida.
export function separarResposta(saida) {
  const fim = saida.indexOf(10);
  let r;
  try {
    r = JSON.parse(saida.subarray(0, fim).toString('utf8'));
  } catch {
    throw new EmailError('A hospedagem não respondeu como esperado. Tente de novo em instantes.', 502);
  }
  if (r.erro) {
    if (r.detalhe) console.error('email: ponte', r.detalhe);
    throw new EmailError(r.erro, r.status || 502);
  }
  return r.r?.bytes === undefined ? r.r : saida.subarray(fim + 1, fim + 1 + r.r.bytes);
}

const caiu = (texto, status = 502) => Object.assign(new EmailError(texto, status), { caiu: true });

// Um programa da ponte de pé: atende um pedido por vez.
function novoCanal(canal) {
  let espera = null; // { ok, falha, tempo, pedacos, total, precisa }
  const eu = { livre: true, vivo: true };
  const terminar = (fn) => {
    const e = espera;
    if (!e) return;
    clearTimeout(e.tempo);
    espera = null;
    eu.livre = true;
    fn(e);
  };
  const morrer = (err) => {
    eu.vivo = false;
    terminar((e) => e.falha(err));
  };
  canal.on('data', (d) => {
    if (!espera) return;
    const e = espera;
    e.pedacos.push(d);
    e.total += d.length;
    if (e.total > LIMITE_RESPOSTA) {
      canal.close();
      return morrer(new EmailError('Esta mensagem é grande demais para abrir por aqui.', 413));
    }
    if (e.precisa === null) {
      if (!d.includes(10)) return;
      const tudo = Buffer.concat(e.pedacos);
      const fim = tudo.indexOf(10);
      e.pedacos = [tudo];
      // só resposta curta pode anunciar bytes: não vale abrir um JSON grande duas vezes
      e.precisa = fim + 1 + (fim < 200 ? Number(/"bytes": ?(\d+)/.exec(tudo.subarray(0, fim).toString('latin1'))?.[1] || 0) : 0);
    }
    if (e.total >= e.precisa) terminar(() => {
      try {
        e.ok(separarResposta(Buffer.concat(e.pedacos)));
      } catch (err) {
        e.falha(err);
      }
    });
  });
  canal.stderr.resume();
  canal.on('error', () => morrer(caiu('A conexão com a hospedagem caiu. Tente de novo.')));
  canal.on('close', () => morrer(caiu('A conexão com a hospedagem caiu. Tente de novo.')));
  eu.fechar = () => canal.close();
  eu.pedir = (pedido, limite) =>
    new Promise((ok, falha) => {
      eu.livre = false;
      const tempo = setTimeout(() => {
        canal.close();
        morrer(caiu('A hospedagem demorou demais para responder.', 504));
      }, limite);
      espera = { ok, falha, tempo, pedacos: [], total: 0, precisa: null };
      canal.write(`${JSON.stringify(pedido)}\n`);
    });
  return eu;
}

async function abrir({ host, port, username, chave }, privateKey) {
  const cliente = new ssh2.Client();
  const linha = { viva: true, canais: [], uso: Date.now() };
  const erroDaCasa = (err) => {
    console.error('email: ssh', err.level || '', err.message);
    return err.level === 'client-authentication'
      ? new EmailError('A hospedagem ainda não liberou a chave do sistema para os e-mails.', 503)
      : new EmailError('A hospedagem dos e-mails não respondeu agora. Tente de novo em instantes.', 502);
  };
  await new Promise((ok, falha) => {
    cliente
      .on('ready', ok)
      .on('error', (err) => {
        linha.viva = false;
        falha(erroDaCasa(err));
      })
      .on('close', () => {
        linha.viva = false;
        falha(new EmailError('A hospedagem fechou a conexão. Tente de novo em instantes.', 502));
      });
    cliente.connect({
      host,
      port,
      username,
      privateKey,
      authHandler: ['publickey'], // sem a tentativa vazia que o padrão faz antes
      algorithms: { serverHostKey: ['ssh-ed25519'] },
      hostVerifier: (k) => k.toString('base64') === chave,
      readyTimeout: 15000
    });
  });

  linha.fechar = () => {
    linha.viva = false;
    cliente.end();
  };
  linha.canal = async () => {
    linha.canais = linha.canais.filter((c) => c.vivo);
    const livre = linha.canais.find((c) => c.livre);
    if (livre) {
      livre.livre = false;
      return livre;
    }
    const novo = await new Promise((ok, falha) =>
      cliente.exec('ponte', (err, canal) => (err ? falha(caiu('A hospedagem não aceitou o pedido. Tente de novo.')) : ok(novoCanal(canal))))
    );
    novo.livre = false;
    // passou do limite: atende este pedido e fecha
    if (linha.canais.length < CANAIS) linha.canais.push(novo);
    else novo.avulso = true;
    return novo;
  };
  return linha;
}

// `credencial()` → { hospedagem, privateKey }
export function criarLinha(credencial) {
  let atual = null; // promessa da linha aberta
  let faxina;

  const largar = async () => {
    const velha = atual;
    atual = null;
    clearTimeout(faxina);
    await velha?.then((l) => l.fechar(), () => {});
  };
  // Vários pedidos ao mesmo tempo dividem a mesma linha, inclusive a que substitui uma morta.
  const pegar = async () => {
    const velha = atual;
    if (velha) {
      const l = await velha; // se não abriu, o erro é o mesmo para todos que esperavam
      if (l.viva) return l;
      if (atual !== velha) return pegar();
      atual = null;
    }
    const nova = credencial().then((c) => abrir(c.hospedagem, c.privateKey));
    atual = nova;
    nova.catch(() => atual === nova && (atual = null));
    return nova;
  };
  const noCanal = async (l, pedido, limite) => {
    const canal = await l.canal();
    try {
      return await canal.pedir(pedido, limite);
    } finally {
      if (canal.avulso) canal.fechar();
    }
  };

  async function pedir(pedido, { escreve = false } = {}) {
    let l = await pegar();
    const parada = Date.now() - l.uso;
    if (parada > (escreve ? 3000 : PARADA)) {
      try {
        await noCanal(l, { funcao: 'oi' }, TESTE);
      } catch {
        l.fechar();
        l = await pegar();
      }
    }
    l.uso = Date.now();
    clearTimeout(faxina);
    faxina = setTimeout(largar, FECHAR);
    faxina.unref?.();
    try {
      return await noCanal(l, pedido, 50000);
    } catch (err) {
      if (!err.caiu || err.status === 504 || escreve) throw err;
      l.fechar();
      l = await pegar();
      return await noCanal(l, pedido, 50000);
    } finally {
      l.uso = Date.now();
    }
  }
  return { pedir, largar };
}

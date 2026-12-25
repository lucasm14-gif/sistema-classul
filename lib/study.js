// Estudos do app Ideal: aulas de chinês (do zero) e de ENEM 2027.
//
// Todo o conteúdo é escrito pelo Hermes (VPS do Lucas, assinatura da OpenAI dele),
// para não gastar a chave paga. O iPhone pede pela chave do Ideal; a aula e as
// questões são duas chamadas separadas para cada uma caber no tempo da função.
// O Hermes só responde texto de forma síncrona — uma aula inteira levou ~50 s,
// separadas levam ~20 s (teoria) e ~30 s (questões).
import { hermesFetch, parseJsonLoose, QuoteError } from './quotes.js';

const TIMEOUT_MS = Number(process.env.STUDY_TIMEOUT_MS) || 55000; // a função tem maxDuration 60 s (vercel.json)

export class StudyError extends QuoteError {}

const clean = (v, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const text = (v, max = 4000) => String(v ?? '').trim().slice(0, max);
// O modelo costuma numerar títulos e enunciados ("1. …"); o app já numera.
const unnumber = (v) => String(v ?? '').replace(/^\s*(?:\d{1,2}|[A-Ea-e])\s*[.)\-–:]\s+/, '');
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);

const ALUNO = {
  chines:
    'Aluno brasileiro aprendendo chinês mandarim do zero (nível HSK 1), estudando 30 minutos por dia de manhã. ' +
    'Escreva sempre caracteres simplificados com pinyin com marcas de tom (ex.: nǐ hǎo) e tradução em português.',
  enem:
    'Aluno brasileiro que terminou o ensino médio há 4 anos e está retomando tudo do começo para o ENEM 2027. ' +
    'Explique como para quem esqueceu a base, com linguagem simples, exemplos do cotidiano e foco no que mais cai no ENEM. ' +
    'Não use LaTeX nem tabelas: escreva contas com símbolos simples (×, ÷, ², √, %, frações como 3/4).'
};

function header({ track, area, topic, anteriores }) {
  const linhas = [
    'Você é professor particular. Responda SOMENTE com um objeto JSON válido, sem texto fora dele e sem ```.',
    ALUNO[track],
    `Matéria: ${track === 'chines' ? 'Chinês' : area || 'ENEM'}. Tema da aula: "${topic}".`
  ];
  if (anteriores.length) linhas.push(`Temas que ele já estudou (pode usar o vocabulário deles): ${anteriores.join('; ')}.`);
  return linhas.join('\n');
}

// Canais brasileiros de referência por área: o modelo sugere a busca, o app monta o link
// do YouTube (nada de ids de vídeo inventados).
const CANAIS = {
  Matemática: 'Equaciona Matemática, Professor Ferretto, Gis com Giz, Matemática Rio',
  Natureza: 'Biologia Total (Jubilut), Professor Samuel Cunha, Física Total (Ivys Urquiza), Professor Boaro, Química em Ação, Me Salva!',
  Humanas: 'Débora Aladim, Parabólica, Se Liga Nessa História, Professor Rodolfo Neves, Descomplica',
  Linguagens: 'Professor Noslen, Português com Letícia, Descomplica, Me Salva!',
  Redação: 'Professor Noslen, Redação ENEM com Prof. Mila, Descomplica'
};

const TIPOS_PASSO = [
  '{"tipo":"prever","pergunta":"o aluno chuta antes de aprender","opcoes":["",""],"correta":0,"revela":"a explicação depois do chute, 2 frases"}',
  '{"tipo":"ideia","titulo":"","texto":"até 3 frases; pode usar **negrito**","exemplo":"um exemplo concreto do dia a dia, 1 frase","imagem":"(opcional) o que a ilustração deve mostrar"}',
  '{"tipo":"explicar","pergunta":"Explique com suas palavras: …","chave":["ponto essencial que a resposta precisa ter"]}',
  '{"tipo":"checar","pergunta":"","opcoes":["","",""],"correta":0,"porque":"por que a certa é certa","dica":"empurrãozinho se errar, sem dar a resposta"}',
  '{"tipo":"resolvido","enunciado":"problema curto no estilo ENEM","etapas":[{"pergunta":"o que fazer agora?","faz":"o passo feito, com a conta"}],"resposta":""}',
  '{"tipo":"completar","frase":"frase com ___ no lugar de UMA palavra ou número","resposta":"","aceitas":["outras formas certas"],"porque":""}',
  '{"tipo":"vf","itens":[{"texto":"","v":true,"porque":""}]}',
  '{"tipo":"ligar","titulo":"","pares":[["termo","o que é"]]}',
  '{"tipo":"ordenar","titulo":"","itens":["já na ordem certa"]}',
  '{"tipo":"fluxo","titulo":"","itens":["etapa curta","etapa curta"],"ciclo":false}',
  '{"tipo":"grafico","titulo":"","expr":"a*x+b","params":[{"nome":"a","min":-5,"max":5,"valor":1,"rotulo":"o que a é"}],"xmin":-10,"xmax":10,"pergunta":"o que acontece quando você mexe em a?"}',
  '{"tipo":"barras","titulo":"","dados":[{"rotulo":"","valor":0}],"unidade":""}'
];
const REGRAS_PASSO =
  'Nunca dois "ideia" seguidos: depois de cada ideia vem algo para ele fazer. "correta" é o índice (começa em 0); varie a posição. ' +
  '"ligar" e "ordenar" com 3 a 5 itens curtos; em "ordenar", só use sequências com uma única ordem possível. Visuais: "grafico" quando houver função ou relação numérica (expr em notação simples com x e os parâmetros: + - * / ^ sqrt sin cos abs log exp pi), ' +
  '"fluxo" para processos, ciclos, cadeias ou linhas do tempo, "barras" para comparar quantidades. ' +
  '"imagem" vira uma ilustração gerada por IA: descreva uma cena ou diagrama concreto (o que aparece, onde, setas, cortes), nunca só o nome do conceito.';

// Aula do ENEM em passos curtos e interativos, no estilo Brilliant/Khan Academy:
// chuta antes, uma ideia por vez, checagem logo depois, exemplo resolvido revelado
// etapa por etapa, gráfico com controles, ligar/ordenar e um desafio no fim.
// Inteira, levava ~56 s no Hermes (a função tem 60 s), então vem em duas partes:
// a 1 ensina o conceito (o aluno já começa) e a 2 traz exemplo, prática e desafio.
function promptAulaEnem(ctx, parte, base) {
  const comum = [
    header(ctx),
    'A aula NÃO é um texto corrido: é uma sequência de passos curtos que o aluno vai fazendo na tela, como no Brilliant e na Khan Academy. ' +
      'Cada explicação cabe em até 3 frases curtas; o resto ele aprende fazendo.',
    'Tipos de passo (cada passo é um objeto com "tipo"):',
    ...TIPOS_PASSO,
    REGRAS_PASSO
  ];
  if (parte === 1) {
    return [
      ...comum,
      'Agora escreva só a PRIMEIRA METADE da aula: o conceito.',
      'Formato: {"titulo":"","resumo":"uma frase","gancho":"pergunta curiosa do cotidiano que abre a aula","passos":[…]}',
      '7 ou 8 passos. Comece com "prever". Apresente as ideias centrais uma por vez, cada uma seguida de "checar", "completar", "vf" ou "ligar". Inclua 1 visual (grafico, fluxo ou barras). ' +
        'Coloque "imagem" nos 2 "ideia" dos conceitos mais importantes (os que ficam mais claros vendo). ' +
        'O penúltimo ou último passo é um "explicar" (técnica Feynman) sobre a ideia principal, com 2 a 3 pontos em "chave". ' +
        'Não coloque exemplo resolvido nem desafio final: isso vem na segunda metade.'
    ].join('\n');
  }
  const canais = CANAIS[ctx.area] || 'Me Salva!, Descomplica, Khan Academy Brasil';
  const feito = (base?.passos || [])
    .filter((p) => p.tipo === 'ideia' || p.tipo === 'fluxo')
    .map((p) => (p.tipo === 'ideia' ? `- ${p.titulo}: ${p.texto}` : `- ${p.titulo}: ${p.itens.join(' → ')}`))
    .join('\n');
  return [
    ...comum,
    `A primeira metade da aula ("${base?.titulo || ctx.topic}") já ensinou:`,
    feito,
    'Agora escreva só a SEGUNDA METADE: aplicar no estilo do ENEM. Não repita as ideias acima.',
    'Formato: {"passos":[…],"dicas":[""],"videos":[{"canal":"","busca":""}]}',
    '5 ou 6 passos: 1 "resolvido" com 3 a 5 etapas logo no começo; depois prática variada (completar, ordenar, vf, ligar, checar) e, se ajudar, um visual; ' +
      'termine com um "checar" difícil no estilo ENEM, com texto-base curto.',
    'Em "dicas", 2 a 3 pegadinhas ou atalhos do ENEM.',
    `Em "videos", 2 sugestões de aulas no YouTube de canais brasileiros conhecidos (de preferência: ${canais}); "busca" é o texto para buscar a aula sobre este tema.`
  ].join('\n');
}

function promptAula(ctx) {
  if (ctx.track === 'enem') return promptAulaEnem(ctx, 1);
  const vocab = '"vocab":[{"hanzi":"","pinyin":"","pt":""}],';
  const regras =
    'Use 3 a 4 seções curtas. Cada seção traz frases de exemplo em caracteres + pinyin + tradução. ' +
    'Coloque 5 a 8 palavras novas no vocab, só da lista oficial do HSK 1 (ou da base de pinyin/tons, nos fundamentos), as mais úteis do tema. ' +
    'Em "dicas", 2 a 3 pegadinhas comuns de brasileiros (tons, pronúncia, ordem das palavras).';
  return [
    header(ctx),
    `Formato: {"titulo":"","resumo":"uma frase","secoes":[{"titulo":"","texto":"explicação em português; pode usar **negrito** e listas com - "}],${vocab}"dicas":[""]}`,
    regras
  ].join('\n');
}

function promptQuestoes(ctx) {
  const n = ctx.track === 'chines' ? 4 : 3;
  const alt = ctx.track === 'chines' ? 4 : 5;
  const estilo =
    ctx.track === 'chines'
      ? 'Questões de fixação: significado, pinyin e tom, e completar frases curtas.'
      : 'Questões no estilo do ENEM: texto-base curto com contexto do cotidiano, comando claro.';
  const linhas = [
    header(ctx),
    `Formato: {"questoes":[{"enunciado":"","alternativas":[${Array(alt).fill('""').join(',')}],"correta":0,"explicacao":"por que a certa está certa"}]}`,
    `Escreva ${n} questões com ${alt} alternativas cada, da mais fácil para a mais difícil. ${estilo} "correta" é o índice (começa em 0) da alternativa certa; varie a posição.`
  ];
  if (ctx.evitar.length) linhas.push(`Não repita estas questões que ele já fez: ${ctx.evitar.join(' | ')}`);
  return linhas.join('\n');
}

function promptPergunta(ctx, { pergunta, resumo, historico }) {
  const linhas = [
    'Você é professor particular. Responda em português, direto e didático, em no máximo 3 parágrafos curtos (pode usar listas com - e **negrito**). Responda só em texto.',
    ALUNO[ctx.track],
    `Ele está na aula "${ctx.topic}"${ctx.area ? ` (${ctx.area})` : ''}.${resumo ? ` Resumo da aula: ${resumo}` : ''}`
  ];
  if (historico.length) {
    linhas.push('Conversa até aqui:');
    for (const h of historico) linhas.push(`ALUNO: ${h.p}\nPROFESSOR: ${h.r}`);
  }
  linhas.push(`Pergunta do aluno: ${pergunta}`);
  return linhas.join('\n');
}

const opts = (v, min, max) => list(v, max).map((o) => clean(String(o ?? '').replace(/^\s*[A-Ea-e]\s*[.)]\s+/, ''), 300)).filter(Boolean);
const idx = (v, n) => {
  const i = Number(v);
  return Number.isInteger(i) && i >= 0 && i < n ? i : null;
};
const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);

/** Um passo da aula interativa, conferido campo a campo; passo quebrado vira null. */
function normPasso(p) {
  const tipo = clean(p?.tipo, 20).toLowerCase();
  if (tipo === 'ideia') {
    const texto = text(p.texto, 900);
    const imagem = clean(p.imagem, 500);
    return texto ? { tipo, titulo: clean(unnumber(p.titulo), 120), texto, exemplo: clean(p.exemplo, 400), ...(imagem ? { imagem } : {}) } : null;
  }
  if (tipo === 'explicar') {
    const pergunta = clean(p.pergunta, 400);
    const chave = list(p.chave, 4).map((c) => clean(c, 200)).filter(Boolean);
    return pergunta && chave.length ? { tipo, pergunta, chave } : null;
  }
  if (tipo === 'prever' || tipo === 'checar') {
    const opcoes = opts(p.opcoes, 2, 5);
    const correta = idx(p.correta, opcoes.length);
    const pergunta = text(p.pergunta, 1200);
    if (!pergunta || opcoes.length < 2 || correta == null) return null;
    return tipo === 'prever'
      ? { tipo, pergunta, opcoes, correta, revela: text(p.revela, 900) }
      : { tipo, pergunta, opcoes, correta, porque: text(p.porque, 900), dica: clean(p.dica, 400) };
  }
  if (tipo === 'resolvido') {
    const etapas = list(p.etapas, 6)
      .map((e) => ({ pergunta: clean(e?.pergunta, 200), faz: text(e?.faz, 700) }))
      .filter((e) => e.faz);
    const enunciado = text(p.enunciado, 1500);
    return enunciado && etapas.length ? { tipo, enunciado, etapas, resposta: clean(p.resposta, 300) } : null;
  }
  if (tipo === 'completar') {
    const frase = clean(p.frase, 400);
    const resposta = clean(p.resposta, 80);
    if (!frase.includes('___') || !resposta) return null;
    return { tipo, frase, resposta, aceitas: list(p.aceitas, 6).map((a) => clean(a, 80)).filter(Boolean), porque: text(p.porque, 600) };
  }
  if (tipo === 'vf') {
    const itens = list(p.itens, 5)
      .map((i) => ({ texto: clean(i?.texto, 300), v: i?.v === true || i?.v === 'true', porque: clean(i?.porque, 400) }))
      .filter((i) => i.texto);
    return itens.length ? { tipo, itens } : null;
  }
  if (tipo === 'ligar') {
    const pares = list(p.pares, 6)
      .map((x) => (Array.isArray(x) ? [clean(x[0], 80), clean(x[1], 160)] : [clean(x?.a ?? x?.termo, 80), clean(x?.b ?? x?.def, 160)]))
      .filter(([a, b]) => a && b);
    return pares.length >= 2 ? { tipo, titulo: clean(p.titulo, 160), pares } : null;
  }
  if (tipo === 'ordenar' || tipo === 'fluxo') {
    const itens = list(p.itens, 8).map((x) => clean(x, 120)).filter(Boolean);
    if (itens.length < 2) return null;
    return tipo === 'fluxo' ? { tipo, titulo: clean(p.titulo, 160), itens, ciclo: Boolean(p.ciclo) } : { tipo, titulo: clean(p.titulo, 160), itens };
  }
  if (tipo === 'grafico') {
    const expr = clean(p.expr, 120).replace(/\*\*/g, '^');
    if (!expr || !/^[0-9a-z_+\-*/^().,\s]+$/i.test(expr)) return null;
    const params = list(p.params, 3)
      .map((q) => {
        const nome = clean(q?.nome, 6);
        let min = num(q?.min, -5);
        let max = num(q?.max, 5);
        if (min >= max) [min, max] = [-5, 5];
        return { nome, min, max, valor: Math.min(max, Math.max(min, num(q?.valor, (min + max) / 2))), rotulo: clean(q?.rotulo, 80) };
      })
      .filter((q) => /^[a-z][a-z0-9_]{0,5}$/i.test(q.nome) && q.nome.toLowerCase() !== 'x');
    let xmin = num(p.xmin, -10);
    let xmax = num(p.xmax, 10);
    if (xmin >= xmax) [xmin, xmax] = [-10, 10];
    return { tipo, titulo: clean(p.titulo, 160), expr, params, xmin, xmax, pergunta: text(p.pergunta, 500) };
  }
  if (tipo === 'barras') {
    const dados = list(p.dados, 8)
      .map((d) => ({ rotulo: clean(d?.rotulo, 40), valor: Number(d?.valor) }))
      .filter((d) => d.rotulo && Number.isFinite(d.valor));
    return dados.length >= 2 ? { tipo, titulo: clean(p.titulo, 160), dados, unidade: clean(p.unidade, 20) } : null;
  }
  return null;
}

/** Texto corrido da aula interativa, para o iPhone (que só lê "secoes"). */
function secoesDePassos(passos) {
  const out = [];
  for (const p of passos) {
    if (p.tipo === 'ideia') out.push({ titulo: p.titulo || 'Ideia', texto: [p.texto, p.exemplo && `Exemplo: ${p.exemplo}`].filter(Boolean).join('\n') });
    else if (p.tipo === 'resolvido')
      out.push({ titulo: 'Exemplo resolvido', texto: [p.enunciado, ...p.etapas.map((e) => `- ${e.faz}`), p.resposta && `**Resposta:** ${p.resposta}`].filter(Boolean).join('\n') });
    else if (p.tipo === 'fluxo') out.push({ titulo: p.titulo || 'Processo', texto: p.itens.join(' → ') });
  }
  return out;
}

function normPassos(raw, max, minInterativos) {
  const passos = list(raw, max).map(normPasso).filter(Boolean);
  const interativos = passos.filter((p) => !['ideia', 'fluxo', 'barras'].includes(p.tipo)).length;
  let imgs = 0;
  for (const p of passos) if (p.imagem && ++imgs > 2) delete p.imagem; // no máximo 2 por metade (~40 s cada)
  if (passos.length < 3 || interativos < minInterativos) throw new StudyError('O Hermes devolveu uma aula curta demais. Tente de novo.', 502);
  return passos;
}

/** Junta a segunda metade (exemplo, prática, desafio, dicas e vídeos) à primeira. */
export function juntarAula(base, raw) {
  const extra = normPassos(raw.passos, 8, 2);
  const passos = [...(base.passos || []), ...extra];
  return {
    ...base,
    pendente: false,
    passos,
    secoes: secoesDePassos(passos),
    dicas: list(raw.dicas, 5).map((d) => clean(d, 400)).filter(Boolean),
    videos: list(raw.videos, 3)
      .map((v) => ({ canal: clean(v?.canal, 60), busca: clean(v?.busca, 120) }))
      .filter((v) => v.busca)
  };
}

function normAula(raw, track) {
  if (track === 'enem' && Array.isArray(raw.passos)) {
    const passos = normPassos(raw.passos, 11, 2);
    return {
      versao: 2,
      pendente: true, // falta a segunda metade (aula2)
      titulo: clean(raw.titulo, 140),
      resumo: clean(raw.resumo, 400),
      gancho: clean(raw.gancho, 300),
      passos,
      secoes: secoesDePassos(passos),
      vocab: [],
      dicas: [],
      videos: []
    };
  }
  const secoes = list(raw.secoes, 6)
    .map((s) => ({ titulo: clean(unnumber(s?.titulo), 120), texto: text(s?.texto, 3000) }))
    .filter((s) => s.texto);
  if (!secoes.length) throw new StudyError('O Hermes devolveu uma aula vazia. Tente de novo.', 502);
  return {
    titulo: clean(raw.titulo, 140),
    resumo: clean(raw.resumo, 400),
    secoes,
    vocab:
      track === 'chines'
        ? list(raw.vocab, 12)
            .map((v) => ({ hanzi: clean(v?.hanzi, 20), pinyin: clean(v?.pinyin, 60), pt: clean(v?.pt, 120) }))
            .filter((v) => v.hanzi && v.pt)
        : [],
    dicas: list(raw.dicas, 5).map((d) => clean(d, 400)).filter(Boolean)
  };
}

function normQuestoes(raw) {
  const questoes = list(raw.questoes, 6)
    .map((q) => {
      const alternativas = list(q?.alternativas, 5).map((a) => clean(String(a ?? '').replace(/^\s*[A-Ea-e]\s*[.)]\s+/, ''), 500)).filter(Boolean);
      const correta = Number(q?.correta);
      return { enunciado: text(unnumber(q?.enunciado), 2500), alternativas, correta, explicacao: text(q?.explicacao, 1500) };
    })
    .filter((q) => q.enunciado && q.alternativas.length >= 2 && Number.isInteger(q.correta) && q.correta >= 0 && q.correta < q.alternativas.length);
  if (!questoes.length) throw new StudyError('O Hermes não devolveu questões válidas. Tente de novo.', 502);
  return { questoes };
}

async function ask(texto) {
  const data = await hermesFetch('', { method: 'POST', body: JSON.stringify({ texto, modo: 'texto' }) }, TIMEOUT_MS);
  if (!data.texto) {
    throw new StudyError(data.tarefa ? 'O Hermes entendeu o pedido como imagem. Escreva de outro jeito.' : 'O Hermes não respondeu nada.', 502);
  }
  return String(data.texto);
}

function promptExplicar(ctx, { questao, alternativas, correta, escolha, temas }) {
  const letras = ['A', 'B', 'C', 'D', 'E'];
  return [
    'Você é professor particular de cursinho. Responda SOMENTE com um objeto JSON válido, sem texto fora dele e sem ```.',
    ALUNO.enem,
    `Área: ${ctx.area || 'ENEM'}. Questão real do ENEM (se citar uma imagem ou gráfico que você não vê, explique o raciocínio mesmo assim):`,
    questao,
    ...alternativas.map((a, i) => `${letras[i]}) ${a}`),
    `Gabarito: ${correta}.${escolha && escolha !== correta ? ` O aluno marcou ${escolha}.` : ''}`,
    'Formato: {"explicacao":"resolução passo a passo, curta, em português; pode usar **negrito** e listas com - ",' +
      '"erro":"por que a alternativa que ele marcou parece certa e onde está a armadilha (vazio se acertou)",' +
      '"conceito":"a ideia que a questão cobra, numa frase","tema_id":"o id do tema abaixo que ele deve rever"}',
    `Temas do curso (use exatamente um id): ${temas.join('; ')}`
  ].join('\n');
}

function promptAvaliar({ area, tema, pergunta, chave, resposta }) {
  return [
    'Você é professor particular exigente e encorajador. Responda SOMENTE com um objeto JSON válido, sem texto fora dele e sem ```.',
    ALUNO.enem,
    `Aula: "${tema}" (${area || 'ENEM'}). Pedi para ele explicar com as próprias palavras (técnica Feynman):`,
    pergunta,
    `Pontos essenciais que uma boa explicação tem: ${chave.join(' | ')}`,
    `Explicação do aluno: «${resposta}»`,
    'Julgue o entendimento, não a escrita. "certo" = tem todos os pontos essenciais sem erro conceitual; "quase" = falta algum ponto ou há imprecisão; "errado" = erro conceitual ou fora do tema.',
    'Formato: {"veredito":"certo|quase|errado","comentario":"1 a 2 frases falando com ele (você)","acertou":["o que ele explicou bem"],"faltou":["o que faltou ou está errado"],"modelo":"uma explicação modelo curta, 2 a 3 frases simples"}'
  ].join('\n');
}

function promptRedacao(ctx, { texto }) {
  return [
    'Você é corretor experiente da redação do ENEM. Responda SOMENTE com um objeto JSON válido, sem texto fora dele e sem ```.',
    'Corrija como a banca do INEP, nas 5 competências, com notas de 0 a 200 em degraus de 40 (0, 40, 80, 120, 160, 200). Seja exigente e honesto.',
    'C1 norma culta; C2 compreender o tema e o tipo dissertativo-argumentativo com repertório; C3 selecionar e organizar argumentos; ' +
      'C4 coesão; C5 proposta de intervenção com agente, ação, meio/modo, finalidade e detalhamento, respeitando os direitos humanos.',
    `Tema: "${ctx.topic}"`,
    'Redação do aluno:',
    texto,
    'Formato: {"competencias":[{"n":1,"nota":0,"comentario":"o que tirou ponto, com trechos citados"}],"total":0,' +
      '"fortes":["…"],"melhorar":["ações concretas para a próxima"],"reescrita":"a introdução reescrita como seria nota 1000"}'
  ].join('\n');
}

function normRedacao(raw) {
  const comps = [1, 2, 3, 4, 5].map((n) => {
    const c = list(raw.competencias, 5).find((x) => Number(x?.n) === n) || {};
    const nota = Math.min(200, Math.max(0, Math.round((Number(c.nota) || 0) / 40) * 40));
    return { n, nota, comentario: text(c.comentario, 1500) };
  });
  return {
    competencias: comps,
    total: comps.reduce((s, c) => s + c.nota, 0),
    fortes: list(raw.fortes, 5).map((x) => clean(x, 400)).filter(Boolean),
    melhorar: list(raw.melhorar, 6).map((x) => clean(x, 400)).filter(Boolean),
    reescrita: text(raw.reescrita, 2500)
  };
}

// Conversa em chinês: o Hermes faz um papel, responde curto e corrige com jeito.
async function conversa(body) {
  const historico = list(body.historico, 40).slice(-10).map((h) => ({ eu: h?.quem === 'eu', zh: clean(h?.zh, 300) })).filter((h) => h.zh);
  const fala = clean(body.fala, 300);
  const linhas = [
    'Você é parceiro de conversação em chinês mandarim. Responda SOMENTE com um objeto JSON válido, sem texto fora dele e sem ```.',
    ALUNO.chines,
    `Cena: você é ${clean(body.papel, 120) || 'um amigo chinês paciente'}. O objetivo do aluno: ${clean(body.objetivo, 200) || 'conversar'}.`,
    `Use só vocabulário do HSK 1, frases de até 10 caracteres${list(body.palavras, 60).length ? `, de preferência com as palavras que ele já estuda: ${list(body.palavras, 60).map((p) => clean(p, 12)).join(' ')}` : ''}.`,
    'Termine quase sempre com uma pergunta simples, para a conversa seguir.'
  ];
  if (historico.length) linhas.push('Conversa até aqui:', ...historico.map((h) => `${h.eu ? 'ALUNO' : 'VOCÊ'}: ${h.zh}`));
  linhas.push(
    fala ? `O aluno disse agora: «${fala}» (pode estar em chinês, pinyin ou português)` : 'Comece você a cena, com uma saudação.',
    'Formato: {"zh":"sua fala em caracteres simplificados","pinyin":"","pt":"tradução",' +
      '"correcao":{"certo":true,"zh":"como um chinês diria o que o aluno quis dizer","pinyin":"","nota":"o que ajustar, 1 frase em português (vazio se estava bom)"},' +
      '"sugestoes":[{"zh":"","pinyin":"","pt":""}]}',
    'Em "sugestoes", 3 respostas possíveis e curtas para o aluno.'
  );
  const raw = parseJsonLoose(await ask(linhas.join('\n')));
  const fr = (f) => ({ zh: clean(f?.zh, 200), pinyin: clean(f?.pinyin, 300), pt: clean(f?.pt, 300) });
  const out = fr(raw);
  if (!out.zh) throw new StudyError('O Hermes não respondeu em chinês. Tente de novo.', 502);
  const c = raw.correcao;
  return {
    ...out,
    correcao: fala && c && clean(c.zh, 200) ? { certo: c.certo === true || c.certo === 'true', zh: clean(c.zh, 200), pinyin: clean(c.pinyin, 300), nota: clean(c.nota, 400) } : null,
    sugestoes: list(raw.sugestoes, 3).map(fr).filter((s) => s.zh)
  };
}

// Pedidos novos (explicar questão real e corrigir redação), além dos antigos.
export async function studyAI(body = {}) {
  if (body.tipo === 'explicar') {
    const ctx = { track: 'enem', area: clean(body.area, 60), topic: 'Questão', anteriores: [], evitar: [] };
    const questao = text(body.questao, 5000);
    if (!questao) throw new StudyError('Falta a questão.');
    const raw = parseJsonLoose(await ask(promptExplicar(ctx, { questao, alternativas: list(body.alternativas, 5), correta: clean(body.correta, 2), escolha: clean(body.escolha, 2), temas: list(body.temas, 120) })));
    const temaId = clean(raw.tema_id, 10).split(':')[0].trim();
    return { explicacao: text(raw.explicacao, 4000), erro: text(raw.erro, 1500), conceito: clean(raw.conceito, 400), tema_id: /^[a-z]{2,4}\d{2}$/.test(temaId) ? temaId : null };
  }
  if (body.tipo === 'avaliar') {
    const resposta = text(body.resposta, 2000);
    if (resposta.length < 8) throw new StudyError('Escreva a sua explicação.');
    const raw = parseJsonLoose(await ask(promptAvaliar({ area: clean(body.area, 60), tema: clean(body.tema, 160), pergunta: clean(body.pergunta, 400), chave: list(body.chave, 4).map((c) => clean(c, 200)), resposta })));
    const veredito = ['certo', 'quase', 'errado'].includes(raw.veredito) ? raw.veredito : 'quase';
    return {
      veredito,
      comentario: text(raw.comentario, 800),
      acertou: list(raw.acertou, 4).map((x) => clean(x, 200)).filter(Boolean),
      faltou: list(raw.faltou, 4).map((x) => clean(x, 200)).filter(Boolean),
      modelo: text(raw.modelo, 800)
    };
  }
  if (body.tipo === 'conversa') return conversa(body);
  if (body.tipo === 'redacao') {
    const ctx = { track: 'enem', area: 'Redação', topic: clean(body.tema, 300), anteriores: [], evitar: [] };
    return normRedacao(parseJsonLoose(await ask(promptRedacao(ctx, { texto: String(body.texto || '').slice(0, 6000) }))));
  }
  return study(body);
}

// Corpo: { tipo: 'aula'|'questoes'|'pergunta', trilha: 'chines'|'enem', area, tema,
//          anteriores[], evitar[], pergunta, resumo, historico[{p,r}] }
export async function study(body = {}) {
  const tipo = body.tipo;
  const track = body.trilha;
  if (!['chines', 'enem'].includes(track)) throw new StudyError('Trilha inválida.');
  const ctx = {
    track,
    area: clean(body.area, 60),
    topic: clean(body.tema, 160),
    anteriores: list(body.anteriores, 40).map((t) => clean(t, 80)).filter(Boolean),
    evitar: list(body.evitar, 12).map((t) => clean(t, 100)).filter(Boolean)
  };
  if (!ctx.topic) throw new StudyError('Falta o tema.');

  if (tipo === 'aula') return normAula(parseJsonLoose(await ask(promptAula(ctx))), track);
  if (tipo === 'aula2') {
    const base = body.base;
    if (track !== 'enem' || !Array.isArray(base?.passos)) throw new StudyError('Falta a primeira metade da aula.');
    return juntarAula(base, parseJsonLoose(await ask(promptAulaEnem(ctx, 2, base))));
  }
  if (tipo === 'questoes') return normQuestoes(parseJsonLoose(await ask(promptQuestoes(ctx))));
  if (tipo === 'pergunta') {
    const pergunta = text(body.pergunta, 1200);
    if (!pergunta) throw new StudyError('Escreva a pergunta.');
    const historico = list(body.historico, 4).map((h) => ({ p: text(h?.p, 600), r: text(h?.r, 1200) })).filter((h) => h.p && h.r);
    const resposta = text(await ask(promptPergunta(ctx, { pergunta, resumo: clean(body.resumo, 400), historico })), 6000);
    return { resposta };
  }
  throw new StudyError('Tipo de pedido inválido.');
}

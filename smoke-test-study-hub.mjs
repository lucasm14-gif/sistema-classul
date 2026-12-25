// Testa os Estudos guardados no sistema (web do PC + iPhone): aulas, cartões FSRS,
// questões reais do ENEM, caderno de erros, explicação e redação. Nada sai para a
// internet: banco em pg-mem e Hermes falso.
process.env.API_TOKEN = 'teste-token';
delete process.env.HERMES_CLAUDE_KEY;
delete process.env.HERMES_AI_KEY;

import http from 'node:http';
import { newDb } from 'pg-mem';

const ROOT = decodeURIComponent(new URL('.', import.meta.url).pathname).replace(/\/$/, '');
const { _setPoolForTests, setSettings, ensureSchema } = await import(`file://${ROOT}/lib/db.js`);
const mem = newDb();
_setPoolForTests(new (mem.adapters.createPg()).Pool());
const { default: app } = await import(`file://${ROOT}/api/index.js`);
const { schedule } = await import(`file://${ROOT}/lib/fsrs.js`);

const CHAVE = 'chave-estudos';
const AULA = {
  titulo: 'Cumprimentos',
  resumo: 'Como dizer oi.',
  secoes: [{ titulo: 'Oi', texto: '你好 nǐ hǎo = oi' }],
  vocab: [{ hanzi: '你好', pinyin: 'nǐ hǎo', pt: 'oi' }, { hanzi: '谢谢', pinyin: 'xièxie', pt: 'obrigado' }],
  dicas: ['Dois 3º tons seguidos: o primeiro vira 2º']
};
const QUESTOES = {
  questoes: [
    { enunciado: 'Quanto é 10% de 50?', alternativas: ['5', '10', '15', '20', '25'], correta: 0, explicacao: '50 × 0,1' },
    { enunciado: 'Quanto é 20% de 50?', alternativas: ['5', '10', '15', '20', '25'], correta: 1, explicacao: '50 × 0,2' }
  ]
};
const AULA_ENEM = {
  titulo: 'Porcentagem',
  resumo: 'Tudo é multiplicação.',
  gancho: 'Sobe 20% e desce 20%: volta ao mesmo?',
  passos: [
    { tipo: 'prever', pergunta: 'Volta ao mesmo?', opcoes: ['sim', 'não'], correta: 1, revela: 'A base mudou.' },
    { tipo: 'completar', frase: 'Descontar 30% é multiplicar por ____.', resposta: '0,7', aceitas: [], porque: 'Sobram 70%.' },
    { tipo: 'ligar', titulo: 'Fatores', pares: [['+5%', '1,05'], ['-5%', '0,95'], ['+50%', '1,5']] },
    { tipo: 'explicar', pergunta: 'Por que 10% + 10% não é 20%?', chave: ['A base muda', '0,9 × 0,9 = 0,81'] },
    { tipo: 'checar', pergunta: 'Aumento de 8%?', opcoes: ['0,08', '1,08'], correta: 1, dica: 'some 1', porque: '108%' }
  ]
};
const recebidos = [];
const hermes = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const send = (obj) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    };
    const { texto } = JSON.parse(body || '{}');
    recebidos.push(texto);
    if (texto.includes('parceiro de conversação')) {
      return send({ ok: true, texto: JSON.stringify({ zh: '你好！', pinyin: 'Nǐ hǎo!', pt: 'Olá!', correcao: { certo: false, zh: '我想喝茶。', pinyin: 'Wǒ xiǎng hē chá.', nota: 'Faltou o verbo.' }, sugestoes: [{ zh: '谢谢', pinyin: 'xièxie', pt: 'obrigado' }, { zh: '' }] }) });
    }
    if (texto.includes('corretor experiente')) {
      return send({ ok: true, texto: JSON.stringify({ competencias: [1, 2, 3, 4, 5].map((n) => ({ n, nota: n === 5 ? 130 : 160, comentario: `C${n} ok` })), fortes: ['tese clara'], melhorar: ['detalhar a proposta'], reescrita: 'Nova introdução.' }) });
    }
    if (texto.includes('"tema_id"')) return send({ ok: true, texto: JSON.stringify({ explicacao: 'Passo a passo.', erro: 'Confundiu média com mediana.', conceito: 'Medidas de tendência central', tema_id: 'mat09' }) });
    if (texto.includes('"questoes"')) return send({ ok: true, texto: JSON.stringify(QUESTOES) });
    if (texto.includes('"gancho"')) return send({ ok: true, texto: JSON.stringify(AULA_ENEM) });
    if (texto.includes('"passos"')) return send({ ok: true, texto: JSON.stringify({ passos: AULA_ENEM.passos.slice(1), dicas: ['Confira a base.'], videos: [] }) });
    if (texto.includes('"secoes"')) return send({ ok: true, texto: JSON.stringify(AULA) });
    send({ ok: true, texto: 'Resposta da dúvida.' });
  });
});
await new Promise((r) => hermes.listen(3159, r));
const server = app.listen(3158);
const B = 'http://localhost:3158/api';
const H = { 'Content-Type': 'application/json', Authorization: 'Bearer teste-token' };
const check = (name, cond, extra = '') => {
  console.log(`${cond ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  if (!cond) process.exitCode = 1;
};

await ensureSchema();
await setSettings({ hermes_ai_url: 'http://localhost:3159/claude', hermes_ai_key: CHAVE });
let r = await fetch(`${B}/ideal/pin`, { method: 'POST', headers: H, body: JSON.stringify({ pin: '4242' }) });
const token = (await r.json()).token;
r = await fetch(`${B}/ideal/sync-key`, { method: 'POST', headers: { ...H, 'X-Ideal-Token': token } });
const key = (await r.json()).key;

const WEB = (path, body) =>
  fetch(`${B}/ideal/study${path}`, { method: body ? 'POST' : 'GET', headers: { ...H, 'X-Ideal-Token': token }, body: body ? JSON.stringify(body) : undefined }).then(async (x) => ({ status: x.status, b: await x.json() }));
const PHONE = (path, body, k = key) =>
  fetch(`${B}/ideal/phone/study${path}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'X-Ideal-Key': k }, body: body ? JSON.stringify(body) : undefined }).then(async (x) => ({ status: x.status, b: await x.json() }));

// acesso
let x = await fetch(`${B}/ideal/study/state`, { headers: H });
check('web sem a senha do Ideal é bloqueada', x.status === 403);
x = await PHONE('/state', null, 'ideal_errada');
check('iPhone com chave errada é recusado', x.status === 401);

x = await WEB('/state');
check('estado começa vazio, com o roteiro', x.status === 200 && x.b.lessons.length === 0 && x.b.curriculum.topics.length > 90 && x.b.stats.streak === 0, JSON.stringify(x.b).slice(0, 200));
check('plano do dia traz a próxima aula de chinês', x.b.plan.chines.lesson?.id === 'zhf01');

// aula de chinês: gera, conclui, vira cartões
x = await WEB('/lesson/zh01/generate', { what: 'aula' });
check('aula gerada e guardada', x.status === 200 && x.b.lesson?.vocab?.length === 2 && x.b.topic.title.startsWith('Cumprimentos'));
x = await PHONE('/lesson/zh01');
check('iPhone lê a mesma aula', x.status === 200 && x.b.lesson?.titulo === 'Cumprimentos');
x = await WEB('/lesson/zh01/ask', { pergunta: 'Por que muda o tom?' });
check('dúvida fica na conversa da aula', x.status === 200 && x.b.chat.length === 1 && x.b.chat[0].r === 'Resposta da dúvida.');
x = await WEB('/lesson/zh01/complete', { ms: 600000 });
check('concluir aula', x.status === 200 && x.b.completed_at);
x = await WEB('/state');
check('palavras viraram 2 cartões para hoje', x.b.cards.vocab.total === 2 && x.b.due.filter((c) => c.kind === 'vocab').length === 2, JSON.stringify(x.b.cards));
check('dia conta na sequência e nos minutos', x.b.stats.streak === 1 && x.b.stats.todayMinutes === 10);
const card = x.b.due.find((c) => c.data.hanzi === '你好');
check('cartão mostra a prévia de cada botão', card && card.preview[1].includes('min') && card.preview[3].endsWith('d'));

// revisão FSRS
x = await PHONE('/review', { id: card.id, grade: 3, mode: 'reconhecer' });
check('bom num cartão novo = volta em dias', x.status === 200 && new Date(x.b.due) > new Date(Date.now() + 2 * 86400000) && x.b.state === 2, JSON.stringify(x.b));
const other = (await WEB('/state')).b.due.find((c) => c.kind === 'vocab');
x = await WEB('/review', { id: other.id, grade: 1 });
check('errei = volta em minutos, ainda hoje', x.status === 200 && new Date(x.b.due) < new Date(Date.now() + 5 * 60000) && x.b.state === 1);

// FSRS puro: um cartão bom várias vezes cresce o intervalo
let c = { state: 0 };
let t = new Date('2026-01-01T12:00:00Z');
const gaps = [];
for (let i = 0; i < 5; i++) {
  c = schedule(c, 3, t);
  gaps.push(Math.round((c.due - t) / 86400000));
  t = c.due;
}
check('intervalos crescem a cada acerto', gaps.every((g, i) => i === 0 || g > gaps[i - 1]), gaps.join(' → '));
const lapse = schedule({ ...c, state: 2 }, 1, t);
check('esquecer derruba a estabilidade e conta lapso', lapse.stability < c.stability && lapse.lapses === 1 && lapse.state === 3);

// ENEM: questões da IA e caderno de erros
await WEB('/lesson/mat04/generate', { what: 'aula' });
x = await WEB('/lesson/mat04/generate', { what: 'questoes' });
check('questões da IA guardadas', x.b.quiz?.questoes?.length === 2);
check('aula de ENEM é pedida em passos interativos', recebidos.some((p) => p.includes('"gancho"') && p.includes('"passos"')));
x = await WEB('/lesson/mat04/answer', { index: 0, choice: 0, ms: 40000 });
check('acerto conta', x.b.answered === 1 && x.b.correct === 1 && x.b.quiz.questoes[0].escolha === 0);
x = await WEB('/lesson/mat04/answer', { index: 1, choice: 3 });
check('erro conta', x.b.answered === 2 && x.b.correct === 1);
x = await WEB('/lesson/mat04/answer', { index: 1, choice: 1 });
check('não dá para responder duas vezes', x.b.answered === 2);

// questão real
x = await WEB('/attempt', { ref: 'enem:2023:140', discipline: 'matematica', year: 2023, index: 140, chosen: 'C', correct: 'E', ok: false, ms: 120000 });
check('erro em questão real registrado', x.status === 200);
x = await WEB('/attempt', { ref: 'enem:2023:141', discipline: 'matematica', year: 2023, index: 141, chosen: 'E', correct: 'E', ok: true, mode: 'simulado', simulado: 's1' });
x = await WEB('/attempt', { ref: 'nada', ok: true });
check('ref inválida recusada', x.status === 400);
x = await WEB('/errors');
check('caderno de erros tem a real e a da IA, para amanhã', x.b.length === 2 && x.b.every((e) => new Date(e.due) > new Date()), JSON.stringify(x.b.map((e) => e.ref)));
x = await WEB('/explain', { ref: 'enem:2023:140', area: 'Matemática', questao: 'Comparando média, mediana e moda…', alternativas: ['a', 'b', 'c', 'd', 'e'], correta: 'E', escolha: 'C' });
check('Hermes explica e aponta o tema', x.status === 200 && x.b.tema_id === 'mat09' && x.b.erro.includes('mediana'));
x = await WEB('/errors');
const real = x.b.find((e) => e.ref === 'enem:2023:140');
check('explicação fica guardada no erro, ligada ao tema', real.data.explicacao === 'Passo a passo.' && real.topic_id === 'mat09');
x = await WEB('/state');
const mat = x.b.stats.byArea.find((a) => a.area === 'Matemática');
check('acerto por área soma IA + reais', mat && mat.answered === 4 && mat.correct === 2, JSON.stringify(x.b.stats.byArea));
check('questões de hoje contam no plano (só da área do dia)', x.b.plan.enem.questionsDone === (x.b.plan.enem.weekend || x.b.plan.enem.area === 'Matemática' ? 4 : 0), JSON.stringify(x.b.plan.enem));

// redação
x = await WEB('/essay', { tema: 'Democratização do acesso ao cinema no Brasil', texto: 'curto demais' });
check('redação curta recusada', x.status === 400);
const texto = Array(80).fill('palavra').join(' ');
x = await WEB('/essay', { tema: 'Democratização do acesso ao cinema no Brasil', texto });
check('redação corrigida nas 5 competências, degraus de 40', x.status === 200 && x.b.feedback.total === 760 && x.b.feedback.competencias[4].nota === 120, JSON.stringify(x.b.feedback?.competencias?.map((c) => c.nota)));
x = await WEB('/state');
check('redação aparece na lista', x.b.essays.length === 1 && x.b.essays[0].nota === 760);

x = await WEB('/tones', { total: 10, correct: 9, ms: 60000 });
check('treino de tons registrado', x.status === 200);
x = await WEB('/lesson/xx99');
check('tema inexistente = 404', x.status === 404);

// ---- app de estudos: baralho do HSK, cartas prontas, certeza, motivo, metas e conversa
x = await WEB('/cards', { cards: [{ kind: 'vocab', hanzi: '你好', pinyin: 'nǐ hǎo', pt: 'olá' }, { kind: 'vocab', hanzi: '水', pinyin: 'shuǐ', pt: 'água' }] });
check('palavra nova entra no baralho, a que já existe não duplica', x.status === 200 && x.b.length === 2 && x.b[0].reps === 1 && x.b[1].reps === 0, JSON.stringify(x.b.map((c) => [c.ref, c.reps])));
await WEB('/review', { id: x.b[1].id, grade: 3 });
x = await WEB('/state');
check('conta as palavras apresentadas hoje', x.b.plan.chines.newToday === 1 && x.b.cards.vocab.total === 3);
x = await WEB('/cards', { cards: [{ kind: 'vocab', hanzi: 'drop table', pt: 'x' }] });
check('palavra que não é chinês é recusada', x.status === 400);
x = await WEB('/cards', { cards: [{ kind: 'conceito', ref: 'enem:2023:1', frente: 'a', verso: 'b' }] });
check('carta não pode se passar por questão', x.status === 400);
x = await WEB('/cards', { cards: [{ kind: 'conceito', ref: 'b:mat:01', area: 'Matemática', tema: 'Fórmulas', frente: 'Área do triângulo', verso: 'b × h ÷ 2' }] });
const carta = x.b[0];
check('carta de baralho pronto entra para hoje', x.status === 200 && carta.kind === 'conceito' && new Date(carta.due) <= new Date());
x = await WEB('/review', { id: carta.id, grade: 3, ms: 9000 });
check('carta de conceito usa a mesma repetição espaçada', x.status === 200 && x.b.reps === 1 && new Date(x.b.due) > new Date(Date.now() + 86400000));

await WEB('/lesson/mat04/generate', { what: 'aula2' });
x = await WEB('/lesson/mat04/complete', { ms: 300000 });
check('concluir aula do ENEM', x.status === 200 && x.b.completed_at, JSON.stringify(x.b.error));
await WEB('/lesson/mat04/complete', { ms: 1000 });
x = await WEB('/state');
const daAula = x.b.cards.conceito.total - 1;
check('a aula do ENEM vira cartas de memória, sem repetir ao concluir de novo', daAula >= 3 && daAula <= 6, String(daAula));
check('as cartas da aula só vencem amanhã', x.b.plan.enem.cardsDue === 0 && x.b.memoria.previsao[1].conceito >= daAula, JSON.stringify(x.b.memoria.previsao.slice(0, 3)));
check('previsão de 14 dias', x.b.memoria.previsao.length === 14);
check('domínio do tema aparece no mapa', x.b.dominio.mat04 >= 1, JSON.stringify(x.b.dominio));

const antes = (await WEB('/errors')).b.length;
await WEB('/attempt', { ref: 'enem:2022:150', discipline: 'matematica', year: 2022, index: 150, chosen: 'A', correct: 'A', ok: true, certeza: 'certeza', ms: 60000 });
await WEB('/attempt', { ref: 'enem:2022:151', discipline: 'matematica', year: 2022, index: 151, chosen: 'A', correct: 'A', ok: true, certeza: 'chute', ms: 60000 });
x = await WEB('/errors');
check('acertar no chute volta para o caderno; com certeza, não', x.b.length === antes + 1 && x.b.some((e) => e.ref === 'enem:2022:151' && e.data.chute), JSON.stringify(x.b.map((e) => e.ref)));
x = await WEB('/errors/reason', { ref: 'enem:2023:140', motivo: 'leitura' });
check('motivo do erro guardado', x.status === 200);
x = await WEB('/errors/reason', { ref: 'enem:2023:140', motivo: 'azar' });
check('motivo inventado é recusado', x.status === 400);
x = await WEB('/errors/reason', { ref: 'enem:1999:1', motivo: 'leitura' });
check('motivo de questão que não está no caderno = 404', x.status === 404);

await WEB('/tones', { total: 4, correct: 3, ms: 30000, tons: { 2: { n: 3, ok: 1 }, 4: { n: 1, ok: 1 }, 9: { n: 5, ok: 5 } } });
x = await WEB('/state');
check('acerto por tom, só dos tons que existem', x.b.memoria.tons[2].n === 3 && x.b.memoria.tons[2].ok === 1 && !x.b.memoria.tons[9], JSON.stringify(x.b.memoria.tons));
check('acerto por grau de certeza e motivos do mês', x.b.memoria.certeza.certeza.ok === 1 && x.b.memoria.motivos.leitura === 1, JSON.stringify([x.b.memoria.certeza, x.b.memoria.motivos]));
check('simulado agrupado', x.b.simulados.length === 1 && x.b.simulados[0].ok === 1);

check('metas padrão', x.b.prefs.metaMin === 60 && x.b.prefs.novasPorDia === 6);
await WEB('/prefs', { metaMin: 40, novasPorDia: 999 });
x = await WEB('/state');
check('metas mudam, com limite', x.b.prefs.metaMin === 40 && x.b.prefs.novasPorDia === 30, JSON.stringify(x.b.prefs));

x = await WEB('/talk', { papel: 'garçom', objetivo: 'pedir chá', historico: [{ quem: 'ele', zh: '你好' }], fala: '我想茶' });
check('conversa volta com fala, correção e só sugestões válidas', x.status === 200 && x.b.zh === '你好！' && x.b.correcao.certo === false && x.b.sugestoes.length === 1, JSON.stringify(x.b));
check('o Hermes recebe a cena e as palavras que o aluno conhece', recebidos.at(-1).includes('garçom') && recebidos.at(-1).includes('水'));
x = await WEB('/activity', { kind: 'historia', ref: 'encontro', ms: 120000 });
check('história lida conta no dia', x.status === 200 && (await WEB('/state')).b.plan.chines.storyToday === true);
x = await WEB('/activity', { kind: 'revisao' });
check('atividade não finge ser revisão', x.status === 400);

// A revisão vence no dia, não na hora: quem estudou ontem à noite já revê hoje de manhã.
const fimDoDia = `${new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })}T23:59:59-03:00`;
const poe = (due, ultima) => mem.public.query(`UPDATE ideal_study_card SET state = 2, reps = 2, due = '${new Date(due).toISOString()}', last_review = '${new Date(ultima).toISOString()}' WHERE ref = 'zh:你好'`);
const venceu = async () => (await WEB('/state')).b.due.some((c) => c.ref === 'zh:你好' && c.vence);
poe(fimDoDia, Date.now() - 86400000);
check('revisão marcada para mais tarde hoje já aparece', await venceu());
poe(fimDoDia, Date.now());
check('o que foi visto hoje espera os minutos', !(await venceu()));
poe(new Date(fimDoDia).getTime() + 60000, Date.now() - 86400000);
check('a de amanhã não aparece hoje', !(await venceu()));

// O iPhone decodifica estes campos com tipo fixo: mudar o tipo de um deles quebra o app.
x = await PHONE('/state');
const tipo = (v) => (v === null ? 'null' : typeof v);
const c0 = x.b.due[0] || (await PHONE('/vocab')).b[0];
check('contrato do iPhone: cartão', ['id', 'state', 'reps', 'lapses'].every((k) => tipo(c0[k]) === 'number') && ['kind', 'ref', 'due'].every((k) => tipo(c0[k]) === 'string') && ['hanzi', 'pinyin', 'pt', 'area', 'fonte'].every((k) => c0.data[k] == null || tipo(c0.data[k]) === 'string'), JSON.stringify(c0));
const pe = x.b.plan.enem;
const pc = x.b.plan.chines;
check('contrato do iPhone: plano e números', [pc.reviewsDue, pc.reviewsDone, pc.tonesDone, pe.errorsDue, pe.errorsDone, pe.questionsGoal, pe.questionsDone, x.b.stats.streak, x.b.stats.todayMinutes, x.b.stats.lessonsDone, x.b.cards.vocab.total, x.b.cards.vocab.due, x.b.cards.erro.total, x.b.cards.erro.due].every((v) => Number.isInteger(v)) && [pc.lessonDoneToday, pe.lessonDoneToday, pe.weekend, pe.essayToday].every((v) => tipo(v) === 'boolean'), JSON.stringify([pc, pe]));

server.close();
hermes.close();

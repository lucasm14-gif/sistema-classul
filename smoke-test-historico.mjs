// Histórico do pedido, "Enquanto você esteve fora", agenda e a regra do Desfazer.
// Banco em memória (pg-mem); não toca em produção nem manda mensagem.
process.env.API_TOKEN = 'teste-token';
for (const k of ['DATABASE_URL', 'EVOLUTION_URL', 'EVOLUTION_APIKEY', 'EVOLUTION_INSTANCE']) process.env[k] = '';

import { readFileSync } from 'node:fs';
import { newDb } from 'pg-mem';

const raiz = new URL('./', import.meta.url);
const { _setPoolForTests, q } = await import(new URL('lib/db.js', raiz));
const { default: app } = await import(new URL('api/index.js', raiz));
const { FILTROS, parado, textoParado, resumoParaCopiar } = await import(new URL('web/src/pedidos.js', raiz));
const { distribuir, fimDeSemana, segundaDe, semanasDe, tituloDoPeriodo } = await import(new URL('web/src/agenda.js', raiz));
const { addDaysISO, todayISO } = await import(new URL('web/src/constants.js', raiz));

const check = (nome, ok, extra = '') => {
  console.log(`${ok ? '✅' : '❌'} ${nome}${extra ? ` — ${extra}` : ''}`);
  if (!ok) process.exitCode = 1;
};
const hoje = todayISO();
const dia = (n) => addDaysISO(hoje, n);
const atras = (dias) => new Date(Date.now() - dias * 864e5).toISOString();
const p = (extra) => ({ id: 1, status: 'novo', payment_status: 'pendente', customer_name: 'Marta', order_number: '#0001', ...extra });

// ---------- Regras puras ----------
check('6 dias sem começar conta como parado', parado(p({ etapa_desde: atras(6) })) && /sem começar/.test(textoParado(p({ etapa_desde: atras(6) }))));
check('2 dias em Novo não', !parado(p({ etapa_desde: atras(2) })));
check('entregue nunca fica parado', !parado(p({ status: 'entregue', etapa_desde: atras(40) })));
check('sem data de entrada não inventa', !parado(p({ status: 'producao', etapa_desde: null })));
check('filtro Parados existe', FILTROS.some((f) => f.id === 'parados'));
const copia = resumoParaCopiar(p({ product: 'Placa de Homenagem', size: '14x20', value: '335,00', due_date: '2026-12-30', phone: '5551999990000' }));
check('resumo para copiar tem o que importa', ['#0001', 'Marta', '14x20', '335,00', '30/12'].every((x) => copia.includes(x)), copia.replace(/\n/g, ' | '));

check('a semana começa na segunda', segundaDe('2026-12-25') === '2026-12-21' && segundaDe('2026-12-27') === '2026-12-21' && segundaDe('2026-12-28') === '2026-12-28');
const sem = semanasDe('2026-12-21', 4);
check('4 semanas de 7 dias, virando o ano', sem.length === 4 && sem.every((s) => s.length === 7) && sem[1][4] === '2027-01-01' && sem[3][6] === '2027-01-17');
check('sábado e domingo', fimDeSemana('2026-12-26') && fimDeSemana('2026-12-27') && !fimDeSemana('2026-12-28'));
check('título do período', tituloDoPeriodo('2026-12-21', '2027-01-17') === 'dezembro de 2026 e janeiro de 2027' && tituloDoPeriodo('2026-03-02', '2026-03-29') === 'março de 2026');
const ag = distribuir([p({ id: 1, due_date: dia(-1) }), p({ id: 2 }), p({ id: 3, due_date: dia(2) }), p({ id: 4, status: 'entregue', due_date: dia(-3) }), p({ id: 5, status: 'entregue' })]);
check(
  'cada pedido em um lugar só da agenda',
  ag.atrasados.map((o) => o.id).join() === '1' && ag.semData.map((o) => o.id).join() === '2' && ag.dias.get(dia(2))[0].id === 3 && ag.dias.get(dia(-3))[0].id === 4 && ag.dias.size === 2
);

// Desfazer: só de etapa que não avisa o cliente, e se nada foi enviado. acoesPedido.js usa
// React, então a regra é lida do arquivo e testada sozinha.
const fonte = readFileSync(new URL('web/src/acoesPedido.js', raiz), 'utf8').match(/export const daParaDesfazer = (.+);/)[1];
const { COLUMNS } = await import(new URL('web/src/constants.js', raiz));
const daParaDesfazer = new Function('etapaDe', `return ${fonte}`)((id) => COLUMNS.find((c) => c.id === id));
check('dá para desfazer Novo → Em produção', daParaDesfazer('novo', 'producao', { sent: false }));
check('não oferece depois de mandar WhatsApp', !daParaDesfazer('producao', 'pronto', { sent: true }));
check('não oferece voltar para etapa que avisa o cliente', !daParaDesfazer('pronto', 'entregue', { sent: false }) && !daParaDesfazer('entregue', 'novo', null));

// ---------- API ----------
_setPoolForTests(new (newDb().adapters.createPg().Pool)());
const server = app.listen(0);
await new Promise((ok) => server.once('listening', ok));
const api = (quem) => async (metodo, caminho, corpo) => {
  const r = await fetch(`http://127.0.0.1:${server.address().port}/api${caminho}`, {
    method: metodo,
    headers: { Authorization: 'Bearer teste-token', 'Content-Type': 'application/json', ...(quem && { 'X-Classul-User': encodeURIComponent(quem) }) },
    body: corpo && JSON.stringify(corpo)
  });
  return { status: r.status, corpo: await r.json().catch(() => null) };
};
const lucas = api('Lucas');
const nando = api('Nando');
const anonimo = api('');

try {
  for (const nome of ['Lucas', 'Nando']) await lucas('POST', '/employees', { name: nome });
  const { rows: gente } = await q('SELECT name FROM employees');
  check('a equipe de teste existe', ['Lucas', 'Nando'].every((n) => gente.some((g) => g.name === n)), gente.map((g) => g.name).join());

  const novo = (await nando('POST', '/orders', { customer_name: 'Marta Adams', phone: '51999990001', product: 'Placa de Homenagem', size: '14x20', value: '335,00', due_date: dia(3) })).corpo;
  const id = (novo.order || novo).id;
  await nando('PATCH', `/orders/${id}/status`, { status: 'producao' });
  await nando('PUT', `/orders/${id}`, { due_date: dia(5), payment_status: 'pago' });
  await nando('PUT', `/orders/${id}`, { due_date: dia(5) }); // igual: não vira evento
  await nando('POST', `/orders/${id}/comments`, { body: 'Conferir o brasão.' });

  const h = (await lucas('GET', `/orders/${id}/historico`)).corpo;
  const tipos = h.itens.map((i) => i.tipo);
  check('criou, moveu, editou e comentou estão no histórico', ['criado', 'etapa', 'editado', 'recado'].every((t) => tipos.includes(t)), tipos.join());
  check('salvar sem mudar nada não suja o histórico', tipos.filter((t) => t === 'editado').length === 1);
  const ed = h.itens.find((i) => i.tipo === 'editado');
  check('a edição guarda o antes e o depois', ed.dados.campos.due_date?.[0] === dia(3) && ed.dados.campos.due_date?.[1] === dia(5) && ed.dados.campos.payment_status?.[1] === 'pago');
  check('com o nome de quem fez', h.itens.filter((i) => i.tipo !== 'aviso').every((i) => i.autor === 'Nando'));
  check('tempo em cada etapa', h.etapas.map((e) => e.etapa).join() === 'novo,producao' && h.etapas[0].ate && !h.etapas[1].ate);
  check('histórico de pedido que não existe dá 404', (await lucas('GET', '/orders/9999/historico')).status === 404);

  const nov = (await lucas('GET', '/novidades')).corpo;
  const ids = nov.linhas.map((l) => l.id.split('-')[0]);
  check('o Lucas vê o que a Nando fez', ['criados', 'etapa', 'pagos', 'remarcados', 'recado'].every((x) => ids.includes(x)), nov.linhas.map((l) => l.titulo).join(' | '));
  const dela = (await nando('GET', '/novidades')).corpo;
  check('a Nando não vê o que fez', !dela.linhas.some((l) => l.pedidos?.some((x) => x.id === id)), dela.linhas.map((l) => l.titulo).join(' | '));

  check('Ok, vi guarda no cadastro', (await lucas('PUT', '/novidades/visto', { ate: nov.ate })).corpo.salvo === true);
  check('depois do Ok, vi a lista zera', (await lucas('GET', '/novidades')).corpo.linhas.length === 0);
  check('quem não escolheu nome usa a marca do aparelho', (await anonimo('GET', `/novidades?visto=${encodeURIComponent(new Date().toISOString())}`)).corpo.linhas.length === 0);
  check('sem marca nenhuma, vale um dia', (await anonimo('GET', '/novidades')).corpo.linhas.length > 0);
  check('marca com data torta não quebra', (await anonimo('GET', '/novidades?visto=ontem')).status === 200);

  // aviso que falhou aparece em primeiro, como erro; o que saiu por ação da própria pessoa, não
  await new Promise((ok) => setTimeout(ok, 20));
  await q("INSERT INTO message_log (order_id, status_trigger, phone, body, success, error) VALUES ($1, 'pronto', '5551999990001', 'oi', 0, 'Número sem WhatsApp')", [id]);
  const falha = (await lucas('GET', '/novidades')).corpo;
  check('aviso que falhou vem em vermelho', falha.erros === 1 && falha.linhas[0].tom === 'erro' && falha.linhas[0].sub.includes('sem WhatsApp'));
  await q("INSERT INTO message_log (order_id, status_trigger, phone, body, success) VALUES ($1, 'pronto', '5551999990001', 'oi', 1)", [id]);
  const certo = (await lucas('GET', '/novidades')).corpo;
  check('reenviado com sucesso, deixa de ser erro', certo.erros === 0 && certo.linhas.some((l) => l.id === 'avisos'));

  // arquivar, trazer de volta e excluir
  await lucas('PATCH', `/orders/${id}/archive`, { archived: true });
  await lucas('PATCH', `/orders/${id}/archive`, { archived: false });
  const h2 = (await lucas('GET', `/orders/${id}/historico`)).corpo.itens.map((i) => i.tipo);
  check('arquivar e trazer de volta ficam registrados', h2.includes('arquivado') && h2.includes('restaurado'));
  await lucas('DELETE', `/orders/${id}`);
  const { rows: sobrou } = await q('SELECT tipo, autor, dados FROM order_events WHERE order_id = $1', [id]);
  check('excluir deixa só o registro de quem excluiu', sobrou.length === 1 && sobrou[0].tipo === 'excluido' && sobrou[0].autor === 'Lucas' && sobrou[0].dados.includes('Marta Adams'));
  check('e a Nando fica sabendo', (await nando('GET', '/novidades')).corpo.linhas.some((l) => l.id.startsWith('excluido')));
} catch (e) {
  check('sem erro inesperado', false, e.stack);
} finally {
  server.close();
}

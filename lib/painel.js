// Painel: o que está esperando uma pessoa, numa leitura só. Alimenta a tela Hoje, a fila
// do Atendimento e os avisos do menu. Só LÊ: não marca mensagem como vista nem muda pedido.
import { q } from './db.js';
import { dayKeySP, serializeOrder } from './orders.js';
import { phoneKey } from './whatsapp.js';
import { STAGES } from './analyst.js';
import { ensureAgentesSchema, formatarMensagem } from './agentes.js';
import { ehTelefoneDeTeste, listarConversas } from './testes.js';

// Ordem da fila: primeiro quem trava alguém. Uma dúvida é um cliente parado no WhatsApp;
// arquivo solto pode esperar.
const PESO = { pergunta: 1, arte_aprovada: 2, aprovacao: 3, nf: 4, novo_pedido: 5, ficha: 6, arquivo: 7 };

export function serializeSuggestion(row) {
  let data = {};
  try {
    data = JSON.parse(row.data || '{}');
  } catch {
    data = {};
  }
  return { ...row, data, stage_label: STAGES[row.stage] || row.stage || null };
}

const resumoPedido = (o) => {
  const { id, order_number, customer_name, status, due_date, product, size } = serializeOrder(o);
  return { id, order_number, customer_name, status, due_date, product, size };
};

export async function painel() {
  await ensureAgentesSchema();
  const [mensagens, sugestoes, arquivos, abertos, clientes, conversas] = await Promise.all([
    q(`SELECT m.*, a.slug AS agente_slug, a.nome AS agente_nome FROM agente_mensagens m JOIN agentes a ON a.id = m.agente_id
        WHERE m.estado = 'pendente' AND a.ativo = 1 ORDER BY m.id ASC LIMIT 200`),
    q("SELECT * FROM order_suggestions WHERE status = 'pendente' ORDER BY id ASC LIMIT 200"),
    q('SELECT * FROM chat_files WHERE attached_order_id IS NULL ORDER BY id ASC LIMIT 200'),
    q('SELECT id, customer_name, phone, status, due_date, product, size FROM orders WHERE archived = 0 ORDER BY id DESC'),
    q('SELECT name, phone FROM clients WHERE phone IS NOT NULL'),
    q('SELECT chat_name AS name, phone FROM watched_chats WHERE chat_name IS NOT NULL')
  ]).then((rs) => rs.map((r) => r.rows));

  // De quem é: pelo telefone (sem o 55 e o nono dígito) ou pelo número do pedido.
  // O nome do cadastro vale mais que o do WhatsApp.
  const testes = mensagens.some((m) => ehTelefoneDeTeste(m.referencia)) ? await listarConversas() : [];
  const nomes = new Map([...testes.map((t) => ({ phone: t.telefone, name: t.nome })), ...conversas, ...clientes].map((c) => [phoneKey(c.phone), c.name]));
  const pessoa = ({ telefone, nome = null, pedidoId = null }) => {
    const chave = phoneKey(telefone);
    const pedido =
      abertos.find((o) => o.id === pedidoId) ||
      (chave && (abertos.find((o) => phoneKey(o.phone) === chave && o.status !== 'entregue') || abertos.find((o) => phoneKey(o.phone) === chave))) ||
      null;
    return {
      nome: nome || (chave && nomes.get(chave)) || pedido?.customer_name || null,
      telefone: chave ? telefone : pedido?.phone || null,
      teste: ehTelefoneDeTeste(telefone), // conversa do Simulador
      pedido: pedido && resumoPedido(pedido)
    };
  };

  const fila = [];
  for (const m of mensagens) {
    const ref = String(m.referencia || '').trim();
    const numero = ref.match(/^#?0*(\d{1,6})$/);
    const mensagem = formatarMensagem(m);
    fila.push({
      id: `agente-${m.id}`,
      tipo: m.tipo,
      desde: m.created_at,
      agente: { slug: m.agente_slug, nome: m.agente_nome },
      pessoa: pessoa({ telefone: ref, nome: mensagem.dados?.cliente, pedidoId: numero ? Number(numero[1]) : null }),
      mensagem
    });
  }
  for (const s of sugestoes) {
    fila.push({
      id: `sugestao-${s.id}`,
      tipo: s.kind === 'arte_aprovada' ? 'arte_aprovada' : 'novo_pedido',
      desde: s.created_at,
      pessoa: pessoa({ telefone: s.phone, nome: s.chat_name, pedidoId: s.order_id }),
      sugestao: serializeSuggestion(s)
    });
  }
  // Vários arquivos do mesmo contato são um assunto só.
  const porContato = new Map();
  for (const a of arquivos) porContato.set(a.phone, [...(porContato.get(a.phone) || []), a]);
  for (const [phone, lista] of porContato) {
    fila.push({
      id: `arquivo-${phone}`,
      tipo: 'arquivo',
      desde: lista[0].created_at,
      pessoa: pessoa({ telefone: phone, nome: lista[0].chat_name }),
      arquivos: lista
    });
  }
  fila.sort((a, b) => (PESO[a.tipo] || 9) - (PESO[b.tipo] || 9) || new Date(a.desde) - new Date(b.desde));

  const hoje = dayKeySP(new Date());
  const emAberto = abertos.filter((o) => o.status !== 'entregue');
  return {
    fila,
    pedidos: {
      abertos: emAberto.length,
      atrasados: emAberto.filter((o) => o.due_date && o.due_date < hoje).length,
      hoje: emAberto.filter((o) => o.due_date === hoje).length
    }
  };
}

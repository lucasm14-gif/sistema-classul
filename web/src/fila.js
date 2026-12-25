// Como cada item da fila (lib/painel.js) é lido na tela: nome do assunto, resumo e quem é.
import { formatPhoneBR } from './ui.jsx';

export const GRUPOS_FILA = [
  { id: 'tudo', label: 'Tudo', tipos: null },
  { id: 'duvidas', label: 'Dúvidas', tipos: ['pergunta'] },
  { id: 'artes', label: 'Artes', tipos: ['aprovacao', 'ficha', 'arte_aprovada'] },
  { id: 'notas', label: 'Notas', tipos: ['nf'] },
  { id: 'pedidos', label: 'Pedidos', tipos: ['novo_pedido'] },
  { id: 'arquivos', label: 'Arquivos', tipos: ['arquivo'] }
];

const ASSUNTO = {
  aprovacao: 'Arte para aprovar',
  nf: 'Nota para emitir',
  ficha: 'Arte para fazer no Mac',
  arte_aprovada: 'Cliente aprovou a arte',
  novo_pedido: 'Pedido novo na conversa',
  arquivo: 'Arquivo sem pedido'
};

export function assunto(item) {
  if (item.tipo === 'pergunta') {
    if (item.agente?.slug === 'duvidas') return 'Dúvida de cliente';
    if (item.agente?.slug === 'descontos') return 'Pedido de desconto';
    return item.pessoa?.telefone ? item.agente?.nome || 'Pergunta' : 'Pergunta do Hermes';
  }
  if (item.tipo === 'aprovacao' && item.agente?.slug !== 'artes') return `${item.agente?.nome || 'Item'} para aprovar`;
  return ASSUNTO[item.tipo] || 'Pendência';
}

export const quem = (item) => item.pessoa?.nome || formatPhoneBR(item.pessoa?.telefone) || item.agente?.nome || 'Sem nome';

export function resumo(item) {
  if (item.mensagem) return item.mensagem.texto || 'Arquivo para conferir';
  if (item.sugestao) return item.tipo === 'arte_aprovada' && item.sugestao.data?.evidencia ? `"${item.sugestao.data.evidencia}"` : item.sugestao.summary || '';
  const [a, ...mais] = item.arquivos || [];
  return a ? `${a.name}${mais.length ? ` e mais ${mais.length}` : ''}` : '';
}

export const ACAO = {
  pergunta: 'Responder',
  aprovacao: 'Conferir',
  nf: 'Conferir',
  ficha: 'Ver ficha',
  arte_aprovada: 'Produzir',
  novo_pedido: 'Criar pedido',
  arquivo: 'Anexar'
};

// Um cliente esperando resposta há mais de duas horas.
export const demorando = (item) => item.tipo === 'pergunta' && Date.now() - new Date(item.desde) > 2 * 36e5;

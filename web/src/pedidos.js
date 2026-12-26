// Regras de leitura dos pedidos usadas em mais de uma tela: prazo, filtros, busca,
// ordem dos cards e a ficha de produção impressa.
import { PAYMENT_STATUSES, PRODUCT_SHORT, addDaysISO, describeDay, formatBRL, formatDateBR, formatPickupTime, todayISO } from './constants.js';

// "José  Ávila" e "jose avila" têm que se encontrar.
export const normalizar = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const aberto = (o) => o.status !== 'entregue';
export const quitado = (o) => o.payment_status === 'pago';
export const atrasado = (o) => Boolean(o.due_date) && aberto(o) && o.due_date < todayISO();
// Entregue, pago e com nota: não falta mais nada, pode sair do quadro.
export const resolvido = (o) => !aberto(o) && quitado(o) && Boolean(o.has_invoice);

// Dias na mesma etapa quando já passou do normal; 0 quando está andando. Sem `etapa_desde`
// (pedido antigo que ainda não mudou de etapa) só dá para saber de quem nunca saiu de Novo.
const NORMAL = { novo: 5, producao: 6, pronto: 7 };
export function parado(o) {
  const desde = o.etapa_desde || (o.status === 'novo' ? o.created_at : null);
  if (!desde || !NORMAL[o.status]) return 0;
  const dias = Math.floor((Date.now() - new Date(desde)) / 864e5);
  return dias >= NORMAL[o.status] ? dias : 0;
}
export function textoParado(o) {
  const dias = parado(o);
  if (!dias) return '';
  if (o.status === 'pronto') return `Pronto há ${dias} dias, sem retirada`;
  return o.status === 'novo' ? `Há ${dias} dias sem começar` : `Há ${dias} dias em produção`;
}

export const FILTROS = [
  { id: 'atrasados', label: 'Atrasados', teste: atrasado, alerta: true },
  { id: 'hoje', label: 'Para hoje', teste: (o) => aberto(o) && o.due_date === todayISO() },
  {
    id: 'semana',
    label: 'Próximos 7 dias',
    teste: (o) => aberto(o) && Boolean(o.due_date) && o.due_date >= todayISO() && o.due_date <= addDaysISO(todayISO(), 7)
  },
  { id: 'parados', label: 'Parados', teste: (o) => parado(o) > 0 },
  { id: 'sem-data', label: 'Sem data', teste: (o) => aberto(o) && !o.due_date },
  { id: 'receber', label: 'Não quitados', teste: (o) => !quitado(o) },
  { id: 'sem-nf', label: 'Entregues sem NF', teste: (o) => !aberto(o) && !o.has_invoice }
];

// Texto curto do prazo no card: "Hoje, 14h", "Atrasado 2 dias", "Qui 24/12".
export function prazo(o) {
  if (!o.due_date) return null;
  if (!aberto(o)) return { texto: formatDateBR(o.due_date).slice(0, 5), tom: 'neutro' };
  const { rel, weekday, dayMonth } = describeDay(o.due_date);
  if (atrasado(o)) {
    const dias = Math.round((new Date(`${todayISO()}T12:00`) - new Date(`${o.due_date}T12:00`)) / 864e5);
    return { texto: `Atrasado ${dias} dia${dias > 1 ? 's' : ''}`, tom: 'atrasado' };
  }
  const hora = o.pickup_time ? `, ${formatPickupTime(o.pickup_time)}` : '';
  if (rel) return { texto: rel + hora, tom: rel === 'Hoje' ? 'hoje' : 'neutro' };
  return { texto: `${weekday.slice(0, 3)} ${dayMonth}${hora}`, tom: 'neutro' };
}

// "Homenagem · 14x20 · Jota"
export function resumoProduto(o) {
  const produto = PRODUCT_SHORT[o.product] || o.product || (o.case_only ? 'Estojo' : '');
  return [produto, o.size, o.product_type !== 'Maquina' && o.product_type].filter(Boolean).join(' · ');
}

// Para colar numa conversa da equipe.
export function resumoParaCopiar(o) {
  const { rel, weekday, dayMonth } = describeDay(o.due_date);
  return [
    `${o.customer_name} (${o.order_number})`,
    [o.product || (o.case_only ? 'Estojo avulso' : ''), o.size && `${o.size} cm`, o.case_color && `estojo ${o.case_color.toLowerCase()}`].filter(Boolean).join(', '),
    o.due_date && `Entrega: ${rel ? `${rel.toLowerCase()}, ` : `${weekday.toLowerCase()}, `}${dayMonth}${o.pickup_time ? `, a partir das ${formatPickupTime(o.pickup_time)}` : ''}`,
    o.value && `${formatBRL(o.value)}, pagamento ${(PAYMENT_STATUSES.find((p) => p.id === o.payment_status)?.label || 'Pendente').toLowerCase()}`,
    o.description
  ]
    .filter(Boolean)
    .join('\n');
}

export function combina(o, termo) {
  const t = normalizar(termo).replace(/^#/, '');
  if (!t) return true;
  const digitos = t.replace(/\D/g, '');
  return (
    [o.customer_name, o.order_number, o.pickup_code, o.description, o.product, o.size].some((v) => normalizar(v).includes(t)) ||
    // telefone digitado com espaços, parênteses e traço
    (digitos.length >= 4 && !/[a-z]/.test(t) && String(o.phone || '').includes(digitos))
  );
}

// Em aberto: a entrega mais próxima em cima (sem data, no fim). Entregues: os últimos em cima.
export function porEntrega(a, b) {
  if (!aberto(a) && !aberto(b)) return String(b.delivered_at || b.due_date || '').localeCompare(String(a.delivered_at || a.due_date || '')) || b.id - a.id;
  return (
    (a.due_date || '9999').localeCompare(b.due_date || '9999') ||
    (a.pickup_time || '99').localeCompare(b.pickup_time || '99') ||
    a.id - b.id
  );
}

// Soma dias úteis (segunda a sexta; não conhece feriados).
export function somaDiasUteis(iso, dias) {
  let dia = iso;
  for (let faltam = dias; faltam > 0; ) {
    dia = addDaysISO(dia, 1);
    const [y, m, d] = dia.split('-').map(Number);
    if (![0, 6].includes(new Date(y, m - 1, d).getDay())) faltam -= 1;
  }
  return dia;
}

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Ficha para acompanhar a peça na produção. Sem valor nem telefone: circula pela fábrica.
export function imprimirFicha(o) {
  const { weekday } = describeDay(o.due_date);
  const linhas = [
    ['Produto', o.product || (o.case_only ? 'Estojo avulso' : '')],
    ['Tamanho', o.size && `${o.size} cm`],
    ['Produção', o.product_type],
    ['Estojo', o.case_color],
    ['Código de retirada', o.pickup_code]
  ].filter(([, v]) => v);
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Pedido ${esc(o.order_number)}</title><style>
    @page { size: A4; margin: 16mm }
    * { box-sizing: border-box } body { font: 14px/1.45 "Helvetica Neue", Arial, sans-serif; color: #000; margin: 0 }
    header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #000; padding-bottom: 12px }
    .num { font-size: 46px; font-weight: 700; line-height: 1 } .dir { text-align: right }
    .data { font-size: 26px; font-weight: 700; line-height: 1.1 } small { color: #444; font-size: 12px }
    h1 { font-size: 26px; margin: 18px 0 12px; overflow-wrap: anywhere }
    dl { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px 20px; margin: 0 0 18px }
    dt { font-size: 11px; color: #444 } dd { margin: 0; font-size: 18px; font-weight: 700 }
    .texto { border: 1.5px solid #000; border-radius: 8px; padding: 14px; min-height: 170px; font-size: 16px; white-space: pre-wrap; overflow-wrap: anywhere }
    .etapas { display: flex; gap: 28px; margin-top: 20px; font-size: 15px } .etapas i { display: inline-block; width: 16px; height: 16px; border: 1.5px solid #000; margin-right: 7px; vertical-align: -3px }
    </style></head><body>
    <header><div><small>Pedido</small><div class="num">${esc(o.order_number)}</div></div>
    <div class="dir"><small>Entrega</small><div class="data">${o.due_date ? `${esc(weekday)}, ${esc(formatDateBR(o.due_date))}` : 'Sem data'}</div>${o.pickup_time ? `<small>a partir das ${esc(formatPickupTime(o.pickup_time))}</small>` : ''}</div></header>
    <h1>${esc(o.customer_name)}</h1>
    <dl>${linhas.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    <small>Detalhes</small><div class="texto">${esc(o.description || '')}</div>
    <div class="etapas">${['Arte aprovada', 'Gravação', 'Conferência', 'Embalagem'].map((e) => `<span><i></i>${e}</span>`).join('')}</div>
    </body></html>`;
  const quadro = document.createElement('iframe');
  quadro.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
  quadro.srcdoc = html;
  quadro.onload = () => {
    const janela = quadro.contentWindow;
    janela.onafterprint = () => setTimeout(() => quadro.remove(), 0);
    janela.focus();
    janela.print();
  };
  document.body.appendChild(quadro);
}

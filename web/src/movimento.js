// Movimento do quadro de pedidos. Tudo nativo do navegador (sem biblioteca) e só com
// transform e opacity, que não obrigam a recalcular a página. Onde o recurso não existe,
// ou quando o aparelho pede menos movimento, a tela simplesmente troca sem animar.
import { flushSync } from 'react-dom';

const CURVA = 'cubic-bezier(0.16, 1, 0.3, 1)';
const parado = () => document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const cartoes = () => document.querySelectorAll('[data-pedido]');
export const cartaoDo = (id) => document.querySelector(`[data-pedido="${id}"]`);

// Área em que o cartão aparece: a coluna que rola, ou a janela (celular).
const areaDe = (el) => el.closest('[data-coluna]')?.getBoundingClientRect() || { top: 0, bottom: window.innerHeight };
const visivel = (r, area) => r.width > 0 && r.bottom > area.top + 8 && r.top < area.bottom - 8;

/* ------------------------- Cartões que trocam de lugar ------------------------- */

// Onde cada cartão está agora. Tirar ANTES de mudar a lista.
export function fotografar() {
  const foto = new Map();
  if (parado()) return foto;
  cartoes().forEach((el) => {
    const rect = el.getBoundingClientRect();
    foto.set(el.dataset.pedido, { rect, etapa: el.dataset.etapa, visivel: visivel(rect, areaDe(el)) });
  });
  return foto;
}

function brilhar(el) {
  el.dataset.chegou = '';
  el.addEventListener('animationend', () => delete el.dataset.chegou, { once: true });
}

// A coluna corta o que sai dela, então quem viaja entre colunas é uma cópia por cima de tudo.
function voar(el, de, para) {
  const copia = el.cloneNode(true);
  copia.removeAttribute('data-pedido');
  copia.setAttribute('aria-hidden', 'true');
  copia.inert = true;
  Object.assign(copia.style, {
    position: 'fixed',
    left: `${para.left}px`,
    top: `${para.top}px`,
    width: `${para.width}px`,
    height: `${para.height}px`,
    margin: 0,
    zIndex: 35, // abaixo da janela do pedido (40)
    pointerEvents: 'none'
  });
  document.body.appendChild(copia);
  const opcoes = { duration: 420, easing: CURVA };
  const some = el.animate([{ opacity: 0 }, { opacity: 0 }], opcoes);
  const voo = copia.animate([{ transform: `translate(${de.left - para.left}px, ${de.top - para.top}px)` }, { transform: 'none' }], opcoes);
  const fim = () => {
    copia.remove();
    some.cancel();
    if (el.isConnected) brilhar(el);
  };
  voo.finished.then(fim, fim);
}

// Chamar DEPOIS de a lista nova estar na tela, com a foto de antes.
export function animarMudancas(antes) {
  if (!antes || parado()) return;
  // Mede tudo primeiro e só então anima: intercalar forçaria um cálculo por cartão.
  const agora = [...cartoes()].map((el) => {
    const rect = el.getBoundingClientRect();
    return { el, rect, visivel: visivel(rect, areaDe(el)), era: antes.get(el.dataset.pedido) };
  });
  const chegaram = agora.filter((c) => c.visivel && (!c.era || c.era.etapa !== c.el.dataset.etapa));
  // Mudança grande (voltou depois de horas): animar tudo seria só confusão.
  if (chegaram.length <= 6) {
    chegaram.forEach(({ el, rect, era }) => (era?.visivel ? voar(el, era.rect, rect) : brilhar(el)));
  }
  agora.forEach(({ el, rect, era, visivel: v }) => {
    if (!era || era.etapa !== el.dataset.etapa || !(v || era.visivel)) return;
    const dy = era.rect.top - rect.top;
    if (Math.abs(dy) < 2 || Math.abs(dy) > 900) return;
    el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 320, easing: CURVA });
  });
}

/* --------------------------- Cartão que vira janela ---------------------------- */

const NOME = 'pedido';
let marcados = [];
const marcar = (el) => {
  marcados.forEach((m) => (m.style.viewTransitionName = ''));
  marcados = el ? [el] : [];
  if (el) el.style.viewTransitionName = NOME;
};

const janela = () => document.querySelector('[data-janela-pedido]');
const cartaoVisivel = (id) => {
  const el = id && cartaoDo(id);
  return el && visivel(el.getBoundingClientRect(), areaDe(el)) ? el : null;
};

function transicao(origem, mudar, destino) {
  if (!document.startViewTransition || parado()) return mudar();
  marcar(origem);
  const t = document.startViewTransition(() => {
    marcar(null);
    flushSync(mudar);
    marcar(destino());
  });
  const limpar = () => marcados.length && marcar(null);
  t.ready.catch(() => {}); // interrompida por outra: a tela já mudou do mesmo jeito
  t.finished.then(limpar, limpar);
  return undefined;
}

export function abrirPedido(id, mudar) {
  const origem = cartaoVisivel(id);
  if (!origem) return mudar(); // sem cartão à vista, a janela entra com a animação normal
  return transicao(origem, mudar, () => {
    const el = janela();
    if (el) el.style.animation = 'none'; // o crescimento já é a entrada
    return el;
  });
}

// `mostrar`: rola a coluna até o cartão (pedido recém-criado).
export function fecharPedido(id, mudar, { mostrar = false } = {}) {
  return transicao(janela(), mudar, () => {
    if (mostrar && !cartaoVisivel(id)) cartaoDo(id)?.scrollIntoView({ block: 'nearest' });
    return cartaoVisivel(id);
  });
}

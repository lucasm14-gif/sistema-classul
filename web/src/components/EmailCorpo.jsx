import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';

// E-mail é conteúdo de estranhos: abre num quadro isolado, sem scripts e sem formulários.
// No Spam, as imagens da internet só abrem com um clique: elas avisam ao remetente que o
// endereço existe. Fora dele abrem sozinhas, menos os pontinhos de 1 pixel de rastreio.
const PROIBIDAS = 'script, base, link, meta, iframe, frame, object, embed, applet, dialog, audio, video';
const CITACOES = '.gmail_quote, .gmail_quote_container, blockquote[type="cite"], #appendonsend ~ *, .protonmail_quote, .yahoo_quoted, blockquote';
const um = (v) => /^[01](px)?$/i.test(String(v || '').trim());

export function montar(html, { imagens, dobrar = true, escuro = false, papel = false }) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll(PROIBIDAS).forEach((e) => e.remove());
  doc.querySelectorAll('img').forEach((i) => um(i.getAttribute('width')) && um(i.getAttribute('height')) && i.remove());
  if (dobrar) {
    const cit = doc.querySelector(CITACOES);
    if (cit) {
      // só dobra se houver algo escrito antes: um encaminhamento inteiro fica aberto
      const antes = doc.createRange();
      antes.setStart(doc.body, 0);
      antes.setEndBefore(cit);
      const texto = antes.toString().trim();
      // <blockquote> solto pode ser só um destaque do texto: precisa do "Fulano escreveu:"
      if (texto.length > 1 && (!cit.matches('blockquote:not([type])') || /(escreveu|wrote):$/i.test(texto))) {
        const d = doc.createElement('details');
        const s = doc.createElement('summary');
        s.textContent = 'Mensagem anterior';
        cit.before(d);
        d.append(s, cit);
      }
    }
  }
  const csp = `default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:${imagens ? ' https: http:' : ''}`;
  const estilo = `html{overflow-x:auto;overflow-y:${papel ? 'visible' : 'hidden'};background:#fff}body{margin:0;padding:4px 2px 12px;font:14px/1.6 system-ui,-apple-system,'Segoe UI',Arial,sans-serif;color:#1b1b1b;overflow-wrap:anywhere}img{max-width:100%;height:auto}blockquote{margin:0 0 0 8px;padding-left:12px;border-left:2px solid #ddd}details>summary{cursor:pointer;width:max-content;margin:14px 0 10px;padding:4px 12px;border-radius:99px;background:#eee;color:#555;font:500 12px/1.6 system-ui,-apple-system,'Segoe UI',Arial,sans-serif;list-style:none}details>summary::-webkit-details-marker{display:none}${escuro ? 'img,[style*="background-image"]{filter:invert(1) hue-rotate(180deg)}' : ''}`;
  doc.head.insertAdjacentHTML('afterbegin', `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="referrer" content="no-referrer"><base target="_blank"><style>${estilo}</style>`);
  return `<!doctype html>${doc.documentElement.outerHTML}`;
}

const INICIO_CITACAO = /^(>|Em .{8,160} escreveu:|On .{8,160} wrote:|-{4,}\s*(Mensagem|Original))/m;

function Texto({ texto, dobrar }) {
  const i = dobrar ? texto.search(INICIO_CITACAO) : -1;
  const p = 'whitespace-pre-wrap text-sm leading-relaxed text-brand-950 [overflow-wrap:anywhere]';
  if (i < 2 || !texto.slice(0, i).trim()) return <p className={p}>{texto || 'Mensagem sem texto.'}</p>;
  return (
    <>
      <p className={p}>{texto.slice(0, i).trimEnd()}</p>
      <details className="mt-4">
        <summary className="btn btn-claro btn-p cursor-pointer list-none">Mensagem anterior</summary>
        <p className={`${p} mt-3 !text-slate-500`}>{texto.slice(i)}</p>
      </details>
    </>
  );
}

const estaEscuro = () => document.documentElement.classList.contains('dark');

export default function EmailCorpo({ msg, spam }) {
  const [imagens, setImagens] = useState(!spam);
  const [altura, setAltura] = useState(120);
  const [escuro, setEscuro] = useState(estaEscuro);
  const ref = useRef(null);
  const encaminhada = /^\s*(enc|fwd?|fw):/i.test(msg.assunto);
  const temExternas = useMemo(() => /(?:src|background)\s*=\s*["']?\s*(?:https?:)?\/\/|url\(\s*["']?(?:https?:)?\/\//i.test(msg.html), [msg.html]);
  const doc = useMemo(() => msg.html && montar(msg.html, { imagens, escuro, dobrar: !encaminhada }), [msg.html, imagens, escuro, encaminhada]);

  // acompanha a troca de tema com a mensagem aberta
  useEffect(() => {
    const o = new MutationObserver(() => setEscuro(estaEscuro()));
    o.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => o.disconnect();
  }, []);

  useEffect(() => {
    if (!doc) return undefined;
    let obs;
    const quadro = ref.current;
    const medir = () => {
      const corpo = quadro?.contentDocument?.body;
      if (corpo) setAltura(Math.min(20000, Math.max(40, corpo.scrollHeight + 16)));
    };
    const carregou = () => {
      medir();
      obs?.disconnect();
      obs = new ResizeObserver(medir);
      if (quadro.contentDocument?.body) obs.observe(quadro.contentDocument.body);
    };
    quadro.addEventListener('load', carregou);
    carregou();
    return () => {
      quadro.removeEventListener('load', carregou);
      obs?.disconnect();
    };
  }, [doc]);

  if (!msg.html) return <Texto texto={msg.texto} dobrar={!encaminhada} />;
  return (
    <>
      {temExternas && !imagens && (
        <button onClick={() => setImagens(true)} className="btn btn-claro btn-p mb-3">
          <ImageIcon size={14} /> Mostrar imagens da internet
        </button>
      )}
      <iframe
        ref={ref}
        title="Conteúdo do e-mail"
        srcDoc={doc}
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        className="correio-quadro"
        style={{ height: altura }}
      />
    </>
  );
}

// Imprime num quadro à parte, também sem scripts.
export function imprimirEmail(msg) {
  const esc = (s) => String(s || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const gente = (l) => l.map((p) => esc(p.nome ? `${p.nome} <${p.email}>` : p.email)).join(', ');
  const cabeca = `<div style="font:13px/1.6 Arial,sans-serif;border-bottom:1px solid #ccc;padding-bottom:12px;margin-bottom:16px"><b style="font-size:17px">${esc(msg.assunto || '(sem assunto)')}</b><br>De: ${gente([msg.de])}<br>Para: ${gente(msg.para)}${msg.cc.length ? `<br>Cc: ${gente(msg.cc)}` : ''}<br>${msg.data ? new Date(msg.data).toLocaleString('pt-BR', { dateStyle: 'long', timeStyle: 'short' }) : ''}</div>`;
  const corpo = msg.html || `<div style="white-space:pre-wrap">${esc(msg.texto)}</div>`;
  const q = document.createElement('iframe');
  q.setAttribute('sandbox', 'allow-same-origin allow-modals');
  q.style.cssText = 'position:fixed;right:100%;width:800px;height:600px';
  q.srcdoc = montar(corpo, { imagens: true, dobrar: false, papel: true }).replace(/<body([^>]*)>/i, (t) => t + cabeca);
  q.onload = () => {
    q.contentWindow.print();
    setTimeout(() => q.remove(), 60000);
  };
  document.body.append(q);
}

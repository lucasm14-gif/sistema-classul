import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Archive, ArrowLeft, ChevronDown, ChevronUp, ClipboardPlus, Download, Ellipsis, Eye, FileText, Forward, Image as ImageIcon, Inbox,
  LoaderCircle, Mail, MessageCircle, Paperclip, Printer, Reply, ReplyAll, ShieldAlert, Star, Trash2, X
} from 'lucide-react';
import { api, emailsApi } from '../api';
import { formatPhoneBR, haQuanto } from '../ui';
import { openWhatsApp } from '../whatsapp';
import { useCelular } from '../useCelular';
import { COLUMNS } from '../constants';
import { chaveMsg, chegando, completo, enderecoDe, estaSaindo, guardarMensagem, mensagem, mensagemDoDisco, nomeDe, pessoa, rascunho, tamanho, useCorreio } from '../correio';
import { useToast } from './Toast';
import EmailCorpo, { imprimirEmail } from './EmailCorpo';
import EmailEscrever from './EmailEscrever';

// ---------- Menu ----------

// itens: [Ícone, texto, fazer]. No celular sobe de baixo; no computador abre no ponto clicado.
export function MenuEmail({ itens, ponto, titulo, onFechar }) {
  const folha = useCelular();
  const ref = useRef(null);
  const [lugar, setLugar] = useState(null);
  useEffect(() => {
    const antes = document.activeElement;
    const r = ref.current.getBoundingClientRect();
    setLugar({ left: Math.max(10, Math.min(ponto.x, window.innerWidth - r.width - 10)), top: Math.max(10, Math.min(ponto.y, window.innerHeight - r.height - 10)) });
    ref.current.querySelector('[role="menuitem"]')?.focus({ preventScroll: true });
    return () => antes?.focus?.({ preventScroll: true });
  }, []);
  const tecla = (e) => {
    const botoes = [...ref.current.querySelectorAll('[role="menuitem"]')];
    const i = botoes.indexOf(document.activeElement);
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      onFechar();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      botoes[(i + (e.key === 'ArrowDown' ? 1 : botoes.length - 1)) % botoes.length].focus();
    }
  };
  const fora = (e) => {
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    onFechar();
  };
  return createPortal(
    <div onClick={fora} onContextMenu={fora} className={`fixed inset-0 z-[45] ${folha ? 'flex items-end bg-brand-950/60' : ''}`}>
      <div ref={ref} role="menu" aria-label={titulo} onKeyDown={tecla} className={`menu !w-60 ${folha ? 'folha !w-full' : ''}`} style={folha ? undefined : lugar || { visibility: 'hidden', left: 0, top: 0 }}>
        {itens.map(([Icone, texto, fazer]) => (
          <button key={texto} type="button" role="menuitem" onClick={() => { onFechar(); fazer(); }} className="menu-item">
            <Icone size={16} strokeWidth={1.7} /> {texto}
          </button>
        ))}
      </div>
    </div>,
    document.body
  );
}

// ---------- Anexos ----------

// Só o que o navegador abre sem risco. Página e SVG podem trazer código: só baixam.
const ABRE = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', pdf: 'application/pdf' };
const tipoDe = (a) => ABRE[(a.nome.split('.').pop() || '').toLowerCase()] || (Object.values(ABRE).includes(a.tipo) ? a.tipo : '');

const baixarBlob = (blob, nome) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
};

function Previa({ aberta, onFechar }) {
  const { nome, tipo, blob } = aberta;
  const url = useMemo(() => URL.createObjectURL(new Blob([blob], { type: tipo })), [blob, tipo]);
  const ref = useRef(null);
  useEffect(() => {
    ref.current.focus();
    return () => URL.revokeObjectURL(url);
  }, [url]);
  return createPortal(
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={nome} onKeyDown={(e) => e.key === 'Escape' && onFechar()} className="fixed inset-0 z-50 flex flex-col bg-black/85 !outline-none">
      <div className="flex items-center gap-1 px-3 py-2" style={{ color: '#fff' }}>
        <p className="mr-auto pl-2 truncate text-sm">{nome}</p>
        <button onClick={() => baixarBlob(blob, nome)} aria-label="Baixar" title="Baixar" className="btn-icone !text-inherit"><Download size={18} /></button>
        <button onClick={onFechar} aria-label="Fechar" title="Fechar" className="btn-icone !text-inherit"><X size={20} /></button>
      </div>
      <div className="flex-1 min-h-0 flex items-center justify-center p-3 pt-0 sm:p-6 sm:pt-0" onClick={(e) => e.target === e.currentTarget && onFechar()}>
        {tipo === 'application/pdf'
          ? <iframe title={nome} src={url} className="w-full h-full max-w-5xl rounded-xl border-0" style={{ background: '#fff' }} />
          : <img src={url} alt={nome} className="max-w-full max-h-full object-contain rounded-lg" />}
      </div>
    </div>,
    document.body
  );
}

function Anexos({ msg, falhou }) {
  const [ocupado, setOcupado] = useState('');
  const [aberta, setAberta] = useState(null);
  const celular = useCelular();
  const pegar = async (a, ver) => {
    setOcupado(a.parte);
    try {
      const blob = await emailsApi.anexo(msg.caixa, msg.pasta, msg.uid, a.parte);
      const tipo = tipoDe(a);
      // no celular o PDF abre melhor no leitor do próprio aparelho
      if (ver && tipo && !(celular && tipo === 'application/pdf')) setAberta({ nome: a.nome, tipo, blob });
      else baixarBlob(blob, a.nome);
    } catch (err) {
      falhou(err);
    } finally {
      setOcupado('');
    }
  };
  if (!msg.anexos.length) return null;
  return (
    <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Anexos">
      {msg.anexos.map((a) => {
        const tipo = tipoDe(a);
        const Icone = ocupado === a.parte ? LoaderCircle : tipo.startsWith('image/') ? ImageIcon : tipo ? FileText : Paperclip;
        return (
          <div key={a.parte} className="max-w-full flex items-center rounded-2xl border border-black/10 overflow-hidden">
            <button onClick={() => pegar(a, true)} disabled={Boolean(ocupado)} title={tipo ? `Ver ${a.nome}` : `Baixar ${a.nome}`} className="min-w-0 min-h-11 flex items-center gap-2.5 pl-3.5 pr-3 text-left hover:bg-black/[0.03] transition-colors">
              <Icone size={16} strokeWidth={1.7} className={`shrink-0 text-slate-500 ${ocupado === a.parte ? 'animate-spin' : ''}`} />
              <span className="min-w-0">
                <span className="block truncate max-w-56 text-[13px] text-brand-950">{a.nome}</span>
                <span className="block text-[11px] text-slate-500">{tamanho(a.tamanho)}{tipo ? ' · ver' : ''}</span>
              </span>
            </button>
            {tipo && <button onClick={() => pegar(a, false)} disabled={Boolean(ocupado)} aria-label={`Baixar ${a.nome}`} title="Baixar" className="self-stretch w-11 flex items-center justify-center border-l border-black/5 text-slate-500 hover:text-brand-950 hover:bg-black/[0.03] transition-colors"><Download size={15} /></button>}
          </div>
        );
      })}
      {aberta && <Previa aberta={aberta} onFechar={() => setAberta(null)} />}
    </div>
  );
}

// Leva os anexos do e-mail para a pasta do pedido no Drive.
export async function guardarNoPedido(msg, pedido) {
  for (const a of msg.anexos) {
    const blob = await emailsApi.anexo(msg.caixa, msg.pasta, msg.uid, a.parte);
    const tipo = a.tipo || 'application/octet-stream';
    const { uploadUrl } = await api.createUploadSession(pedido.id, { name: a.nome, mimeType: tipo, size: blob.size, category: 'arquivo' });
    const up = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': tipo }, body: blob });
    if (!up.ok) throw new Error(`O Google Drive não aceitou ${a.nome} (${up.status}).`);
    await api.registerAttachment(pedido.id, (await up.json()).id, 'arquivo');
  }
}

// ---------- Quem escreveu ----------

const textoDe = (msg) => (msg.texto || new DOMParser().parseFromString(msg.html.replace(/<(style|script)[\s\S]*?<\/\1>/gi, '').replace(/<(br|\/p|\/div|\/tr)[^>]*>/gi, '$&\n'), 'text/html').body.textContent || '').split(/\n\s*(?:>|Em .{8,160} escreveu:|On .{8,160} wrote:|-{4,})/)[0].replace(/[ \t\u00a0]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
const TELEFONE = /(?:\+?55[\s.-]*)?\(?\b([1-9]{2})\)?[\s.-]*(9\d{4}|[2-5]\d{3})[\s.-]?(\d{4})\b/;

export function modeloDoPedido(msg, quem) {
  const texto = textoDe(msg);
  const tel = texto.match(TELEFONE);
  return {
    customer_name: quem?.nome || msg.de.nome || '',
    phone: quem?.telefone || (tel ? `55${tel[1]}${tel[2]}${tel[3]}` : ''),
    description: `${msg.assunto || 'E-mail'}\n${texto.slice(0, 900)}`.trim()
  };
}

function Quem({ quem, msg, onPedido, onAbrirPedido, falhou }) {
  const toast = useToast();
  const [levando, setLevando] = useState(0);
  const levar = async (p) => {
    setLevando(p.id);
    try {
      await guardarNoPedido(msg, p);
      toast(msg.anexos.length > 1 ? `Os ${msg.anexos.length} anexos estão no pedido ${p.order_number}.` : `O anexo está no pedido ${p.order_number}.`, 'success');
    } catch (err) {
      falhou(err);
    } finally {
      setLevando(0);
    }
  };
  const resumo = quem && [
    quem.cidade,
    quem.notas > 0 && `${quem.notas} nota${quem.notas > 1 ? 's' : ''}${quem.ultima_nota ? `, a última ${haQuanto(quem.ultima_nota)}` : ''}`
  ].filter(Boolean).join(' · ');
  return (
    <div className="mb-5 flex flex-wrap items-center gap-2 border-y border-black/5 py-2.5">
      {quem && (
        <p className="mr-1 text-[13px] text-slate-500">
          <span className="text-brand-950">Já é cliente</span>{resumo ? ` · ${resumo}` : ''}
        </p>
      )}
      {quem?.pedidos.map((p) => (
        <span key={p.id} className="inline-flex items-center rounded-full border border-black/10">
          <button onClick={() => onAbrirPedido(p)} title={`Abrir o pedido ${p.order_number}`} className="min-h-8 px-3 text-xs text-brand-950 hover:underline">
            {p.order_number} · {COLUMNS.find((c) => c.id === p.status)?.title || p.status}
          </button>
          {msg.anexos.length > 0 && (
            <button onClick={() => levar(p)} disabled={Boolean(levando)} aria-label={`Guardar os anexos no pedido ${p.order_number}`} title="Guardar os anexos neste pedido" className="min-h-8 pr-3 text-slate-500 hover:text-brand-950 disabled:opacity-50">
              {levando === p.id ? <LoaderCircle size={14} className="animate-spin" /> : <Paperclip size={14} />}
            </button>
          )}
        </span>
      ))}
      <span className="flex items-center gap-1 sm:ml-auto">
        {quem?.telefone && <button onClick={() => openWhatsApp(quem.telefone)} title={formatPhoneBR(quem.telefone)} className="btn btn-nu btn-p"><MessageCircle size={14} /> WhatsApp</button>}
        <button onClick={() => onPedido(msg, quem)} className="btn btn-claro btn-p"><ClipboardPlus size={14} /> Criar pedido</button>
      </span>
    </div>
  );
}

// ---------- Conversa ----------

const quando = (v) => v && new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

function OutraMensagem({ m, meus, falhou, lugar }) {
  const [msg, setMsg] = useState(null);
  const [aberta, setAberta] = useState(false);
  const abrir = async () => {
    setAberta((a) => !a);
    if (msg) return;
    const k = chaveMsg(m);
    const ja = mensagem(k) || (await mensagemDoDisco(k));
    if (ja) return setMsg(ja);
    try {
      const r = await emailsApi.ler(m.caixa, m.pasta, m.uid);
      guardarMensagem(r);
      setMsg(r);
    } catch (err) {
      setAberta(false);
      falhou(err);
    }
  };
  const minha = meus.has(m.de.email.toLowerCase());
  return (
    <div className="border-b border-black/5">
      <button onClick={abrir} aria-expanded={aberta} className="w-full min-h-11 flex items-center gap-3 py-2 text-left text-[13px] text-slate-500 hover:text-brand-950 transition-colors">
        <span className="shrink-0 max-w-40 truncate text-brand-950">{minha ? 'Classul' : nomeDe(m.de)}</span>
        <span className="flex-1 min-w-0 truncate">{aberta ? '' : m.previa}</span>
        <span className="shrink-0 text-xs tabular-nums">{quando(m.data)}</span>
      </button>
      {aberta && (
        <div className="pb-5 animate-fade-up">
          {msg ? (
            <>
              <Anexos msg={msg} falhou={falhou} />
              <EmailCorpo msg={msg} spam={m.papel === 'spam'} />
              <a href={`#${enderecoDe(lugar, m)}`} className="btn btn-nu btn-p mt-2 -ml-3">Abrir esta mensagem</a>
            </>
          ) : <Riscos linhas={2} />}
        </div>
      )}
    </div>
  );
}

const Riscos = ({ linhas = 5 }) => (
  <div role="status" aria-label="Carregando" className="grid gap-3 py-2 animate-pulse">
    {[92, 78, 85, 60, 40].slice(0, linhas).map((w) => <div key={w} className="h-3 rounded-full bg-black/5" style={{ width: `${w}%` }} />)}
  </div>
);

// ---------- Tela ----------

export default function EmailLeitura({ alvo, linha, lugar, contas, estreita, comandos, onAgir, onAndar, onFechar, onLida, onPedido, onAbrirPedido, onAuthError }) {
  useCorreio(); // rascunho e envio desta conversa
  const k = chaveMsg(alvo);
  const [msg, setMsg] = useState(() => mensagem(k));
  const [erro, setErro] = useState('');
  const [quem, setQuem] = useState(null);
  const [menu, setMenu] = useState(null);
  const [todas, setTodas] = useState(false);
  const toast = useToast();
  const meus = useMemo(() => new Set(contas.map((c) => c.endereco.toLowerCase())), [contas]);
  const guardado = rascunho(k);
  const [modo, setModo] = useState(() => guardado?.origem?.modo && (guardado.origem.modo === 'encaminhar' ? 'encaminhar' : 'um'));
  const falhou = useCallback((err) => !onAuthError(err) && toast(err.message, 'error'), [onAuthError, toast]);

  // Mostra o que já tem e lê de novo por trás: é a leitura que marca como lida e traz as
  // respostas que chegaram na conversa.
  useEffect(() => {
    let vivo = true;
    const ler = async () => {
      if (!mensagem(k)) {
        const m = await mensagemDoDisco(k);
        if (!m) await chegando(k);
        if (vivo && mensagem(k)) setMsg(mensagem(k));
      }
      try {
        const r = await emailsApi.ler(alvo.caixa, alvo.pasta, alvo.uid);
        guardarMensagem(r);
        if (!vivo) return;
        setMsg(r);
        onLida(alvo);
      } catch (err) {
        if (vivo && !onAuthError(err) && !mensagem(k)) setErro(err.message);
      }
    };
    // passar rápido pela lista com o teclado não marca tudo como lido
    const espera = setTimeout(ler, mensagem(k) ? 350 : 0);
    // a resposta que acabou de sair entra na conversa
    window.addEventListener('classul-email-enviado', ler);
    return () => {
      vivo = false;
      clearTimeout(espera);
      window.removeEventListener('classul-email-enviado', ler);
    };
  }, [k]);

  const ver = msg || linha;
  const papel = ver?.papel;
  const deMim = ver && meus.has(ver.de.email.toLowerCase());
  const deFora = ver?.de.email && !deMim && papel !== 'enviados' && papel !== 'rascunhos';
  useEffect(() => {
    if (!deFora) return undefined;
    let vivo = true;
    pessoa(ver.de.email.toLowerCase(), ver.de.nome).then((p) => vivo && setQuem(p));
    return () => {
      vivo = false;
    };
  }, [deFora, ver?.de.email]);

  const inicio = useMemo(() => {
    if (!msg || !modo) return null;
    const alvos = deMim ? msg.para : msg.responder_a.length ? msg.responder_a : [msg.de];
    const ja = new Set([...meus, ...alvos.map((p) => p.email.toLowerCase())]);
    const outros = modo === 'todos' ? [...(deMim ? [] : msg.para), ...msg.cc].filter((p) => !ja.has(p.email.toLowerCase())) : [];
    const enc = modo === 'encaminhar';
    return {
      chave: k,
      endereco: enderecoDe(lugar, alvo),
      titulo: enc ? 'Encaminhar' : modo === 'todos' ? 'Responder a todos' : 'Responder',
      conta: alvo.caixa,
      para: enc ? [] : [...new Set(alvos.map((p) => p.email))],
      cc: [...new Set(outros.map((p) => p.email))],
      cco: [],
      assunto: (enc ? /^(enc|fwd?):/i : /^re:/i).test(msg.assunto) ? msg.assunto : `${enc ? 'Enc' : 'Re'}: ${msg.assunto}`,
      texto: '',
      origem: { pasta: alvo.pasta, uid: alvo.uid, modo: enc ? 'encaminhar' : 'responder' }
    };
  }, [msg?.uid, modo, k]);

  comandos.current = { responder: (m) => msg && setModo(m), imprimir: () => msg && imprimirEmail(msg) };

  if (erro) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 p-8 text-center">
        <p role="alert" className="max-w-sm text-sm text-slate-600">{erro}</p>
        <button onClick={onFechar} className="btn btn-claro">Voltar para a lista</button>
      </div>
    );
  }

  const estrela = linha ? linha.estrela : msg?.estrela;
  const fora = papel === 'lixeira' || papel === 'spam' || papel === 'arquivo';
  const agir = (acao) => ver && onAgir([{ ...ver, ...alvo }], acao);
  const itensMenu = [
    [ReplyAll, 'Responder a todos', () => setModo('todos')],
    [Forward, 'Encaminhar', () => setModo('encaminhar')],
    ...(estreita ? [[Star, estrela ? 'Tirar a estrela' : 'Pôr estrela', () => agir(estrela ? 'sem-estrela' : 'estrela')]] : []),
    ...(estreita && papel === 'entrada' ? [[ShieldAlert, 'É spam', () => agir('spam')]] : []),
    [Printer, 'Imprimir', () => msg && imprimirEmail(msg)]
  ];
  const antes = (msg?.conversa || []).filter((m) => m.ordem <= msg.ordem);
  const depois = (msg?.conversa || []).filter((m) => m.ordem > msg.ordem);
  const escondidas = !todas && antes.length > 3 ? antes.length - 2 : 0;
  const saindo = estaSaindo(k);

  return (
    <>
      <div className="shrink-0 flex items-center gap-0.5 px-2 sm:px-3 py-1.5 border-b border-black/5">
        {estreita && <button onClick={onFechar} aria-label="Voltar para a lista" className="btn-icone"><ArrowLeft size={19} /></button>}
        {fora ? (
          <button onClick={() => agir('entrada')} className="btn btn-nu btn-p"><Inbox size={16} /> {papel === 'spam' ? 'Não é spam' : 'Voltar para a Entrada'}</button>
        ) : (
          <button onClick={() => agir('arquivo')} aria-label="Arquivar" title="Arquivar (E)" className="btn-icone"><Archive size={17} strokeWidth={1.7} /></button>
        )}
        {papel !== 'lixeira' && <button onClick={() => agir('lixeira')} aria-label="Mover para a Lixeira" title="Mover para a Lixeira (Delete)" className="btn-icone"><Trash2 size={17} strokeWidth={1.7} /></button>}
        {!estreita && papel === 'entrada' && <button onClick={() => agir('spam')} aria-label="É spam" title="É spam" className="btn-icone"><ShieldAlert size={17} strokeWidth={1.7} /></button>}
        <button onClick={() => agir('nao-lida')} aria-label="Marcar como não lido" title="Marcar como não lido (U)" className="btn-icone"><Mail size={17} strokeWidth={1.7} /></button>
        {!estreita && <button onClick={() => agir(estrela ? 'sem-estrela' : 'estrela')} aria-pressed={Boolean(estrela)} aria-label="Estrela" title="Estrela (S)" className={`btn-icone ${estrela ? '!text-brand-950' : ''}`}><Star size={17} strokeWidth={1.7} fill={estrela ? 'currentColor' : 'none'} /></button>}
        <span className="ml-auto" />
        <button onClick={() => onAndar(-1)} aria-label="E-mail anterior" title="Anterior (K)" className="btn-icone max-sm:hidden"><ChevronUp size={18} strokeWidth={1.7} /></button>
        <button onClick={() => onAndar(1)} aria-label="Próximo e-mail" title="Próximo (J)" className="btn-icone max-sm:hidden"><ChevronDown size={18} strokeWidth={1.7} /></button>
        <button onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ x: r.right - 240, y: r.bottom + 4 }); }} aria-label="Mais ações" title="Mais ações" aria-haspopup="menu" className="btn-icone"><Ellipsis size={18} /></button>
        {menu && <MenuEmail titulo="Mais ações" itens={itensMenu} ponto={menu} onFechar={() => setMenu(null)} />}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto">
        <article className="mx-auto w-full max-w-3xl px-4 sm:px-7 py-5">
          {ver ? (
            <>
              <h2 className="text-xl leading-snug font-semibold tracking-tight text-brand-950 [overflow-wrap:anywhere]">{ver.assunto || '(sem assunto)'}</h2>
              {antes.length > 0 && (
                <div className="mt-3 border-t border-black/5">
                  {escondidas > 0 && <button onClick={() => setTodas(true)} className="w-full min-h-11 border-b border-black/5 text-left text-[13px] text-slate-500 hover:text-brand-950">Mais {escondidas} mensagens antes</button>}
                  {antes.slice(escondidas).map((m) => <OutraMensagem key={chaveMsg(m)} m={m} meus={meus} falhou={falhou} lugar={lugar} />)}
                </div>
              )}
              <header className="mt-4 mb-4 flex items-start gap-3">
                <span aria-hidden="true" className="correio-letra">{nomeDe(ver.de).charAt(0).toUpperCase()}</span>
                <div className="min-w-0 flex-1 text-[13px] leading-snug text-slate-500 [overflow-wrap:anywhere]">
                  <p className="flex items-baseline gap-3">
                    <span className="mr-auto text-sm font-semibold text-brand-950">{nomeDe(ver.de)}</span>
                    <time className="shrink-0 text-xs tabular-nums">{quando(ver.data)}</time>
                  </p>
                  {ver.de.nome && <p>{ver.de.email}</p>}
                  <p>Para {ver.para.map((p) => (meus.has(p.email.toLowerCase()) ? p.email : completo(p))).join(', ') || 'destinatários ocultos'}</p>
                  {msg?.cc.length > 0 && <p>Cópia para {msg.cc.map(completo).join(', ')}</p>}
                </div>
              </header>
              {msg && deFora && <Quem quem={quem} msg={msg} onPedido={onPedido} onAbrirPedido={onAbrirPedido} falhou={falhou} />}
            </>
          ) : null}
          {msg ? (
            <>
              <Anexos msg={msg} falhou={falhou} />
              <EmailCorpo msg={msg} spam={papel === 'spam'} />
              {depois.length > 0 && <div className="mt-6 border-t border-black/5">{depois.map((m) => <OutraMensagem key={chaveMsg(m)} m={m} meus={meus} falhou={falhou} lugar={lugar} />)}</div>}
              {saindo ? (
                <p className="mt-6 text-[13px] text-slate-500">Sua mensagem está saindo.</p>
              ) : inicio ? (
                <EmailEscrever key={modo} inicio={inicio} contas={contas} embutido onFechar={() => setModo(null)} onAuthError={onAuthError} />
              ) : (
                <div className="mt-6 flex flex-wrap gap-2">
                  <button onClick={() => setModo('um')} className="btn btn-tinta"><Reply size={15} /> Responder</button>
                  <button onClick={() => setModo('encaminhar')} className="btn btn-claro"><Forward size={15} /> Encaminhar</button>
                </div>
              )}
            </>
          ) : <Riscos />}
        </article>
      </div>
    </>
  );
}

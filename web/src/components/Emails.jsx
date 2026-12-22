import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Archive, ArrowLeft, Download, FileText, Folder, Forward, Image as ImageIcon, Inbox, LoaderCircle, Mail, MailOpen,
  Paperclip, PenLine, RefreshCw, Reply, ReplyAll, Search, Send, Settings2, ShieldAlert, Star, Trash2, X
} from 'lucide-react';
import { emailsApi, entrouComPin } from '../api';
import { useToast } from './Toast';
import { usePolling } from '../usePolling';

const input =
  'w-full border-2 border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-medium outline-none transition-colors focus:border-brand-500 bg-white';
const rotulo = 'block text-[10px] font-extrabold text-slate-400 uppercase tracking-widest mb-1.5';
const primario =
  'inline-flex items-center justify-center gap-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-extrabold px-5 py-2.5 rounded-full transition-colors disabled:opacity-60';
const redondo =
  'w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-full text-slate-500 hover:text-brand-950 hover:bg-black/[0.03] transition-colors disabled:opacity-40';
const cartao = 'bg-white border border-black/5 shadow-sm md:rounded-3xl overflow-hidden';

const ICONES = { entrada: Inbox, enviados: Send, rascunhos: FileText, spam: ShieldAlert, lixeira: Trash2, arquivo: Archive };
const LIMITE = 3 * 1024 * 1024;
const RASCUNHO = 'classul_email_rascunho';

const nome = (p) => p?.nome || p?.email || 'Sem remetente';
const completo = (p) => (p.nome ? `${p.nome} <${p.email}>` : p.email);
const tamanho = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1).replace('.', ',')} MB`);

function dataCurta(v) {
  if (!v) return '';
  const d = new Date(v);
  const hoje = new Date();
  if (d.toDateString() === hoje.toDateString()) return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (d.getFullYear() === hoje.getFullYear()) return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '');
  return d.toLocaleDateString('pt-BR');
}

// ---------- Corpo da mensagem ----------
// E-mail é conteúdo de estranhos: abre num quadro isolado, sem scripts, sem formulários e
// sem imagens da internet (elas avisam ao remetente que a mensagem foi aberta).
function Corpo({ msg }) {
  const [imagens, setImagens] = useState(false);
  const [altura, setAltura] = useState(200);
  const ref = useRef(null);
  const temExternas = /(?:src|background)\s*=\s*["']?\s*(?:https?:)?\/\/|url\(\s*["']?(?:https?:)?\/\//i.test(msg.html);

  const doc = useMemo(() => {
    const csp = `default-src 'none'; style-src 'unsafe-inline'; img-src data:${imagens ? ' https: http:' : ''}`;
    return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="referrer" content="no-referrer"><base target="_blank"><style>html{overflow-x:auto;overflow-y:hidden}body{margin:0;padding:4px 2px 12px;font:14px/1.55 -apple-system,'Segoe UI',Arial,sans-serif;color:#1b1b1b;background:#fff;overflow-wrap:anywhere}img{max-width:100%;height:auto}blockquote{margin:0 0 0 8px;padding-left:12px;border-left:2px solid #ddd}</style></head><body>${msg.html}</body></html>`;
  }, [msg.html, imagens]);

  useEffect(() => {
    if (!msg.html) return undefined;
    let obs;
    const quadro = ref.current;
    const medir = () => {
      const corpo = quadro?.contentDocument?.body;
      if (corpo) setAltura(Math.min(20000, Math.max(60, corpo.scrollHeight + 20)));
    };
    const pronto = () => {
      medir();
      obs?.disconnect();
      obs = new ResizeObserver(medir);
      if (quadro.contentDocument?.body) obs.observe(quadro.contentDocument.body);
    };
    quadro.addEventListener('load', pronto);
    pronto();
    return () => {
      quadro.removeEventListener('load', pronto);
      obs?.disconnect();
    };
  }, [doc, msg.html]);

  if (!msg.html) {
    return <p className="whitespace-pre-wrap text-sm leading-relaxed text-brand-950 [overflow-wrap:anywhere]">{msg.texto || 'Mensagem sem texto.'}</p>;
  }
  return (
    <>
      {temExternas && !imagens && (
        <button onClick={() => setImagens(true)} className="mb-3 inline-flex items-center gap-2 rounded-full bg-black/[0.03] px-4 py-2 text-xs font-bold text-slate-600 hover:text-brand-950 transition-colors">
          <ImageIcon size={14} /> Mostrar imagens da internet
        </button>
      )}
      <div className="rounded-2xl px-3 py-2" style={{ background: '#fff' }}>
        <iframe
          ref={ref}
          title="Conteúdo do e-mail"
          srcDoc={doc}
          sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          className="block w-full border-0"
          style={{ height: altura }}
        />
      </div>
    </>
  );
}

// ---------- Escrever ----------

const lerBase64 = (arquivo) =>
  new Promise((ok, falha) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1] || '');
    r.onerror = () => falha(new Error(`Não consegui ler ${arquivo.name}.`));
    r.readAsDataURL(arquivo);
  });

function Escrever({ inicio, contas, onFechar, onEnviado, onAuthError }) {
  const [f, setF] = useState(inicio);
  const [copias, setCopias] = useState(Boolean(inicio.cc || inicio.cco));
  const [anexos, setAnexos] = useState([]);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const arquivoRef = useRef(null);
  const set = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));

  // O texto fica salvo neste aparelho até o envio: fechar sem querer não perde nada.
  useEffect(() => {
    if (f.texto.trim()) localStorage.setItem(RASCUNHO, JSON.stringify(f));
  }, [f]);

  const fechar = () => {
    if (enviando) return;
    if (anexos.length && !confirm('Fechar este e-mail? O texto fica salvo, mas os anexos precisam ser escolhidos de novo.')) return;
    onFechar();
  };

  const juntar = (lista) => {
    const todos = [...anexos, ...lista];
    if (todos.reduce((s, a) => s + a.size, 0) > LIMITE) {
      setErro('Os anexos passam de 3 MB. Para arquivos maiores, mande um link do Drive.');
      return;
    }
    setErro('');
    setAnexos(todos);
  };

  const enviar = async (e) => {
    e.preventDefault();
    if (enviando) return;
    setEnviando(true);
    setErro('');
    try {
      const prontos = await Promise.all(anexos.map(async (a) => ({ nome: a.name, tipo: a.type, base64: await lerBase64(a) })));
      const r = await emailsApi.enviar(f.conta, { para: f.para, cc: f.cc, cco: f.cco, assunto: f.assunto, texto: f.texto, origem: f.origem, anexos: prontos });
      localStorage.removeItem(RASCUNHO);
      onEnviado(r.aviso, f);
    } catch (err) {
      if (!onAuthError(err)) setErro(err.message);
      setEnviando(false);
    }
  };

  const conta = contas.find((c) => c.id === Number(f.conta));
  const linha = 'flex items-center gap-3 border-b border-black/5 px-5 sm:px-6';
  const campo = 'flex-1 min-w-0 !bg-transparent py-3 text-sm font-medium text-brand-950 outline-none';
  return createPortal(
    <div className="fixed inset-0 bg-brand-950/60 backdrop-blur-sm z-40 flex items-end sm:items-center justify-center sm:p-4">
      <form
        onSubmit={enviar}
        onKeyDown={(e) => {
          if (e.key === 'Escape') fechar();
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) enviar(e);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          juntar([...e.dataTransfer.files]);
        }}
        role="dialog"
        aria-modal="true"
        aria-label={f.titulo}
        className="bg-white rounded-t-[1.75rem] sm:rounded-[1.75rem] shadow-2xl w-full max-w-2xl h-[94dvh] sm:h-[min(700px,92dvh)] flex flex-col overflow-hidden animate-fade-up"
      >
        <div className="pl-5 sm:pl-6 pr-3 py-3 flex items-center justify-between border-b border-black/5">
          <h2 className="text-base font-extrabold tracking-tight text-brand-950">{f.titulo}</h2>
          <button type="button" onClick={fechar} aria-label="Fechar" className={redondo}><X size={18} /></button>
        </div>
        <div className={linha}>
          <label htmlFor="em-de" className="w-14 text-xs font-bold text-slate-400">De</label>
          {f.origem || contas.length === 1 ? (
            <span className={`${campo} truncate`}>{conta?.endereco}</span>
          ) : (
            <select id="em-de" value={f.conta} onChange={set('conta')} className={campo}>
              {contas.map((c) => <option key={c.id} value={c.id}>{c.endereco}</option>)}
            </select>
          )}
        </div>
        <div className={linha}>
          <label htmlFor="em-para" className="w-14 text-xs font-bold text-slate-400">Para</label>
          <input id="em-para" value={f.para} onChange={set('para')} autoFocus={!f.para} autoCapitalize="none" autoComplete="off" placeholder="separe vários com vírgula" className={campo} />
          {!copias && <button type="button" onClick={() => setCopias(true)} className="py-2 text-xs font-bold text-slate-400 hover:text-brand-950">Cc/Cco</button>}
        </div>
        {copias && [['cc', 'Cc'], ['cco', 'Cco']].map(([k, r]) => (
          <div key={k} className={linha}>
            <label htmlFor={`em-${k}`} className="w-14 text-xs font-bold text-slate-400">{r}</label>
            <input id={`em-${k}`} value={f[k]} onChange={set(k)} autoCapitalize="none" autoComplete="off" className={campo} />
          </div>
        ))}
        <div className={linha}>
          <label htmlFor="em-assunto" className="w-14 text-xs font-bold text-slate-400">Assunto</label>
          <input id="em-assunto" value={f.assunto} onChange={set('assunto')} className={campo} />
        </div>
        <textarea value={f.texto} onChange={set('texto')} autoFocus={Boolean(f.para)} aria-label="Mensagem" placeholder="Escreva a mensagem" className="flex-1 min-h-0 resize-none !bg-transparent px-5 sm:px-6 py-4 text-sm leading-relaxed text-brand-950 outline-none" />
        {(conta?.assinatura || f.origem) && (
          <p className="px-5 sm:px-6 pb-2 text-xs text-slate-400">
            {[conta?.assinatura && 'assinatura', f.origem && (f.origem.modo === 'encaminhar' ? 'mensagem original com os anexos' : 'mensagem original')].filter(Boolean).join(' e ').replace(/^./, (l) => l.toUpperCase())} {conta?.assinatura && f.origem ? 'vão' : 'vai'} junto no envio.
          </p>
        )}
        {anexos.length > 0 && (
          <div className="px-5 sm:px-6 pb-3 flex flex-wrap gap-2">
            {anexos.map((a, i) => (
              <span key={`${a.name}${i}`} className="inline-flex items-center gap-2 max-w-full rounded-full bg-black/[0.03] pl-3.5 pr-1 text-xs font-bold text-brand-950">
                <span className="truncate">{a.name}</span>
                <span className="font-medium text-slate-400 whitespace-nowrap">{tamanho(a.size)}</span>
                <button type="button" onClick={() => setAnexos((v) => v.filter((_, j) => j !== i))} aria-label={`Tirar ${a.name}`} className="p-2 text-slate-400 hover:text-flame-600"><X size={13} /></button>
              </span>
            ))}
          </div>
        )}
        {erro && <p role="alert" className="mx-5 sm:mx-6 mb-3 rounded-xl bg-flame-50 px-4 py-2.5 text-xs font-bold text-flame-600">{erro}</p>}
        <div className="px-4 sm:px-6 py-3 flex items-center gap-2 border-t border-black/5">
          <button type="button" onClick={() => arquivoRef.current.click()} aria-label="Anexar arquivo" title="Anexar arquivo (até 3 MB)" className={redondo}><Paperclip size={18} /></button>
          <input
            ref={arquivoRef}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              juntar([...e.target.files]);
              e.target.value = '';
            }}
          />
          <button type="submit" disabled={enviando} className={`${primario} ml-auto min-w-28`}>
            {enviando ? <LoaderCircle size={16} className="animate-spin" /> : <Send size={15} />} {enviando ? 'Enviando' : 'Enviar'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}

// ---------- Contas ----------

function Contas({ contas, dominio, onMudou, onFechar, onAuthError }) {
  const vazio = { endereco: '', nome: 'Classul', assinatura: '', senha_email: '' };
  const [editando, setEditando] = useState(contas.length ? null : 'nova');
  const [f, setF] = useState(vazio);
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const toast = useToast();
  const pedeSenha = entrouComPin();
  const set = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));

  const abrir = (c) => {
    setEditando(c === 'nova' ? 'nova' : c.id);
    setF(c === 'nova' ? vazio : { ...c, senha_email: '' });
    setErro('');
  };
  const tentar = async (fn, aviso) => {
    setSalvando(true);
    setErro('');
    try {
      const r = await fn();
      toast(aviso, 'success');
      setEditando(null);
      setF(vazio);
      await onMudou(r?.id);
    } catch (err) {
      if (!onAuthError(err)) setErro(err.message);
    } finally {
      setSalvando(false);
    }
  };
  const salvar = (e) => {
    e.preventDefault();
    if (editando === 'nova' || f.senha_email) {
      const endereco = f.endereco.includes('@') ? f.endereco : `${f.endereco}@${dominio}`;
      tentar(() => emailsApi.conectar({ ...f, endereco, senha }), 'Caixa conectada.');
    } else tentar(() => emailsApi.editar(editando, { ...f, senha }), 'Caixa atualizada.');
  };
  const desligar = () => {
    if (!confirm(`Tirar ${f.endereco} do sistema? A caixa e as mensagens continuam na hospedagem.`)) return;
    tentar(() => emailsApi.desligar(editando, senha), 'Caixa retirada do sistema.');
  };

  return (
    <div className="max-w-lg mx-auto w-full px-5 py-6">
      <div className="flex items-center gap-2 mb-1">
        {contas.length > 0 && <button onClick={onFechar} aria-label="Voltar para os e-mails" className={`${redondo} -ml-2`}><ArrowLeft size={18} /></button>}
        <h2 className="text-lg font-extrabold tracking-tight text-brand-950">{contas.length ? 'Caixas de e-mail' : 'Conecte a primeira caixa'}</h2>
      </div>
      <p className="mb-5 text-sm text-slate-500">
        Use o endereço @{dominio} e a senha que ele já usa no webmail. Todos que entram no sistema poderão ler e responder pelas caixas conectadas.
      </p>
      {contas.map((c) => c.id !== editando && (
        <button key={c.id} onClick={() => abrir(c)} className="w-full mb-2 flex items-center gap-3 rounded-2xl border border-black/5 bg-white px-4 py-3 text-left hover:bg-black/[0.03] transition-colors">
          <Mail size={17} className="text-slate-400 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold text-brand-950">{c.endereco}</span>
            <span className="block truncate text-xs text-slate-400">Assina como {c.nome}</span>
          </span>
          <span className="text-xs font-bold text-slate-500">Editar</span>
        </button>
      ))}
      {editando ? (
        <form onSubmit={salvar} className="rounded-2xl border border-black/5 bg-white p-5 space-y-4 animate-fade-up">
          {editando === 'nova' ? (
            <div>
              <label htmlFor="ct-end" className={rotulo}>Endereço</label>
              <div className="flex items-center gap-2">
                <input id="ct-end" value={f.endereco} onChange={set('endereco')} required autoCapitalize="none" autoComplete="off" placeholder="vendas" className={input} />
                {!f.endereco.includes('@') && <span className="text-sm font-medium text-slate-500 whitespace-nowrap">@{dominio}</span>}
              </div>
            </div>
          ) : <p className="text-sm font-extrabold text-brand-950">{f.endereco}</p>}
          <div>
            <label htmlFor="ct-senha" className={rotulo}>{editando === 'nova' ? 'Senha da caixa' : 'Nova senha da caixa (só se mudou)'}</label>
            <input id="ct-senha" type="password" value={f.senha_email} onChange={set('senha_email')} required={editando === 'nova'} autoComplete="new-password" className={input} />
          </div>
          <div>
            <label htmlFor="ct-nome" className={rotulo}>Nome que o cliente vê</label>
            <input id="ct-nome" value={f.nome} onChange={set('nome')} maxLength={80} className={input} />
          </div>
          <div>
            <label htmlFor="ct-ass" className={rotulo}>Assinatura</label>
            <textarea id="ct-ass" value={f.assinatura} onChange={set('assinatura')} rows={3} maxLength={1000} className={`${input} resize-y`} />
          </div>
          {pedeSenha && (
            <div>
              <label htmlFor="ct-geral" className={rotulo}>Senha geral do sistema</label>
              <input id="ct-geral" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} required autoComplete="off" className={input} />
            </div>
          )}
          {erro && <p role="alert" className="rounded-xl bg-flame-50 px-4 py-2.5 text-xs font-bold text-flame-600">{erro}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={salvando} className={primario}>
              {salvando && <LoaderCircle size={15} className="animate-spin" />} {editando === 'nova' ? 'Conectar caixa' : 'Salvar'}
            </button>
            {contas.length > 0 && <button type="button" onClick={() => setEditando(null)} className="py-2 text-sm font-bold text-slate-500">Cancelar</button>}
            {editando !== 'nova' && <button type="button" onClick={desligar} disabled={salvando} className="ml-auto py-2 text-sm font-bold text-flame-600">Tirar do sistema</button>}
          </div>
        </form>
      ) : <button onClick={() => abrir('nova')} className={`${primario} mt-3`}>Conectar outra caixa</button>}
    </div>
  );
}

// ---------- Tela ----------

const Esqueleto = () => (
  <div role="status" aria-label="Carregando" className="p-4 space-y-5 animate-pulse">
    {[70, 45, 60, 80, 50, 65].map((w, i) => (
      <div key={i} className="space-y-2">
        <div className="h-3 rounded-full bg-black/5" style={{ width: `${w / 1.6}%` }} />
        <div className="h-3 rounded-full bg-black/5" style={{ width: `${w}%` }} />
      </div>
    ))}
  </div>
);

export default function Emails({ onAuthError }) {
  const [contas, setContas] = useState(null);
  const [dominio, setDominio] = useState('');
  const [contaId, setContaId] = useState(null);
  const [pastas, setPastas] = useState([]);
  const [pasta, setPasta] = useState('INBOX');
  const [digitado, setDigitado] = useState('');
  const [busca, setBusca] = useState('');
  const [lista, setLista] = useState(null); // { total, mensagens }
  const [mais, setMais] = useState(false);
  const [atualizando, setAtualizando] = useState(false);
  const [erro, setErro] = useState('');
  const [aberta, setAberta] = useState(null); // uid
  const [msg, setMsg] = useState(null);
  const [erroMsg, setErroMsg] = useState('');
  const [compondo, setCompondo] = useState(null);
  const [verContas, setVerContas] = useState(false);
  const [baixando, setBaixando] = useState('');
  const toast = useToast();

  // Mensagens e listas já vistas aparecem na hora ao voltar para elas.
  const lidas = useRef(new Map());
  const listas = useRef(new Map());
  const chave = `${contaId}|${pasta}|${busca}`;
  const chaveAtual = useRef(chave);
  chaveAtual.current = chave;
  const abertaAtual = useRef(null);

  const falhou = useCallback((err) => !onAuthError(err) && err.message, [onAuthError]);

  const carregarContas = useCallback(async (escolher) => {
    try {
      const r = await emailsApi.contas();
      setDominio(r.dominio);
      setContas(r.contas);
      setContaId((atual) => escolher || (r.contas.some((c) => c.id === atual) ? atual : r.contas[0]?.id ?? null));
      if (!r.contas.length) setVerContas(true);
      else if (escolher) setVerContas(false);
    } catch (err) {
      setErro(falhou(err) || '');
    }
  }, [falhou]);
  useEffect(() => {
    carregarContas();
  }, [carregarContas]);

  const fecharMsg = useCallback(() => {
    abertaAtual.current = null;
    setAberta(null);
    setMsg(null);
    setErroMsg('');
  }, []);

  const ir = (novaConta, novaPasta) => {
    setContaId(novaConta);
    setPasta(novaPasta);
    setBusca('');
    setDigitado('');
    setVerContas(false);
    fecharMsg();
    if (novaConta !== contaId) setPastas([]);
  };

  // Trocou de caixa, pasta ou busca: mostra o que já tinha e busca o novo.
  useEffect(() => {
    setLista(listas.current.get(chave) || null);
    setErro('');
  }, [chave]);

  useEffect(() => {
    const t = setTimeout(() => setBusca(digitado.trim()), 450);
    return () => clearTimeout(t);
  }, [digitado]);

  const carregar = useCallback(async ({ silent } = {}) => {
    if (!contaId) return;
    if (!silent) setAtualizando(true);
    try {
      const [r, p] = await Promise.all([emailsApi.listar(contaId, { pasta, busca }), emailsApi.pastas(contaId)]);
      if (chaveAtual.current !== chave) return;
      setLista((antes) => {
        // mantém as páginas mais antigas já abertas com "Carregar mais"
        const menor = r.mensagens.at(-1)?.uid ?? 0;
        const antigas = (antes?.mensagens || []).filter((m) => m.uid < menor);
        const nova = { total: r.total, mensagens: [...r.mensagens, ...antigas] };
        listas.current.set(chave, nova);
        return nova;
      });
      setPastas(p);
      setErro('');
    } catch (err) {
      if (chaveAtual.current === chave) setErro(falhou(err) || '');
    } finally {
      if (chaveAtual.current === chave) setAtualizando(false);
    }
  }, [contaId, pasta, busca, chave, falhou]);
  usePolling(carregar, 60000);

  const carregarMais = async () => {
    setMais(true);
    try {
      const r = await emailsApi.listar(contaId, { pasta, busca, pular: lista.mensagens.length });
      if (chaveAtual.current !== chave) return;
      setLista((antes) => {
        const tem = new Set(antes.mensagens.map((m) => m.uid));
        const nova = { total: r.total, mensagens: [...antes.mensagens, ...r.mensagens.filter((m) => !tem.has(m.uid))] };
        listas.current.set(chave, nova);
        return nova;
      });
    } catch (err) {
      const m = falhou(err);
      if (m) toast(m, 'error');
    } finally {
      setMais(false);
    }
  };

  const mudarNaLista = (uid, novo) =>
    setLista((l) => {
      if (!l) return l;
      const nova = novo
        ? { ...l, mensagens: l.mensagens.map((m) => (m.uid === uid ? { ...m, ...novo } : m)) }
        : { total: l.total - 1, mensagens: l.mensagens.filter((m) => m.uid !== uid) };
      listas.current.set(chave, nova);
      return nova;
    });
  const contarNaoLidas = (n) => setPastas((ps) => ps.map((p) => (p.caminho === pasta ? { ...p, nao_lidas: Math.max(0, p.nao_lidas + n) } : p)));

  const abrir = async (m) => {
    const k = `${contaId}|${pasta}|${m.uid}`;
    abertaAtual.current = k;
    setAberta(m.uid);
    setErroMsg('');
    setMsg(lidas.current.get(k) || null);
    if (lidas.current.has(k) && m.lida) return;
    try {
      const r = await emailsApi.ler(contaId, pasta, m.uid);
      lidas.current.set(k, r);
      if (!m.lida) {
        mudarNaLista(m.uid, { lida: true });
        contarNaoLidas(-1);
      }
      if (abertaAtual.current === k) setMsg(r);
    } catch (err) {
      if (abertaAtual.current === k) setErroMsg(falhou(err) || '');
    }
  };

  const agir = async (acao, aviso) => {
    const alvo = lista?.mensagens.find((m) => m.uid === aberta) || msg;
    if (!alvo) return;
    try {
      await emailsApi.agir(contaId, { pasta, uids: [alvo.uid], acao });
      if (acao === 'estrela' || acao === 'sem-estrela') {
        mudarNaLista(alvo.uid, { estrela: acao === 'estrela' });
        return;
      }
      if (acao === 'nao-lida') {
        mudarNaLista(alvo.uid, { lida: false });
        contarNaoLidas(1);
      } else mudarNaLista(alvo.uid, null);
      fecharMsg();
      toast(aviso, 'success');
    } catch (err) {
      const m = falhou(err);
      if (m) toast(m, 'error');
    }
  };

  const responder = (modo) => {
    const meus = contas.map((c) => c.endereco.toLowerCase());
    const deMim = meus.includes(msg.de.email.toLowerCase());
    const alvo = deMim ? msg.para : msg.responder_a.length ? msg.responder_a : [msg.de];
    const ja = new Set([...meus, ...alvo.map((p) => p.email.toLowerCase())]);
    const outros = modo === 'todos' ? [...(deMim ? [] : msg.para), ...msg.cc].filter((p) => !ja.has(p.email.toLowerCase())) : [];
    const enc = modo === 'encaminhar';
    const prefixo = enc ? 'Enc: ' : 'Re: ';
    const jaTem = enc ? /^(enc|fwd?):/i : /^re:/i;
    setCompondo({
      titulo: enc ? 'Encaminhar' : 'Responder',
      conta: contaId,
      para: enc ? '' : alvo.map((p) => p.email).join(', '),
      cc: outros.map((p) => p.email).join(', '),
      cco: '',
      assunto: jaTem.test(msg.assunto) ? msg.assunto : prefixo + msg.assunto,
      texto: '',
      origem: { pasta, uid: msg.uid, modo: enc ? 'encaminhar' : 'responder' }
    });
  };

  const escreverNovo = () => {
    let r = null;
    try {
      r = JSON.parse(localStorage.getItem(RASCUNHO));
    } catch {
      // rascunho ilegível: começa em branco
    }
    if (r?.texto && contas.some((c) => c.id === Number(r.conta)) && confirm(`Continuar o e-mail que não foi enviado${r.para ? ` para ${r.para}` : ''}?`)) setCompondo(r);
    else {
      localStorage.removeItem(RASCUNHO);
      setCompondo({ titulo: 'Novo e-mail', conta: contaId, para: '', cc: '', cco: '', assunto: '', texto: '', origem: null });
    }
  };

  const baixar = async (a) => {
    setBaixando(a.parte);
    try {
      const url = URL.createObjectURL(await emailsApi.anexo(contaId, pasta, msg.uid, a.parte));
      const link = document.createElement('a');
      link.href = url;
      link.download = a.nome;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (err) {
      const m = falhou(err);
      if (m) toast(m, 'error');
    } finally {
      setBaixando('');
    }
  };

  if (!contas) return erro ? <p role="alert" className="p-8 text-sm font-medium text-slate-500">{erro}</p> : <Esqueleto />;

  const pastaAtual = pastas.find((p) => p.caminho === pasta);
  const papel = pasta.toUpperCase() === 'INBOX' ? 'entrada' : pastaAtual?.papel;
  const enviadas = papel === 'enviados' || papel === 'rascunhos';
  const naLista = lista?.mensagens.find((m) => m.uid === aberta);

  if (verContas) {
    return (
      <Contas contas={contas} dominio={dominio} onMudou={carregarContas} onFechar={() => setVerContas(false)} onAuthError={onAuthError} />
    );
  }

  return (
    <div className="h-full flex md:gap-3 md:px-4 md:pb-3 lg:px-6">
      {/* Caixas e pastas */}
      <div className="hidden lg:flex w-48 shrink-0 flex-col py-1 overflow-y-auto">
        <button onClick={escreverNovo} className={`${primario} w-full mb-4`}><PenLine size={15} /> Escrever</button>
        {contas.map((c) => (
          <div key={c.id} className="mb-3">
            <button onClick={() => c.id !== contaId && ir(c.id, 'INBOX')} title={c.endereco} className={`w-full truncate px-3 py-1.5 text-left text-xs font-extrabold transition-colors ${c.id === contaId ? 'text-brand-950' : 'text-slate-400 hover:text-brand-950'}`}>
              {c.endereco}
            </button>
            {c.id === contaId && (pastas.length ? pastas : [{ caminho: 'INBOX', papel: 'entrada', nome: 'Entrada', nao_lidas: 0 }]).map((p) => {
              const Icone = ICONES[p.papel] || Folder;
              const ativa = p.caminho === pasta;
              return (
                <button key={p.caminho} onClick={() => ir(c.id, p.caminho)} aria-current={ativa ? 'true' : undefined} className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] transition-colors ${ativa ? 'bg-white shadow-sm font-extrabold text-brand-950' : 'font-medium text-slate-500 hover:text-brand-950'}`}>
                  <Icone size={15} strokeWidth={1.7} className="shrink-0" />
                  <span className="truncate">{p.nome}</span>
                  {p.nao_lidas > 0 && p.papel !== 'lixeira' && <span className="ml-auto text-[11px] font-extrabold tabular-nums">{p.nao_lidas}</span>}
                </button>
              );
            })}
          </div>
        ))}
        <button onClick={() => setVerContas(true)} className="mt-auto flex items-center gap-2.5 px-3 py-2 text-xs font-bold text-slate-400 hover:text-brand-950 transition-colors">
          <Settings2 size={14} /> Caixas de e-mail
        </button>
      </div>

      {/* Lista */}
      <div className={`${cartao} ${aberta ? 'hidden md:flex' : 'flex'} w-full md:w-[320px] xl:w-[370px] shrink-0 flex-col`}>
        <div className="p-3 border-b border-black/5 space-y-2">
          <div className="lg:hidden flex items-center gap-2">
            <select
              aria-label="Caixa e pasta"
              value={`${contaId}|${pasta}`}
              onChange={(e) => {
                const i = e.target.value.indexOf('|');
                ir(Number(e.target.value.slice(0, i)), e.target.value.slice(i + 1));
              }}
              className="flex-1 min-w-0 !bg-transparent py-2 text-sm font-extrabold text-brand-950 outline-none"
            >
              {contas.map((c) => (
                <optgroup key={c.id} label={c.endereco}>
                  {(c.id === contaId && pastas.length ? pastas : [{ caminho: 'INBOX', nome: 'Entrada', nao_lidas: 0 }]).map((p) => (
                    <option key={p.caminho} value={`${c.id}|${p.caminho}`}>{p.nome}{p.nao_lidas ? ` (${p.nao_lidas})` : ''}</option>
                  ))}
                </optgroup>
              ))}
            </select>
            <button onClick={() => setVerContas(true)} aria-label="Caixas de e-mail" className={redondo}><Settings2 size={17} /></button>
            <button onClick={escreverNovo} aria-label="Escrever e-mail" className="orb shrink-0"><PenLine size={16} /></button>
          </div>
          <div className="flex items-center gap-1">
            <label className="flex-1 min-w-0 flex items-center gap-2.5 rounded-full bg-black/[0.03] px-4">
              <Search size={15} className="text-slate-400 shrink-0" />
              <input value={digitado} onChange={(e) => setDigitado(e.target.value)} type="search" placeholder={`Buscar em ${pastaAtual?.nome || 'Entrada'}`} aria-label="Buscar e-mails" className="w-full min-w-0 !bg-transparent py-2.5 text-[13px] font-medium text-brand-950 outline-none" />
            </label>
            <button onClick={() => carregar()} disabled={atualizando} aria-label="Atualizar" title="Atualizar" className={redondo}><RefreshCw size={16} className={atualizando ? 'animate-spin' : ''} /></button>
          </div>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">
          {erro && (
            <div role="alert" className="m-3 rounded-2xl bg-flame-50 p-4 text-xs font-bold text-flame-600">
              {erro}
              <button onClick={() => carregar()} className="block mt-2 underline">Tentar de novo</button>
            </div>
          )}
          {!lista && !erro && <Esqueleto />}
          {lista && !lista.mensagens.length && <p className="px-6 py-16 text-center text-sm font-medium text-slate-400">{busca ? 'Nenhum e-mail encontrado.' : 'Nenhum e-mail aqui.'}</p>}
          {lista?.mensagens.map((m) => (
            <button key={m.uid} onClick={() => abrir(m)} aria-current={aberta === m.uid ? 'true' : undefined} className={`relative w-full border-b border-black/5 pl-6 pr-4 py-3 text-left transition-colors ${aberta === m.uid ? 'bg-black/5' : 'hover:bg-black/[0.03]'}`}>
              {!m.lida && <span className="absolute left-2.5 top-[1.15rem] w-1.5 h-1.5 rounded-full" style={{ background: '#62bb46' }}><span className="sr-only">Não lida</span></span>}
              <span className="flex items-baseline gap-2">
                <span className={`truncate text-[13px] text-brand-950 ${m.lida ? 'font-medium' : 'font-extrabold'}`}>
                  {enviadas ? `Para ${m.para.map(nome).join(', ') || 'ninguém'}` : nome(m.de)}
                </span>
                <span className="ml-auto shrink-0 text-[11px] font-medium text-slate-400 tabular-nums">{dataCurta(m.data)}</span>
              </span>
              <span className="mt-0.5 flex items-center gap-1.5">
                <span className={`truncate text-xs ${m.lida ? 'text-slate-500' : 'font-bold text-brand-950'}`}>{m.assunto || '(sem assunto)'}</span>
                <span className="ml-auto shrink-0 flex items-center gap-1.5 text-slate-400">
                  {m.estrela && <Star size={12} fill="currentColor" aria-label="Com estrela" />}
                  {m.respondida && <Reply size={13} aria-label="Respondida" />}
                  {m.anexos > 0 && <Paperclip size={12} aria-label="Tem anexo" />}
                </span>
              </span>
            </button>
          ))}
          {lista && lista.mensagens.length > 0 && lista.mensagens.length < lista.total && (
            <button onClick={carregarMais} disabled={mais} className="w-full py-4 text-xs font-bold text-slate-500 hover:text-brand-950">
              {mais ? 'Carregando…' : `Carregar mais (${lista.mensagens.length} de ${lista.total})`}
            </button>
          )}
        </div>
      </div>

      {/* Leitura */}
      <section aria-label="Mensagem" className={`${cartao} ${aberta ? 'flex' : 'hidden md:flex'} flex-1 min-w-0 flex-col`}>
        {!aberta ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-slate-400">
            <MailOpen size={30} strokeWidth={1.3} />
            <p className="text-sm font-medium">Escolha um e-mail para ler</p>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-0.5 px-2 sm:px-3 py-1.5 border-b border-black/5">
              <button onClick={fecharMsg} aria-label="Voltar para a lista" className={`${redondo} md:hidden`}><ArrowLeft size={18} /></button>
              <button onClick={() => responder('um')} disabled={!msg} aria-label="Responder" title="Responder" className={redondo}><Reply size={18} /></button>
              <button onClick={() => responder('todos')} disabled={!msg} aria-label="Responder a todos" title="Responder a todos" className={redondo}><ReplyAll size={18} /></button>
              <button onClick={() => responder('encaminhar')} disabled={!msg} aria-label="Encaminhar" title="Encaminhar" className={`${redondo} max-sm:hidden`}><Forward size={18} /></button>
              <span className="ml-auto" />
              <button onClick={() => agir(naLista?.estrela ? 'sem-estrela' : 'estrela')} disabled={!msg} aria-pressed={Boolean(naLista?.estrela)} aria-label="Estrela" title="Estrela" className={`${redondo} max-sm:hidden`}><Star size={17} fill={naLista?.estrela ? 'currentColor' : 'none'} /></button>
              <button onClick={() => agir('nao-lida', 'Marcado como não lido.')} disabled={!msg} aria-label="Marcar como não lido" title="Marcar como não lido" className={redondo}><Mail size={17} /></button>
              {papel === 'lixeira' || papel === 'spam' || papel === 'arquivo' ? (
                <button onClick={() => agir('entrada', 'Devolvido para a Entrada.')} disabled={!msg} aria-label="Devolver para a Entrada" title="Devolver para a Entrada" className={redondo}><Inbox size={17} /></button>
              ) : (
                <button onClick={() => agir('arquivo', 'Arquivado.')} disabled={!msg} aria-label="Arquivar" title="Arquivar" className={redondo}><Archive size={17} /></button>
              )}
              {papel === 'entrada' && <button onClick={() => agir('spam', 'Movido para o Spam.')} disabled={!msg} aria-label="É spam" title="É spam" className={redondo}><ShieldAlert size={17} /></button>}
              {papel !== 'lixeira' && <button onClick={() => agir('lixeira', 'Movido para a Lixeira.')} disabled={!msg} aria-label="Mover para a Lixeira" title="Mover para a Lixeira" className={redondo}><Trash2 size={17} /></button>}
            </div>
            {erroMsg && <p role="alert" className="m-5 rounded-2xl bg-flame-50 p-4 text-sm font-bold text-flame-600">{erroMsg}</p>}
            {!msg && !erroMsg && <Esqueleto />}
            {msg && (
              <div key={msg.uid} className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-7 py-5 animate-fade-up">
                <h2 className="text-xl font-extrabold tracking-tight text-brand-950 [overflow-wrap:anywhere]">{msg.assunto || '(sem assunto)'}</h2>
                <div className="mt-4 mb-5 flex items-start gap-3">
                  <span aria-hidden="true" className="w-10 h-10 shrink-0 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center font-extrabold">{nome(msg.de).charAt(0).toUpperCase()}</span>
                  <div className="min-w-0 flex-1 text-xs text-slate-500 [overflow-wrap:anywhere]">
                    <p className="text-sm font-bold text-brand-950">{nome(msg.de)}</p>
                    {msg.de.nome && <p>{msg.de.email}</p>}
                    <p className="mt-1">Para {msg.para.map(completo).join(', ') || 'destinatários ocultos'}</p>
                    {msg.cc.length > 0 && <p>Cc {msg.cc.map(completo).join(', ')}</p>}
                  </div>
                  <time className="shrink-0 text-xs font-medium text-slate-400">{msg.data && new Date(msg.data).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</time>
                </div>
                {msg.anexos.length > 0 && (
                  <div className="mb-5 flex flex-wrap gap-2">
                    {msg.anexos.map((a) => (
                      <button key={a.parte} onClick={() => baixar(a)} disabled={baixando === a.parte} className="max-w-full inline-flex items-center gap-2.5 rounded-2xl border border-black/5 bg-black/[0.03] px-4 py-2.5 text-xs font-bold text-brand-950 hover:bg-black/5 transition-colors">
                        {baixando === a.parte ? <LoaderCircle size={15} className="animate-spin shrink-0" /> : <Download size={15} className="shrink-0" />}
                        <span className="truncate">{a.nome}</span>
                        <span className="font-medium text-slate-400 whitespace-nowrap">{tamanho(a.tamanho)}</span>
                      </button>
                    ))}
                  </div>
                )}
                <Corpo msg={msg} />
                <div className="mt-6 flex flex-wrap gap-2">
                  <button onClick={() => responder('um')} className={primario}><Reply size={15} /> Responder</button>
                  <button onClick={() => responder('encaminhar')} className="inline-flex items-center gap-2 rounded-full bg-black/[0.03] px-5 py-2.5 text-sm font-bold text-brand-950 hover:bg-black/5 transition-colors"><Forward size={15} /> Encaminhar</button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {compondo && (
        <Escrever
          inicio={compondo}
          contas={contas}
          onAuthError={onAuthError}
          onFechar={() => setCompondo(null)}
          onEnviado={(aviso, f) => {
            setCompondo(null);
            toast(aviso || 'E-mail enviado.', aviso ? 'info' : 'success');
            if (f.origem?.modo === 'responder' && f.origem.pasta === pasta) mudarNaLista(f.origem.uid, { respondida: true });
            if (papel === 'enviados') carregar({ silent: true });
          }}
        />
      )}
    </div>
  );
}

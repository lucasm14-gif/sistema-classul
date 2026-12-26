import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Paperclip, Send, X } from 'lucide-react';
import { useToast } from './Toast';
import { Prontas } from './Fila';
import { carregarContatos, guardarRascunho, mandar, rascunho, semAcento, tamanho } from '../correio';

const LIMITE = 3 * 1024 * 1024;
const EMAIL = /[^\s<>,;"]+@[^\s<>,;"]+\.[^\s<>,;"]+/g;
const VALIDO = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

// Destinatários viram fichas. Sugere quem já trocou e-mail com a Classul.
function CampoPessoas({ id, rotulo, valor, onTrocar, focar, children }) {
  const [texto, setTexto] = useState('');
  const [contatos, setContatos] = useState([]);
  const [marcada, setMarcada] = useState(0);
  const [aberto, setAberto] = useState(false);
  const lista = useId();
  useEffect(() => {
    let vivo = true;
    carregarContatos().then((c) => vivo && setContatos(c));
    return () => {
      vivo = false;
    };
  }, []);

  const t = semAcento(texto.trim());
  const sugestoes = !t || !aberto ? [] : contatos
    .filter((c) => !valor.includes(c.email) && (c.email.includes(t) || semAcento(c.nome).includes(t)))
    .sort((a, b) => Number(semAcento(b.nome).startsWith(t) || b.email.startsWith(t)) - Number(semAcento(a.nome).startsWith(t) || a.email.startsWith(t)))
    .slice(0, 6);

  const juntar = (novos) => {
    onTrocar([...new Set([...valor, ...novos.map((e) => e.trim()).filter(Boolean)])]);
    setTexto('');
    setMarcada(0);
  };
  const fechar = () => {
    if (texto.trim()) juntar(texto.match(EMAIL) || [texto]);
  };
  const tecla = (e) => {
    if (sugestoes.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      setMarcada((m) => (m + (e.key === 'ArrowDown' ? 1 : sugestoes.length - 1)) % sugestoes.length);
    } else if (e.key === 'Escape' && sugestoes.length) {
      e.stopPropagation();
      setAberto(false);
    } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      // quem envia é o formulário
    } else if ((e.key === 'Enter' || e.key === 'Tab' || e.key === ',' || e.key === ';') && texto.trim()) {
      if (e.key !== 'Tab') e.preventDefault();
      if (sugestoes.length && e.key !== ',' && e.key !== ';') juntar([sugestoes[marcada].email]);
      else fechar();
    } else if (e.key === 'Enter') e.preventDefault();
    else if (e.key === 'Backspace' && !texto && valor.length) onTrocar(valor.slice(0, -1));
  };

  return (
    <div className="relative flex items-start gap-2 border-b border-black/5 px-4 sm:px-5">
      <label htmlFor={id} className="w-13 shrink-0 py-3 text-[13px] text-slate-500">{rotulo}</label>
      <div className="flex-1 min-w-0 flex flex-wrap items-center gap-1.5 py-1.5">
        {valor.map((e) => (
          <span key={e} title={contatos.find((c) => c.email === e.toLowerCase())?.nome || e} className={`selo max-w-full !pr-0.5 !text-[13px] ${VALIDO.test(e) ? '' : 'vermelho'}`}>
            <span className="truncate">{e}</span>
            <button type="button" onClick={() => onTrocar(valor.filter((x) => x !== e))} aria-label={`Tirar ${e}`} className="p-1.5 rounded-full opacity-60 hover:opacity-100"><X size={12} /></button>
          </span>
        ))}
        <input
          id={id}
          value={texto}
          autoFocus={focar}
          type="text"
          inputMode="email"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-expanded={sugestoes.length > 0}
          aria-controls={lista}
          aria-activedescendant={sugestoes.length ? `${lista}-${marcada}` : undefined}
          onChange={(e) => {
            const v = e.target.value;
            setAberto(true);
            setMarcada(0);
            const achados = v.match(EMAIL);
            if (achados?.length > 1) juntar(achados); // colou uma lista
            else setTexto(v);
          }}
          onKeyDown={tecla}
          onBlur={fechar}
          className={`flex-1 ${valor.length ? 'min-w-12' : 'min-w-32'} !bg-transparent py-1.5 text-sm text-brand-950 !outline-none !shadow-none`}
        />
      </div>
      {children}
      {sugestoes.length > 0 && (
        <ul id={lista} role="listbox" aria-label="Contatos" className="menu !absolute !z-10 top-full left-3 right-3 !w-auto mt-1 max-h-64">
          {sugestoes.map((c, i) => (
            <li
              key={c.email}
              id={`${lista}-${i}`}
              role="option"
              aria-selected={i === marcada}
              onMouseDown={(e) => {
                e.preventDefault(); // o campo continua em foco
                juntar([c.email]);
              }}
              onMouseEnter={() => setMarcada(i)}
              className={`cursor-pointer rounded-xl px-3 py-2 ${i === marcada ? 'bg-black/5' : ''}`}
            >
              {c.nome && <span className="block truncate text-[13px] text-brand-950">{c.nome}</span>}
              <span className={`block truncate ${c.nome ? 'text-xs text-slate-500' : 'text-[13px] text-brand-950'}`}>{c.email}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Janela para e-mail novo; `embutido` para a resposta logo abaixo da mensagem.
 * inicio: { chave, endereco, conta, para[], cc[], cco[], assunto, texto, origem, anexos[] }
 */
export default function EmailEscrever({ inicio, contas, embutido = false, onFechar, onAuthError }) {
  const [f, setF] = useState(() => ({ anexos: [], ...inicio, ...(inicio.anexos ? null : rascunho(inicio.chave)) }));
  const [copias, setCopias] = useState(Boolean(f.cc.length || f.cco.length));
  const [erro, setErro] = useState('');
  const [solta, setSolta] = useState(false);
  const arquivo = useRef(null);
  const texto = useRef(null);
  const caixa = useRef(null);
  const toast = useToast();
  const id = useId();
  const set = (k, v) => setF((a) => ({ ...a, [k]: v }));
  const conta = contas.find((c) => c.id === f.conta) || contas[0];

  useEffect(() => {
    guardarRascunho(f.chave, f);
  }, [f]);
  useEffect(() => {
    if (!embutido) return undefined;
    const mostrar = () => caixa.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    mostrar();
    const t = setTimeout(mostrar, 450); // as respostas prontas chegam depois e empurram o botão
    return () => clearTimeout(t);
  }, []);
  // o campo cresce com o texto
  useEffect(() => {
    if (!embutido) return;
    texto.current.style.height = 'auto';
    texto.current.style.height = `${Math.min(texto.current.scrollHeight + 2, 460)}px`;
  }, [f.texto, embutido]);

  const juntar = (lista) => {
    if (!lista.length) return;
    const todos = [...f.anexos, ...lista];
    if (todos.reduce((s, a) => s + a.size, 0) > LIMITE) return setErro('Os anexos passam de 3 MB. Para arquivos maiores, mande um link do Drive.');
    setErro('');
    set('anexos', todos);
  };

  const fechar = () => {
    onFechar();
    if (f.texto.trim()) toast(f.anexos.length ? 'O texto ficou no rascunho. Os anexos, não.' : 'Ficou no rascunho.', 'info');
  };

  const enviar = (e) => {
    e?.preventDefault();
    const todos = [...f.para, ...f.cc, ...f.cco];
    const ruim = todos.find((x) => !VALIDO.test(x));
    if (!f.para.length) return setErro('Diga para quem vai o e-mail.');
    if (ruim) return setErro(`Este endereço não parece certo: ${ruim}`);
    if (!f.texto.trim() && !f.anexos.length && f.origem?.modo !== 'encaminhar') return setErro('Escreva a mensagem.');
    if (/\banex[oa]/i.test(f.texto) && !f.anexos.length && f.origem?.modo !== 'encaminhar' && !erro.startsWith('O texto fala')) {
      return setErro('O texto fala em anexo, mas não há nenhum. Se estiver certo assim, envie de novo.');
    }
    mandar({ ...f, conta: conta.id }, { toast, onAuthError });
    onFechar();
  };

  const linha = 'flex items-center gap-2 border-b border-black/5 px-4 sm:px-5';
  const corpo = (
    <form
      ref={caixa}
      onSubmit={enviar}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          fechar();
        }
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) enviar(e);
      }}
      onPaste={(e) => {
        const arquivos = [...e.clipboardData.files];
        if (!arquivos.length) return;
        e.preventDefault();
        juntar(arquivos);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setSolta(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget) && setSolta(false)}
      onDrop={(e) => {
        e.preventDefault();
        setSolta(false);
        juntar([...e.dataTransfer.files]);
      }}
      {...(embutido ? { 'aria-label': f.titulo } : { role: 'dialog', 'aria-modal': true, 'aria-label': f.titulo })}
      className={
        embutido
          ? 'relative mt-6 rounded-[1.25rem] border border-black/10 bg-white animate-fade-up'
          : 'relative bg-white rounded-t-[1.75rem] sm:rounded-[1.75rem] shadow-2xl w-full max-w-2xl h-[94dvh] sm:h-[min(720px,92dvh)] flex flex-col animate-fade-up'
      }
    >
      <div className={`flex items-center justify-between pl-4 sm:pl-5 pr-2 ${embutido ? 'pt-1.5' : 'py-2 border-b border-black/5'}`}>
        <h2 className={`${embutido ? 'text-[13px]' : 'text-base'} font-semibold text-brand-950`}>{f.titulo}</h2>
        <button type="button" onClick={fechar} aria-label="Fechar" className="btn-icone"><X size={18} /></button>
      </div>
      {!f.origem && contas.length > 1 && (
        <div className={linha}>
          <label htmlFor={`${id}de`} className="w-13 text-[13px] text-slate-500">De</label>
          <select id={`${id}de`} value={conta.id} onChange={(e) => set('conta', e.target.value)} className="flex-1 min-w-0 !bg-transparent py-3 text-sm text-brand-950 !outline-none !shadow-none">
            {contas.map((c) => <option key={c.id} value={c.id}>{c.endereco}</option>)}
          </select>
        </div>
      )}
      <CampoPessoas id={`${id}para`} rotulo="Para" valor={f.para} onTrocar={(v) => set('para', v)} focar={!f.para.length}>
        {!copias && <button type="button" onClick={() => setCopias(true)} className="shrink-0 py-3 text-[13px] text-slate-500 hover:text-brand-950">Cópia</button>}
      </CampoPessoas>
      {copias && <CampoPessoas id={`${id}cc`} rotulo="Cc" valor={f.cc} onTrocar={(v) => set('cc', v)} />}
      {copias && <CampoPessoas id={`${id}cco`} rotulo="Cco" valor={f.cco} onTrocar={(v) => set('cco', v)} />}
      {(!embutido || f.origem?.modo === 'encaminhar') && (
        <div className={linha}>
          <label htmlFor={`${id}as`} className="w-13 text-[13px] text-slate-500">Assunto</label>
          <input id={`${id}as`} value={f.assunto} onChange={(e) => set('assunto', e.target.value)} className="flex-1 min-w-0 !bg-transparent py-3 text-sm text-brand-950 !outline-none !shadow-none" />
        </div>
      )}
      <textarea
        ref={texto}
        value={f.texto}
        onChange={(e) => {
          set('texto', e.target.value);
          setErro('');
        }}
        autoFocus={f.para.length > 0}
        aria-label="Mensagem"
        placeholder={f.origem?.modo === 'encaminhar' ? 'Escreva algo, se quiser' : 'Escreva a mensagem'}
        className={`${embutido ? 'w-full min-h-32' : 'flex-1 min-h-0'} resize-none !bg-transparent px-4 sm:px-5 py-4 text-sm leading-relaxed text-brand-950 !outline-none !shadow-none`}
      />
      <div className="shrink-0 px-4 sm:px-5">
        {!f.texto.trim() && f.origem?.modo !== 'encaminhar' && <Prontas onUsar={(t) => { set('texto', t.replace(/\*([^*\n]+)\*/g, '$1')); texto.current.focus(); }} />}
        {!embutido && conta.assinatura && (
          <div className="mt-2 flex items-center gap-4 border-t border-black/5 pt-3 max-h-32 overflow-y-auto">
            <img src="/logo.png" alt="" className="w-16 h-10 object-cover shrink-0" />
            <p className="whitespace-pre-line text-[11px] leading-snug text-slate-500">{conta.assinatura}</p>
          </div>
        )}
        {f.anexos.length > 0 && (
          <div className="pt-2 flex flex-wrap gap-1.5">
            {f.anexos.map((a, i) => (
              <span key={`${a.name}${i}`} className="selo max-w-full !pr-0.5">
                <Paperclip size={12} className="shrink-0" />
                <span className="truncate">{a.name}</span>
                <span className="opacity-60">{tamanho(a.size)}</span>
                <button type="button" onClick={() => set('anexos', f.anexos.filter((_, j) => j !== i))} aria-label={`Tirar ${a.name}`} className="p-1.5 rounded-full opacity-60 hover:opacity-100"><X size={12} /></button>
              </span>
            ))}
          </div>
        )}
        {erro && <p role="alert" className="mt-2 text-[13px] text-flame-600">{erro}</p>}
      </div>
      <div className="shrink-0 px-3 sm:px-4 py-3 flex items-center gap-2">
        <button type="submit" className="btn btn-tinta"><Send size={15} /> Enviar</button>
        <button type="button" onClick={() => arquivo.current.click()} aria-label="Anexar arquivo" title="Anexar arquivo (até 3 MB)" className="btn-icone"><Paperclip size={18} /></button>
        <input
          ref={arquivo}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            juntar([...e.target.files]);
            e.target.value = '';
          }}
        />
        <p className="ml-auto text-right text-xs leading-snug text-slate-500">
          {f.origem ? (f.origem.modo === 'encaminhar' ? 'Vai com a mensagem original e os anexos' : <span className="max-sm:hidden">Vai com assinatura e a mensagem original</span>) : null}
        </p>
      </div>
      {solta && <p className="absolute inset-0 z-10 flex items-center justify-center rounded-[inherit] border-2 border-dashed border-brand-400 bg-white/90 text-sm text-brand-950 pointer-events-none">Solte para anexar</p>}
    </form>
  );
  if (embutido) return corpo;
  return createPortal(<div className="fixed inset-0 bg-brand-950/60 z-40 flex items-end sm:items-center justify-center sm:p-4">{corpo}</div>, document.body);
}

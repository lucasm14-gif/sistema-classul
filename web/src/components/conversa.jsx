// Peças de conversa: usadas na fila, nas conversas do WhatsApp, no Hermes e no simulador.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileText, LoaderCircle, Send } from 'lucide-react';
import { agentesApi, api, nfeApi, setNfeToken, NfeLockError } from '../api';
import { usePolling } from '../usePolling';
import { useToast } from './Toast';

export const hora = (v) => {
  const d = new Date(v);
  if (isNaN(d)) return '';
  const hoje = new Date().toDateString() === d.toDateString();
  return hoje
    ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

const ehImagem = (nome, tipo) => /^image\//.test(tipo || '') || /\.(jpe?g|png|webp)$/i.test(nome || '');

// Imagem ou arquivo que só abre com login: busca pelo `baixar` e mostra (o <img> não
// manda o token sozinho). `url` pronta dispensa a busca.
export function Arquivo({ nome, tipo, url: pronta, baixar, onErro, grande = false }) {
  const [url, setUrl] = useState(pronta || null);
  const [erro, setErro] = useState(false);
  const imagem = ehImagem(nome || pronta, tipo);
  const buscar = useRef(baixar);
  buscar.current = baixar;
  const falhou = useRef(onErro);
  falhou.current = onErro;

  useEffect(() => {
    if (!imagem || pronta) return undefined;
    let vivo = true;
    let criado = null;
    buscar
      .current()
      .then((b) => {
        criado = URL.createObjectURL(b);
        if (vivo) setUrl(criado);
        else URL.revokeObjectURL(criado);
      })
      .catch(() => vivo && setErro(true));
    return () => {
      vivo = false;
      if (criado) URL.revokeObjectURL(criado);
    };
  }, [imagem, pronta]);

  const abrir = async () => {
    if (pronta) return window.open(pronta, '_blank', 'noopener');
    try {
      return window.open(URL.createObjectURL(await buscar.current()), '_blank', 'noopener');
    } catch (err) {
      return falhou.current(err);
    }
  };

  if (!imagem) {
    return (
      <button onClick={abrir} className="mt-2 max-w-full flex items-center gap-2.5 rounded-2xl border border-black/10 px-3.5 py-2.5 text-left hover:border-brand-400 transition-colors">
        <FileText size={18} strokeWidth={1.6} className="shrink-0 opacity-70" />
        <span className="text-[13px] truncate">{nome || 'Arquivo'}</span>
      </button>
    );
  }
  return (
    <button onClick={abrir} title="Abrir em tamanho real" className={`mt-2 block rounded-2xl overflow-hidden bg-black/[0.04] ${grande ? 'w-full max-w-lg' : 'max-w-[260px]'}`}>
      {url ? (
        <img src={url} alt={nome || 'Imagem'} className="block w-full h-auto" />
      ) : (
        <span className={`flex items-center justify-center text-xs text-slate-500 ${grande ? 'w-full aspect-[7/5]' : 'w-[240px] h-[160px]'}`}>
          {erro ? 'A imagem não abriu' : <LoaderCircle size={18} className="animate-spin" />}
        </span>
      )}
    </button>
  );
}

// Anexo de uma mensagem do Hermes (ref drive:, placa:, teste: ou nfe:).
export function Anexo({ anexo, onAuthError, grande }) {
  const toast = useToast();
  const nota = anexo.ref.startsWith('nfe:');
  return (
    <Arquivo
      nome={anexo.nome || (nota ? 'Nota fiscal.pdf' : anexo.ref)}
      tipo={nota ? 'application/pdf' : anexo.tipo}
      grande={grande}
      baixar={() => (nota ? agentesApi.danfe(anexo.ref.split(':')[1]) : agentesApi.arquivo(anexo.ref))}
      onErro={(err) => {
        if (err instanceof NfeLockError) toast('Desbloqueie a aba Notas fiscais para abrir a nota.', 'error');
        else if (!onAuthError(err)) toast(err.message, 'error');
      }}
    />
  );
}

export function PinModal({ onClose, onOk }) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const enviar = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErro('');
    try {
      const r = await nfeApi.unlock(pin);
      setNfeToken(r.token);
      onOk();
    } catch (err) {
      setErro(err.message || 'PIN errado');
      setBusy(false);
    }
  };
  return createPortal(
    <div className="fixed inset-0 bg-brand-950/60 z-50 flex items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <form onSubmit={enviar} role="dialog" aria-modal="true" aria-labelledby="pin-notas" className="bg-white rounded-[1.6rem] shadow-2xl p-6 w-full max-w-xs animate-fade-up">
        <h3 id="pin-notas" className="text-lg text-brand-950">PIN das Notas</h3>
        <p className="mt-1 mb-4 text-[13px] text-slate-500">Emitir usa o mesmo PIN da tela Notas fiscais.</p>
        <input autoFocus type="password" inputMode="numeric" autoComplete="off" aria-label="PIN" value={pin} onChange={(e) => setPin(e.target.value)} className="campo text-center text-lg tracking-[0.4em]" />
        {erro && <p role="alert" className="text-[13px] text-flame-600 mt-2">{erro}</p>}
        <div className="mt-5 flex justify-end gap-1.5">
          <button type="button" onClick={onClose} className="btn btn-nu">Cancelar</button>
          <button disabled={busy || !pin} className="btn btn-tinta">{busy ? 'Conferindo…' : 'Desbloquear e emitir'}</button>
        </div>
      </form>
    </div>,
    document.body
  );
}

// `meu`: quem está do lado de cá da conversa (à direita).
export function Bolha({ meu, quando, children }) {
  return (
    <div className={`flex my-1.5 ${meu ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[88%] sm:max-w-[34rem] rounded-[1.25rem] px-4 py-2.5 text-sm leading-relaxed text-brand-950 [overflow-wrap:anywhere] ${meu ? 'bg-brand-100 rounded-br-md' : 'bg-white border border-black/5 rounded-bl-md'}`}>
        {children}
        {quando && <p className="mt-1 text-right text-[11px] tabular-nums text-slate-500">{hora(quando)}</p>}
      </div>
    </div>
  );
}

// Área com rolagem que acompanha a última mensagem, sem puxar quem está lendo o começo.
export function Rolagem({ ultima, className = '', children }) {
  const area = useRef(null);
  const antes = useRef(null);
  useEffect(() => {
    const el = area.current;
    if (!el || ultima === antes.current) return;
    const perto = el.scrollHeight - el.scrollTop - el.clientHeight < 260;
    if (antes.current === null || perto) el.scrollTop = el.scrollHeight;
    antes.current = ultima;
  }, [ultima]);
  return (
    <div ref={area} className={`flex-1 min-h-0 overflow-y-auto bg-slate-50 px-3 sm:px-5 py-4 ${className}`}>
      {children}
    </div>
  );
}

export function Escrever({ valor, onTrocar, onEnviar, enviando, dica, antes, podeVazio = false }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onEnviar();
      }}
      className="shrink-0 flex items-end gap-2 px-3 py-3 border-t border-black/5"
    >
      {antes}
      <textarea
        rows={1}
        value={valor}
        onChange={(e) => onTrocar(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.shiftKey) return;
          e.preventDefault();
          onEnviar();
        }}
        placeholder={dica}
        aria-label={dica}
        className="campo flex-1 resize-none max-h-32 [field-sizing:content]"
      />
      <button disabled={enviando || (!valor.trim() && !podeVazio)} className="orb disabled:opacity-40" aria-label="Enviar">
        {enviando ? <LoaderCircle size={16} className="animate-spin" /> : <Send size={16} />}
      </button>
    </form>
  );
}

const MIDIA = { imagem: 'Foto', image: 'Foto', audio: 'Áudio', video: 'Vídeo', documento: 'Arquivo', document: 'Arquivo', sticker: 'Figurinha' };

// A conversa do WhatsApp guardada pela extensão (só das conversas acompanhadas).
export function useConversa(phone, onAuthError) {
  const [conversa, setConversa] = useState(null);
  const load = useCallback(async () => {
    if (!phone) return setConversa({ watched: false });
    try {
      setConversa(await api.getWatchedChat(phone));
    } catch (err) {
      if (!onAuthError(err)) setConversa((c) => c || { watched: false });
    }
    return undefined;
  }, [phone, onAuthError]);
  usePolling(load, 20000);
  return conversa;
}

export function Transcricao({ conversa, className }) {
  const msgs = conversa?.messages || [];
  return (
    <Rolagem ultima={msgs.at(-1)?.id || 0} className={className}>
      {msgs.length === 0 && <p className="py-10 text-center text-[13px] text-slate-500">Nenhuma mensagem guardada ainda.</p>}
      {msgs.map((m) => (
        <Bolha key={m.id} meu={Boolean(m.from_me)} quando={m.created_at}>
          {m.media_type && <p className="flex items-center gap-1.5 text-[13px] text-slate-500"><FileText size={14} strokeWidth={1.6} /> {MIDIA[m.media_type] || 'Arquivo'}</p>}
          {m.body && <p className="whitespace-pre-line">{m.body}</p>}
        </Bolha>
      ))}
    </Rolagem>
  );
}

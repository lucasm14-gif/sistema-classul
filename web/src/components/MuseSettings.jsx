import React, { useCallback, useEffect, useState } from 'react';
import { Sparkles, KeyRound, Copy, RefreshCw, LoaderCircle } from 'lucide-react';
import { api } from '../api';
import { useToast } from './Toast';

const label = 'block text-[10px] font-extrabold text-slate-400 uppercase tracking-widest mb-2';
const input =
  'w-full border-2 border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-medium outline-none transition-colors focus:border-brand-500 bg-white';
const btn =
  'shrink-0 px-3 rounded-xl border-2 border-slate-200 text-slate-500 hover:text-brand-700 hover:border-brand-400 transition-colors';

// Muse (agente da Meta): usa as mesmas ferramentas do Hermes, com chave própria.
export default function MuseSettings({ onAuthError }) {
  const [cfg, setCfg] = useState(null);
  const [busy, setBusy] = useState('');
  const toast = useToast();

  const load = useCallback(async () => {
    try {
      setCfg(await api.museConfig());
    } catch (err) {
      if (!onAuthError(err)) toast(err.message, 'error');
    }
  }, [onAuthError, toast]);

  useEffect(() => {
    load();
  }, [load]);

  if (!cfg) return null;

  const run = async (key, fn, ok) => {
    setBusy(key);
    try {
      await fn();
      await load();
      if (ok) toast(ok, 'success');
    } catch (err) {
      if (!onAuthError(err)) toast(err.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const copiar = async (texto, nome) => {
    try {
      await navigator.clipboard.writeText(texto);
      toast(`${nome} copiado!`, 'success');
    } catch {
      toast('Não consegui copiar — selecione e copie na mão.', 'info');
    }
  };

  const trocarChave = () => {
    if (!window.confirm('Gerar uma chave nova? O Muse para de acessar o sistema até você colar a nova chave nele.')) return;
    run('token', api.museRotateToken, 'Chave nova gerada. Cole no Muse.');
  };

  const campo = (titulo, valor, nome) => (
    <div className="sm:col-span-2">
      <label className={label}>{titulo}</label>
      <div className="flex gap-2">
        <input className={`${input} font-mono text-xs`} value={valor} readOnly />
        <button onClick={() => copiar(valor, nome)} title={`Copiar ${nome.toLowerCase()}`} className={btn}>
          <Copy size={15} />
        </button>
      </div>
    </div>
  );

  return (
    <section className="bg-white rounded-3xl shadow-sm border border-black/5 p-6 sm:p-7">
      <h3 className="font-extrabold tracking-tight text-brand-950 mb-1 flex items-center gap-2">
        <span className="w-8 h-8 rounded-xl bg-brand-100 text-brand-700 flex items-center justify-center">
          <Sparkles size={15} />
        </span>
        Muse (agente da Meta)
        <button
          onClick={() =>
            run('save', () => api.museSaveConfig({ enabled: !cfg.enabled }), cfg.enabled ? 'Muse desligado.' : 'Muse ligado!')
          }
          className={`ml-auto w-11 h-6 rounded-full transition-colors relative ${cfg.enabled ? 'bg-brand-500' : 'bg-slate-300'}`}
          title={cfg.enabled ? 'Ligado' : 'Desligado'}
        >
          <span
            className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${
              cfg.enabled ? 'left-[22px]' : 'left-0.5'
            }`}
          />
        </button>
      </h3>
      <p className="text-xs font-medium text-slate-400 mb-5">
        Dá ao Muse as mesmas ferramentas do Hermes, com uma chave só dele. O que ele faz aparece no registro do Hermes
        com o prefixo “Muse ·”. Enquanto estiver desligado, a chave não vale para nada — e desligar não afeta o Hermes.
      </p>

      <div className="grid sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2">
          <label className={label}>Chave do Muse</label>
          <div className="flex gap-2">
            <input className={`${input} font-mono text-xs`} value={cfg.token} readOnly />
            <button onClick={() => copiar(cfg.token, 'Chave')} title="Copiar chave" className={btn}>
              <Copy size={15} />
            </button>
            <button
              onClick={trocarChave}
              title="Gerar chave nova"
              className="shrink-0 px-3 rounded-xl border-2 border-slate-200 text-slate-500 hover:text-flame-600 hover:border-flame-400 transition-colors"
            >
              {busy === 'token' ? <LoaderCircle size={15} className="animate-spin" /> : <RefreshCw size={15} />}
            </button>
          </div>
          <p className="text-[11px] font-medium text-slate-400 mt-1.5 flex items-center gap-1">
            <KeyRound size={11} /> O Muse manda ela em <span className="font-mono">Authorization: Bearer …</span>
          </p>
        </div>
        {campo('Listar ferramentas (GET)', cfg.endpoints.tools, 'Endereço')}
        {campo('Executar ferramenta (POST, corpo { "tool": "...", "args": {...} })', cfg.endpoints.call, 'Endereço')}
        {campo('Teste de conexão (GET)', cfg.endpoints.ping, 'Endereço')}
      </div>
    </section>
  );
}

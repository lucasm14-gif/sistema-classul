import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, Copy, RefreshCw, LoaderCircle } from 'lucide-react';
import { api } from '../api';
import { confirmar } from '../confirmar';
import { useToast } from './Toast';

const label = 'rotulo';
const input = 'campo';
const btn =
  'btn btn-claro !px-3.5';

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

  const trocarChave = async () => {
    if (!(await confirmar('Gerar uma chave nova?\n\nO Muse para de acessar o sistema até você colar a nova chave nele.', { acao: 'Gerar chave', perigo: true }))) return;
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
    <section className="cartao p-5 sm:p-7">
      <h3 className="text-[17px] font-bold text-brand-950 mb-1 flex items-center gap-2">
        Muse (agente da Meta)
        <button
          onClick={() =>
            run('save', () => api.museSaveConfig({ enabled: !cfg.enabled }), cfg.enabled ? 'Muse desligado.' : 'Muse ligado!')
          }
          className={`ml-auto w-11 h-6 rounded-full transition-colors relative ${cfg.enabled ? 'bg-verde-500' : 'bg-slate-300'}`}
          title={cfg.enabled ? 'Ligado' : 'Desligado'}
        >
          <span
            className={`absolute top-0.5 w-5 h-5 rounded-full bg-[#fff] shadow transition-all ${
              cfg.enabled ? 'left-[22px]' : 'left-0.5'
            }`}
          />
        </button>
      </h3>
      <p className="text-[13px] text-slate-500 mb-5">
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
              className="btn btn-claro !px-3.5"
            >
              {busy === 'token' ? <LoaderCircle size={15} className="animate-spin" /> : <RefreshCw size={15} />}
            </button>
          </div>
          <p className="text-xs text-slate-500 mt-1.5 flex items-center gap-1">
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

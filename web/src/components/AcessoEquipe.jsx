import React, { useCallback, useEffect, useState } from 'react';
import { LoaderCircle, UserPlus } from 'lucide-react';
import { api, entrouComPin, guardarNomes } from '../api';
import { useToast } from './Toast';
import { colorFor } from './UserPicker';

const input = 'campo';

// Quem entra no sistema e com qual PIN. Mudar o acesso pede a senha geral, a não ser
// que a pessoa já tenha entrado com ela.
export default function AcessoEquipe({ onAuthError }) {
  const [equipe, setEquipe] = useState(null);
  const [editando, setEditando] = useState(null); // { id, acao: 'pin' | 'tirar' }
  const [pin, setPin] = useState('');
  const [senha, setSenha] = useState('');
  const [novo, setNovo] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const toast = useToast();
  const pedeSenha = entrouComPin();

  const load = useCallback(async () => {
    try {
      const lista = await api.listEmployees();
      setEquipe(lista);
      guardarNomes(lista.filter((e) => e.tem_pin).map((e) => e.name));
    } catch (err) {
      if (!onAuthError(err)) setErro(err.message);
    }
  }, [onAuthError]);
  useEffect(() => {
    load();
  }, [load]);

  const abrir = (id, acao) => {
    setEditando({ id, acao });
    setPin('');
    setSenha('');
    setErro('');
  };

  const tentar = async (fn, aviso) => {
    setSalvando(true);
    setErro('');
    try {
      await fn();
      setEditando(null);
      toast(aviso, 'success');
      await load();
    } catch (err) {
      if (!onAuthError(err)) setErro(err.message);
    } finally {
      setSalvando(false);
    }
  };

  const confirmar = (e, pessoa) => {
    e.preventDefault();
    if (editando.acao === 'pin') tentar(() => api.definirPin(pessoa.id, pin, senha), `${pessoa.name} já pode entrar com o PIN.`);
    else tentar(() => api.removerPin(pessoa.id, senha), `${pessoa.name} não entra mais com PIN.`);
  };

  const adicionar = (e) => {
    e.preventDefault();
    if (!novo.trim()) return;
    tentar(async () => {
      const pessoa = await api.createEmployee({ name: novo.trim() });
      setNovo('');
      return pessoa;
    }, 'Funcionário adicionado. Agora defina o PIN.');
  };

  return (
    <section className="cartao p-5 sm:p-7">
      <h3 className="text-[17px] font-bold text-brand-950 mb-1 flex items-center gap-2">
        Acesso da equipe
      </h3>
      <p className="text-xs font-medium text-slate-500 mb-4">
        Cada pessoa entra com o nome e um PIN de 6 números. A senha geral continua funcionando.
      </p>

      {!equipe && !erro && <p className="text-sm text-slate-500">Carregando…</p>}
      <ul className="divide-y divide-black/5">
        {equipe?.map((p) => (
          <li key={p.id} className="py-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="w-9 h-9 rounded-full flex items-center justify-center text-white font-extrabold text-xs shrink-0" style={{ backgroundColor: p.color || colorFor(p.name) }}>
                {p.name.charAt(0).toUpperCase()}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-bold text-brand-950 truncate">{p.name}</span>
                <span className="block text-xs text-slate-500">{p.tem_pin ? 'Entra com PIN' : 'Sem PIN'}</span>
              </span>
              <button onClick={() => abrir(p.id, 'pin')} className="min-h-10 px-3.5 rounded-full bg-brand-50 hover:bg-brand-100 text-xs font-bold text-brand-950 transition-colors">
                {p.tem_pin ? 'Trocar PIN' : 'Criar PIN'}
              </button>
              {p.tem_pin && (
                <button onClick={() => abrir(p.id, 'tirar')} className="min-h-10 px-2 text-xs font-bold text-flame-600 hover:text-flame-700">
                  Tirar acesso
                </button>
              )}
            </div>

            {editando?.id === p.id && (
              <form onSubmit={(e) => confirmar(e, p)} className="mt-3 rounded-2xl bg-brand-50 p-4 space-y-3">
                <p className="text-xs text-slate-600 leading-relaxed">
                  {editando.acao === 'pin'
                    ? `Escolha 6 números, sem sequência nem repetição.${p.tem_pin ? ' Os aparelhos que entraram com o PIN antigo terão que entrar de novo.' : ''}`
                    : `O PIN de ${p.name} deixa de funcionar e os aparelhos que entraram com ele são desconectados. O histórico fica.`}
                </p>
                <div className="grid sm:grid-cols-2 gap-3">
                  {editando.acao === 'pin' && (
                    <label className="text-xs font-bold text-slate-600">
                      PIN novo
                      <input
                        autoFocus
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={6}
                        value={pin}
                        onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                        className={`${input} mt-1.5 font-mono tracking-[0.3em]`}
                      />
                    </label>
                  )}
                  {pedeSenha && (
                    <label className="text-xs font-bold text-slate-600">
                      Senha geral do sistema
                      <input type="password" autoComplete="off" value={senha} onChange={(e) => setSenha(e.target.value)} className={`${input} mt-1.5`} />
                    </label>
                  )}
                </div>
                {erro && <p role="alert" className="text-sm font-bold text-flame-600">{erro}</p>}
                <div className="flex gap-2">
                  <button
                    disabled={salvando || (editando.acao === 'pin' && pin.length !== 6) || (pedeSenha && !senha)}
                    className={`min-h-10 px-5 rounded-full text-sm font-bold text-white disabled:opacity-50 flex items-center gap-2 ${editando.acao === 'pin' ? 'bg-brand-600 hover:bg-brand-700' : 'bg-flame-600 hover:bg-flame-700'}`}
                  >
                    {salvando && <LoaderCircle size={14} className="animate-spin" />}
                    {editando.acao === 'pin' ? 'Salvar PIN' : 'Tirar acesso'}
                  </button>
                  <button type="button" onClick={() => setEditando(null)} className="min-h-10 px-4 text-sm font-bold text-slate-600">
                    Cancelar
                  </button>
                </div>
              </form>
            )}
          </li>
        ))}
      </ul>

      <form onSubmit={adicionar} className="mt-3 flex gap-2">
        <input value={novo} onChange={(e) => setNovo(e.target.value)} placeholder="Nome de quem vai usar o sistema" aria-label="Nome do novo funcionário" className={input} />
        <button disabled={!novo.trim() || salvando} className="btn btn-tinta shrink-0">
          <UserPlus size={15} /> Adicionar
        </button>
      </form>
      {erro && !editando && <p role="alert" className="mt-3 text-sm font-bold text-flame-600">{erro}</p>}
    </section>
  );
}

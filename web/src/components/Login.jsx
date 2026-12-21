import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, LoaderCircle } from 'lucide-react';
import { entrarComPin, nomesDoAparelho, setToken } from '../api';
import { colorFor } from './UserPicker';

const campo =
  'w-full border-2 border-slate-200 rounded-2xl px-4 py-3.5 text-base font-medium outline-none transition-colors focus:border-brand-500 bg-white';
const rotulo = 'block text-xs font-bold text-slate-500 mb-2';

const Erro = ({ children }) => (
  <p role="alert" className="text-sm font-semibold text-flame-700 bg-flame-50 border border-flame-100 rounded-xl px-4 py-2.5">
    {children}
  </p>
);

function Botao({ carregando, disabled }) {
  return (
    <button
      type="submit"
      disabled={carregando || disabled}
      className="w-full min-h-13 bg-brand-600 hover:bg-brand-700 text-white font-extrabold rounded-full flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
    >
      {carregando ? <LoaderCircle size={18} className="animate-spin" /> : <>Entrar <ArrowRight size={18} /></>}
    </button>
  );
}

function ComPin({ nomes, onSuccess }) {
  // Aparelho já conhecido: toca no nome. Aparelho novo: digita o nome uma vez.
  const [nome, setNome] = useState(nomes.length === 1 ? nomes[0] : '');
  const [escolhido, setEscolhido] = useState(nomes.length === 1);
  const [outro, setOutro] = useState(!nomes.length);
  const [pin, setPin] = useState('');
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const pinRef = useRef(null);

  const entrar = async (valor) => {
    if (carregando) return;
    if (!nome.trim()) {
      setErro('Digite seu nome.');
      return;
    }
    setCarregando(true);
    setErro('');
    try {
      await entrarComPin(nome.trim(), valor);
      onSuccess();
    } catch (err) {
      setErro(err instanceof TypeError ? 'Sem conexão com o sistema.' : err.message);
      setPin('');
      setCarregando(false);
    }
  };

  // depois de um erro o campo volta habilitado: devolve o cursor para ele
  useEffect(() => {
    if (erro && !carregando) pinRef.current?.focus();
  }, [erro, carregando]);

  const escolher = (n) => {
    setNome(n);
    setEscolhido(true);
    setErro('');
  };
  const voltar = () => {
    setEscolhido(false);
    setOutro(false);
    setNome('');
    setPin('');
    setErro('');
  };

  if (!escolhido && !outro) {
    return (
      <div>
        <p className={rotulo}>Quem é você?</p>
        <div className="grid grid-cols-2 gap-2">
          {nomes.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => escolher(n)}
              className="min-h-16 flex items-center gap-3 rounded-2xl border border-black/10 px-3 text-left hover:border-brand-400 hover:bg-brand-50 transition-colors"
            >
              <span className="w-9 h-9 rounded-full flex items-center justify-center text-white font-extrabold text-sm shrink-0" style={{ backgroundColor: colorFor(n) }}>
                {n.charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 text-sm font-bold text-brand-950 break-words">{n}</span>
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setOutro(true)} className="mt-3 min-h-11 text-sm font-bold text-slate-600 hover:text-brand-950">
          Outro nome
        </button>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (pin.length === 6) entrar(pin);
        else pinRef.current?.focus();
      }}
      className="space-y-4"
    >
      {escolhido ? (
        <div className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-full flex items-center justify-center text-white font-extrabold shrink-0" style={{ backgroundColor: colorFor(nome) }}>
            {nome.charAt(0).toUpperCase()}
          </span>
          <span className="flex-1 min-w-0 text-lg font-bold text-brand-950 truncate">{nome}</span>
          <button type="button" onClick={voltar} className="min-h-11 text-sm font-bold text-slate-600 hover:text-brand-950">
            Trocar
          </button>
        </div>
      ) : (
        <label className="block">
          <span className={rotulo}>Seu nome</span>
          <input className={campo} value={nome} onChange={(e) => setNome(e.target.value)} autoFocus autoComplete="off" autoCapitalize="words" />
        </label>
      )}
      <label className="block">
        <span className={rotulo}>PIN de 6 números</span>
        <input
          ref={pinRef}
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          value={pin}
          disabled={carregando}
          autoFocus={escolhido}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, '');
            setPin(v);
            if (v.length === 6) entrar(v); // o último número já entra
          }}
          className={`${campo} text-center font-mono tracking-[0.6em] indent-[0.6em]`}
        />
      </label>
      {erro && <Erro>{erro}</Erro>}
      <Botao carregando={carregando} disabled={pin.length !== 6} />
      {!escolhido && nomes.length > 0 && (
        <button type="button" onClick={voltar} className="min-h-11 flex items-center gap-2 text-sm font-bold text-slate-600 hover:text-brand-950">
          <ArrowLeft size={15} /> Voltar aos nomes
        </button>
      )}
    </form>
  );
}

function ComSenha({ onSuccess }) {
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);

  const entrar = async (e) => {
    e.preventDefault();
    const valor = senha.trim();
    if (!valor) return;
    setCarregando(true);
    setErro('');
    try {
      const res = await fetch('/api/login/eu', { headers: { Authorization: `Bearer ${valor}` } });
      if (res.status === 401) throw new Error('Senha incorreta.');
      if (!res.ok) throw new Error(`Não foi possível entrar agora (erro ${res.status}).`);
      setToken(valor);
      onSuccess();
    } catch (err) {
      setErro(err instanceof TypeError ? 'Sem conexão com o sistema.' : err.message);
      setCarregando(false);
    }
  };

  return (
    <form onSubmit={entrar} className="space-y-4">
      <label className="block">
        <span className={rotulo}>Senha geral</span>
        <input type="password" className={campo} value={senha} onChange={(e) => setSenha(e.target.value)} autoFocus autoComplete="current-password" />
      </label>
      {erro && <Erro>{erro}</Erro>}
      <Botao carregando={carregando} disabled={!senha.trim()} />
    </form>
  );
}

export default function Login({ onSuccess, notas = false }) {
  const [nomes] = useState(nomesDoAparelho);
  // enquanto ninguém deste aparelho tem PIN, a senha continua sendo o caminho
  const [modo, setModo] = useState(nomes.length ? 'pin' : 'senha');

  return (
    <div className="relative h-dvh overflow-y-auto flex p-4">
      <div className="backdrop" aria-hidden="true" />
      <div className="relative z-[1] w-full max-w-md m-auto animate-fade-up">
        <div className="bg-white rounded-[2rem] border border-black/5 shadow-sm p-6 sm:p-9">
          <img src={notas ? '/notas-180.png' : '/logo.png'} alt={notas ? 'Notas' : 'Classul'} className={notas ? 'w-14 h-14 rounded-xl' : 'h-14 w-20 object-contain object-left'} />
          <h1 className="mt-5 mb-6 text-3xl font-medium tracking-tight text-brand-950">{notas ? 'Notas fiscais' : 'Bem-vindo de volta'}</h1>

          <div className="grid grid-cols-2 gap-1 p-1 mb-6 rounded-2xl bg-brand-50" role="group" aria-label="Como entrar">
            {[
              ['pin', 'Nome e PIN'],
              ['senha', 'Senha geral']
            ].map(([id, texto]) => (
              <button
                key={id}
                type="button"
                aria-pressed={modo === id}
                onClick={() => setModo(id)}
                className={`min-h-11 rounded-xl text-sm font-bold transition-colors ${modo === id ? 'bg-brand-600 text-white' : 'text-slate-600'}`}
              >
                {texto}
              </button>
            ))}
          </div>

          {modo === 'pin' ? <ComPin nomes={nomes} onSuccess={onSuccess} /> : <ComSenha onSuccess={onSuccess} />}
        </div>
      </div>
    </div>
  );
}

import React, { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { emailsApi, entrouComPin } from '../api';
import { Chave } from '../ui';
import { useToast } from './Toast';

// As caixas da hospedagem aparecem sozinhas; aqui só se muda nome, assinatura e se aparece.
export default function EmailCaixas({ contas, onMudou, onFechar, onAuthError }) {
  const [f, setF] = useState(null);
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const toast = useToast();

  const salvar = async (e) => {
    e.preventDefault();
    setSalvando(true);
    setErro('');
    try {
      await emailsApi.editar(f.id, { nome: f.nome, assinatura: f.assinatura, oculta: f.oculta, senha });
      toast('Caixa atualizada.', 'success');
      setF(null);
      await onMudou();
    } catch (err) {
      if (!onAuthError(err)) setErro(err.message);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto w-full px-4 pb-8">
      <div className="flex items-center gap-1 mb-1">
        <button onClick={onFechar} aria-label="Voltar para os e-mails" className="btn-icone -ml-2.5"><ArrowLeft size={18} /></button>
        <h2 className="text-lg font-semibold text-brand-950">Caixas de e-mail</h2>
      </div>
      <p className="mb-5 text-[13px] leading-relaxed text-slate-500">
        As caixas da hospedagem aparecem aqui sozinhas. Quem entra no sistema lê e responde pelas que estão à mostra.
      </p>
      <div className="cartao overflow-hidden divide-y divide-black/5">
        {contas.map((c) => (f?.id === c.id ? (
          <form key={c.id} onSubmit={salvar} className="p-5 grid gap-4 animate-fade-up">
            <p className="text-sm font-semibold text-brand-950">{c.endereco}</p>
            <label>
              <span className="rotulo">Nome que o cliente vê</span>
              <input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} maxLength={80} className="campo" />
            </label>
            <label>
              <span className="rotulo">Assinatura</span>
              <textarea value={f.assinatura} onChange={(e) => setF({ ...f, assinatura: e.target.value })} rows={7} maxLength={1000} className="campo resize-y leading-relaxed" />
              <span className="block mt-1.5 text-xs text-slate-500">Vai no fim de todo e-mail, com a logo ao lado. Em branco, volta a assinatura padrão.</span>
            </label>
            <Chave ligado={!f.oculta} onTrocar={() => setF({ ...f, oculta: !f.oculta })} titulo="Mostrar no sistema">
              {f.oculta ? 'A caixa fica escondida para todos' : 'Todos leem e respondem por ela'}
            </Chave>
            {entrouComPin() && (
              <label>
                <span className="rotulo">Senha geral do sistema</span>
                <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} required autoComplete="off" className="campo" />
              </label>
            )}
            {erro && <p role="alert" className="text-[13px] text-flame-600">{erro}</p>}
            <div className="flex items-center gap-2">
              <button type="submit" disabled={salvando} className="btn btn-tinta">{salvando ? 'Salvando…' : 'Salvar'}</button>
              <button type="button" onClick={() => setF(null)} className="btn btn-nu">Cancelar</button>
            </div>
          </form>
        ) : (
          <button key={c.id} onClick={() => { setF(c); setErro(''); }} className="w-full flex items-center gap-3 px-5 py-3.5 text-left hover:bg-black/[0.03] transition-colors">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-brand-950">{c.endereco}</span>
              <span className="block truncate text-xs text-slate-500">{c.oculta ? 'Escondida do sistema' : `Assina como ${c.nome}`}</span>
            </span>
            <span className="text-[13px] text-slate-500">Editar</span>
          </button>
        )))}
      </div>
    </div>
  );
}

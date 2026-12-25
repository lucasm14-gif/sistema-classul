import React, { useCallback, useRef, useState } from 'react';
import { ArrowLeft, LoaderCircle, Paperclip, Plus, Trash2, X } from 'lucide-react';
import { testesApi } from '../api';
import { confirmar, perguntar } from '../confirmar';
import { atualizarPainel } from '../painel';
import { irPara } from '../rota';
import { Vazio } from '../ui';
import { useTelaEstreita } from '../useCelular';
import { usePolling } from '../usePolling';
import { Arquivo, Bolha, Escrever, Rolagem } from './conversa';
import { useToast } from './Toast';

const NOMES = ['Maria (escola)', 'João (empresa)', 'Ana (formatura)', 'Carlos (prefeitura)', 'Paula (igreja)', 'Rafael (clube)'];

function lerArquivo(file) {
  return new Promise((ok, erro) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => erro(new Error('Não consegui ler o arquivo.'));
    r.readAsDataURL(file);
  });
}

function Conversa({ conversa, onVoltar, onApagar, onAuthError }) {
  const [msgs, setMsgs] = useState(null);
  const [texto, setTexto] = useState('');
  const [anexo, setAnexo] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState('');
  const inputArquivo = useRef(null);
  const toast = useToast();

  const load = useCallback(
    async ({ silent } = {}) => {
      try {
        setMsgs((await testesApi.mensagens(conversa.telefone)).mensagens);
      } catch (err) {
        if (!onAuthError(err) && !silent) toast(err.message, 'error');
      }
    },
    [conversa.telefone, onAuthError, toast]
  );
  usePolling(load, 3000);

  const escolher = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 3 * 1024 * 1024) {
      toast('Arquivo acima de 3 MB.', 'error');
      return;
    }
    try {
      setAnexo({ nome: f.name, mime: f.type || 'application/octet-stream', base64: await lerArquivo(f) });
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const enviar = async () => {
    if (enviando || (!texto.trim() && !anexo)) return;
    setEnviando(true);
    try {
      const r = await testesApi.escrever(conversa.telefone, {
        texto,
        ...(anexo ? { imagem_base64: anexo.base64, arquivo_nome: anexo.nome, arquivo_mime: anexo.mime } : {})
      });
      setTexto('');
      setAnexo(null);
      setAviso(r.entregue_ao_hermes ? '' : `A mensagem ficou aqui, mas não chegou ao Hermes: ${r.erro}.`);
      await load();
    } catch (err) {
      if (!onAuthError(err)) toast(err.message, 'error');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <header className="shrink-0 flex items-center gap-2 px-5 sm:px-7 py-4 border-b border-black/5">
        <button onClick={onVoltar} className="btn-icone lg:hidden -ml-2.5" aria-label="Voltar para os testes"><ArrowLeft size={19} /></button>
        <div className="min-w-0 mr-auto">
          <h2 className="text-xl leading-tight text-brand-950 truncate">{conversa.nome}</h2>
          <p className="mt-0.5 text-xs text-slate-500 lg:truncate">Você é o cliente. Nada sai pelo WhatsApp e nota aprovada aqui não é emitida.</p>
        </div>
        <button onClick={onApagar} title="Apagar esta conversa" aria-label="Apagar esta conversa" className="btn-icone perigo -mr-2"><Trash2 size={17} /></button>
      </header>
      <Rolagem ultima={msgs === null ? null : msgs.at(-1)?.id || 0}>
        {msgs?.length === 0 && <Vazio titulo="Comece a conversa">Escreva como um cliente. Ex.: "Boa tarde, quero uma placa de homenagem". Se o Hermes precisar de você, aparece na Fila.</Vazio>}
        {msgs?.map((m) => (
          <Bolha key={m.id} meu={m.de === 'cliente'} quando={m.created_at}>
            {m.arquivo && (
              <Arquivo nome={m.arquivo.nome} tipo={m.arquivo.mime} url={m.arquivo.url} baixar={() => testesApi.arquivo(m.arquivo.ref.split(':')[1])} onErro={(err) => !onAuthError(err) && toast(err.message, 'error')} />
            )}
            {m.texto && <p className="whitespace-pre-line">{m.texto}</p>}
          </Bolha>
        ))}
      </Rolagem>
      {aviso && (
        <div role="alert" className="shrink-0 flex items-start gap-2 bg-flame-50 text-flame-700 text-[13px] px-5 py-2.5">
          <span className="mr-auto">{aviso}</span>
          <button onClick={() => setAviso('')} aria-label="Fechar aviso"><X size={15} /></button>
        </div>
      )}
      {anexo && (
        <div className="shrink-0 flex items-center gap-2 border-t border-black/5 px-5 pt-2.5 text-[13px]">
          <Paperclip size={14} className="text-slate-500" />
          <span className="truncate mr-auto">{anexo.nome}</span>
          <button onClick={() => setAnexo(null)} className="btn-icone perigo" aria-label="Tirar anexo"><X size={15} /></button>
        </div>
      )}
      <input ref={inputArquivo} type="file" accept="image/*,application/pdf,.cdr,.svg,.eps" className="hidden" onChange={escolher} />
      <Escrever
        valor={texto}
        onTrocar={setTexto}
        onEnviar={enviar}
        enviando={enviando}
        podeVazio={Boolean(anexo)}
        dica="Escreva como cliente"
        antes={
          <button type="button" onClick={() => inputArquivo.current?.click()} className="btn-icone" aria-label="Anexar logo ou arquivo" title="Anexar logo ou arquivo"><Paperclip size={18} /></button>
        }
      />
    </div>
  );
}

export default function TestarAtendente({ item: aberta, onAuthError }) {
  const [lista, setLista] = useState(null);
  const [criando, setCriando] = useState(false);
  const estreita = useTelaEstreita();
  const toast = useToast();

  const load = useCallback(
    async ({ silent } = {}) => {
      try {
        setLista(await testesApi.listar());
      } catch (err) {
        if (!onAuthError(err) && !silent) toast(err.message, 'error');
      }
    },
    [onAuthError, toast]
  );
  usePolling(load, 10000);

  const atual = lista?.find((c) => c.telefone === aberta) || (!aberta && !estreita && lista?.[0]) || null;
  const abrir = (telefone) => irPara(`atendimento/simulador${telefone ? `/${telefone}` : ''}`, { trocar: !estreita || !telefone });

  const novo = async () => {
    const nome = await perguntar('Quem é o cliente de teste?', { valor: NOMES[(lista?.length || 0) % NOMES.length], acao: 'Começar' });
    if (nome === null) return;
    setCriando(true);
    try {
      const c = await testesApi.criar(nome);
      await load();
      abrir(c.telefone);
    } catch (err) {
      if (!onAuthError(err)) toast(err.message, 'error');
    } finally {
      setCriando(false);
    }
  };

  const apagar = async (c) => {
    if (!(await confirmar(`Apagar a conversa de teste com ${c.nome}?\n\nEla some daqui, do histórico do atendente e da Fila. Pedido criado no teste vai para Arquivados.`, { acao: 'Apagar', perigo: true }))) return;
    try {
      const r = await testesApi.apagar(c.telefone);
      abrir('');
      await load();
      atualizarPainel();
      toast(r.pedidos_arquivados ? `Conversa apagada e ${r.pedidos_arquivados} pedido(s) de teste arquivado(s).` : 'Conversa apagada.', 'success');
    } catch (err) {
      if (!onAuthError(err)) toast(err.message, 'error');
    }
  };

  const botaoNovo = (
    <button onClick={novo} disabled={criando} className="btn btn-tinta">
      {criando ? <LoaderCircle size={15} className="animate-spin" /> : <Plus size={16} />} Novo cliente de teste
    </button>
  );
  if (!lista) return <div className="cartao h-full"><Vazio titulo="Carregando…" /></div>;
  if (!lista.length) {
    return (
      <div className="cartao h-full flex items-center justify-center">
        <Vazio titulo="Teste o atendente antes do cliente" acao={botaoNovo}>Converse com o Hermes fingindo ser clientes diferentes. Nada sai pelo WhatsApp.</Vazio>
      </div>
    );
  }
  return (
    <div className="cartao h-full overflow-hidden lg:grid lg:grid-cols-[minmax(17rem,22rem)_minmax(0,1fr)]">
      <aside className={`${atual ? 'hidden lg:flex' : 'flex'} h-full min-h-0 flex-col lg:border-r border-black/5`}>
        <div className="shrink-0 p-3 grid">{botaoNovo}</div>
        <ul className="flex-1 min-h-0 overflow-y-auto px-2 pb-3">
          {lista.map((c) => {
            const sel = atual?.telefone === c.telefone;
            return (
              <li key={c.telefone}>
                <button onClick={() => abrir(c.telefone)} aria-current={sel ? 'true' : undefined} className={`w-full rounded-2xl px-3.5 py-3 text-left transition-colors ${sel ? 'bg-brand-50' : 'hover:bg-black/[0.025]'}`}>
                  <span className="block truncate text-[15px] font-bold text-brand-950">{c.nome}</span>
                  <span className="mt-0.5 block truncate text-[13px] text-slate-500">{c.ultima ? `${c.ultima.de === 'cliente' ? 'Você: ' : ''}${c.ultima.texto || 'Arquivo'}` : 'Sem mensagens'}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>
      <section className={`${atual ? 'block' : 'hidden lg:block'} h-full min-h-0`}>
        {atual && <Conversa key={atual.telefone} conversa={atual} onVoltar={() => irPara('atendimento/simulador')} onApagar={() => apagar(atual)} onAuthError={onAuthError} />}
      </section>
    </div>
  );
}

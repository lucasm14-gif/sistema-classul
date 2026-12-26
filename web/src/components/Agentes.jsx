import React, { useCallback, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { ArrowLeft, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { agentesApi } from '../api';
import { confirmar } from '../confirmar';
import { atualizarPainel } from '../painel';
import { irPara } from '../rota';
import { Vazio } from '../ui';
import { useTelaEstreita } from '../useCelular';
import { usePolling } from '../usePolling';
import Autonomia, { situacao } from './Autonomia';
import { Anexo, Bolha, Escrever, Rolagem, hora } from './conversa';
import { useToast } from './Toast';

const ESTADO = {
  pendente: ['Esperando você', 'ambar'],
  aprovado: ['Aprovado', 'verde'],
  corrigir: ['Correção pedida', ''],
  respondido: ['Respondido', 'verde'],
  recusado: ['Recusado', ''],
  emitindo: ['Emitindo', 'ambar'],
  emitida: ['Nota emitida', 'verde'],
  erro: ['Deu erro', 'vermelho'],
  feita: ['Arte feita', 'verde'],
  devolvida: ['Com o Hermes', '']
};

function Mensagem({ m, onAuthError }) {
  if (m.autor === 'sistema') {
    return (
      <div className="flex flex-col items-center my-3 text-center">
        <p className="max-w-lg whitespace-pre-line text-[13px] leading-relaxed text-slate-500">{m.texto}</p>
        {m.anexos.map((a) => <Anexo key={a.ref} anexo={a} onAuthError={onAuthError} />)}
      </div>
    );
  }
  const [estado, tom] = ESTADO[m.estado] || [];
  return (
    <Bolha meu={m.autor === 'lucas'} quando={m.created_at}>
      {(m.codigo || estado || m.autor === 'claude-mac') && (
        <p className="mb-1.5 flex flex-wrap items-center gap-1.5">
          {estado && <span className={`selo ${tom}`}>{estado}</span>}
          {m.autor === 'claude-mac' && <span className="selo">Feita no Mac</span>}
          {m.codigo && <span className="text-xs text-slate-500">{m.codigo}</span>}
        </p>
      )}
      {m.texto && <p className="whitespace-pre-line">{m.texto}</p>}
      {m.anexos.map((a) => <Anexo key={a.ref} anexo={a} onAuthError={onAuthError} />)}
      {m.resposta && m.estado !== 'pendente' && (
        <p className="mt-2 rounded-xl bg-black/[0.035] px-3 py-2 text-[13px]"><b>{m.respondido_por || 'Você'}:</b> {m.resposta}</p>
      )}
      {m.estado === 'pendente' && (
        <button onClick={() => irPara(`atendimento/fila/agente-${m.id}`)} className="btn btn-tinta btn-p mt-2.5">{m.tipo === 'pergunta' ? 'Responder' : 'Conferir'}</button>
      )}
    </Bolha>
  );
}

function Chat({ agente, onVoltar, onMudou, onAuthError }) {
  const [msgs, setMsgs] = useState(null);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const toast = useToast();

  const load = useCallback(
    async ({ silent } = {}) => {
      try {
        const r = await agentesApi.mensagens(agente.slug);
        setMsgs(r.mensagens);
        onMudou();
      } catch (err) {
        if (!onAuthError(err) && !silent) toast(err.message, 'error');
      }
    },
    [agente.slug, onAuthError, onMudou, toast]
  );
  usePolling(load, 15000);

  const enviar = async () => {
    if (!texto.trim() || enviando) return;
    setEnviando(true);
    try {
      await agentesApi.escrever(agente.slug, texto);
      setTexto('');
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
        <button onClick={onVoltar} className="btn-icone lg:hidden -ml-2.5" aria-label="Voltar para os assuntos"><ArrowLeft size={19} /></button>
        <div className="min-w-0">
          <h2 className="text-xl leading-tight text-brand-950 truncate">{agente.nome}</h2>
          <p className="mt-0.5 text-xs text-slate-500 lg:truncate">{agente.descricao}</p>
        </div>
      </header>
      <Rolagem ultima={msgs === null ? null : msgs.at(-1)?.id || 0}>
        {msgs?.length === 0 && <Vazio titulo="Nenhuma mensagem ainda">Quando o Hermes precisar de você neste assunto, aparece aqui e na Fila.</Vazio>}
        {msgs?.map((m) => <Mensagem key={m.id} m={m} onAuthError={onAuthError} />)}
      </Rolagem>
      <Escrever valor={texto} onTrocar={setTexto} onEnviar={enviar} enviando={enviando} dica="Escreva uma instrução para o Hermes" />
    </div>
  );
}

// Os assuntos do Hermes, cada um com o seu histórico. As decisões ficam na Fila.
export default function Agentes({ item: aberto, onAuthError }) {
  const [dados, setDados] = useState(null);
  const [mudando, setMudando] = useState(false);
  const estreita = useTelaEstreita();
  const toast = useToast();

  const load = useCallback(
    async ({ silent } = {}) => {
      try {
        setDados(await agentesApi.listar());
      } catch (err) {
        if (!onAuthError(err) && !silent) toast(err.message, 'error');
      }
    },
    [onAuthError, toast]
  );
  usePolling(load, 15000);
  const recarregarLista = useCallback(() => load({ silent: true }), [load]);
  useEffect(() => atualizarPainel, []);

  const agentes = dados?.agentes || [];
  const autonomia = aberto === 'autonomia';
  const atual = agentes.find((a) => a.slug === aberto) || (!aberto && !estreita && (agentes.find((a) => a.esperando_lucas) || agentes[0])) || null;

  const mudar = async (fazer, aviso) => {
    setMudando(true);
    try {
      await fazer();
      const novos = await agentesApi.listar();
      // o item desliza de uma coluna para a outra
      if (document.startViewTransition) document.startViewTransition(() => flushSync(() => setDados(novos)));
      else setDados(novos);
      toast(aviso, 'success');
    } catch (err) {
      if (!onAuthError(err)) toast(err.message, 'error');
    } finally {
      setMudando(false);
    }
  };
  const trocarMac = () => {
    const novo = !dados.arte_pelo_mac;
    return mudar(() => agentesApi.artePeloMac(novo), novo ? 'O Hermes vai mandar fichas: a arte é feita no Mac.' : 'O Hermes volta a fazer a arte com o Claude dele.');
  };
  const trocarFase = async () => {
    const novo = !dados.arte_automatica;
    if (novo && !(await confirmar('Mandar a arte direto ao cliente?\n\nEla deixa de passar por você. A nota fiscal continua passando.', { acao: 'Liberar' }))) return;
    await mudar(() => agentesApi.arteAutomatica(novo), novo ? 'Arte liberada: vai direto ao cliente.' : 'A arte volta a passar por você.');
  };

  return (
    <div className="cartao h-full overflow-hidden lg:grid lg:grid-cols-[minmax(17rem,22rem)_minmax(0,1fr)]">
      <aside className={`${atual || autonomia ? 'hidden lg:flex' : 'flex'} h-full min-h-0 flex-col lg:border-r border-black/5`}>
        <ul className="flex-1 min-h-0 overflow-y-auto px-2 py-3">
          {agentes.map((a) => {
            const sel = atual?.slug === a.slug;
            return (
              <li key={a.slug}>
                <button onClick={() => irPara(`atendimento/hermes/${a.slug}`, { trocar: !estreita })} aria-current={sel ? 'true' : undefined} className={`w-full rounded-2xl px-3.5 py-3 text-left transition-colors ${sel ? 'bg-brand-50' : 'hover:bg-black/[0.025]'}`}>
                  <span className="flex items-baseline gap-3">
                    <span className="flex-1 min-w-0 truncate text-[15px] font-bold text-brand-950">{a.nome}</span>
                    {a.ultima && <span className="shrink-0 text-[11px] tabular-nums text-slate-500">{hora(a.ultima.em)}</span>}
                  </span>
                  <span className="mt-0.5 flex items-center gap-2">
                    <span className="flex-1 min-w-0 truncate text-[13px] text-slate-500">{a.ultima ? `${a.ultima.autor === 'lucas' ? 'Você: ' : ''}${a.ultima.texto}` : a.descricao}</span>
                    {a.esperando_lucas > 0 ? (
                      <span className="nav-aviso urgente" title="Esperando você">{a.esperando_lucas}</span>
                    ) : a.nao_lidas > 0 ? (
                      <span className="nav-aviso" title="Novas">{a.nao_lidas}</span>
                    ) : null}
                  </span>
                </button>
              </li>
            );
          })}
          {!dados && <li className="px-4 py-3 text-[13px] text-slate-500">Carregando…</li>}
        </ul>
        {dados && (
          <div className="shrink-0 border-t border-black/5 p-2">
            <button onClick={() => irPara('atendimento/hermes/autonomia', { trocar: !estreita })} aria-current={autonomia ? 'true' : undefined} className={`w-full flex items-center gap-3 rounded-2xl px-3.5 py-3 text-left transition-colors ${autonomia ? 'bg-brand-50' : 'hover:bg-black/[0.025]'}`}>
              <SlidersHorizontal size={17} strokeWidth={1.7} className="shrink-0 text-slate-500" />
              <span className="flex-1 min-w-0">
                <span className="block text-[15px] font-bold text-brand-950">O que anda sozinho</span>
                <span className="block text-[13px] text-slate-500">{situacao(dados).sozinho.length} coisas sem você, {situacao(dados).espera.length} esperam</span>
              </span>
              <ChevronRight size={16} className="shrink-0 text-slate-400" />
            </button>
          </div>
        )}
      </aside>
      <section className={`${atual || autonomia ? 'block' : 'hidden lg:block'} h-full min-h-0`}>
        {autonomia && dados && <Autonomia dados={dados} ocupado={mudando} onTrocar={(qual) => (qual === 'mac' ? trocarMac() : trocarFase())} onVoltar={() => irPara('atendimento/hermes')} />}
        {atual && <Chat key={atual.slug} agente={atual} onVoltar={() => irPara('atendimento/hermes')} onMudou={recarregarLista} onAuthError={onAuthError} />}
      </section>
    </div>
  );
}

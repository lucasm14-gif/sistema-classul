import React, { useCallback, useMemo, useState } from 'react';
import { ArrowLeft, EyeOff, LoaderCircle, MessageCircle, Plus, ScanText } from 'lucide-react';
import { api } from '../api';
import { confirmar } from '../confirmar';
import { assunto } from '../fila';
import { atualizarPainel, usePainel } from '../painel';
import { normalizar } from '../pedidos';
import { irPara } from '../rota';
import { Vazio, formatPhoneBR, haQuanto } from '../ui';
import { useTelaEstreita } from '../useCelular';
import { usePolling } from '../usePolling';
import { openWhatsApp } from '../whatsapp';
import { Transcricao, useConversa } from './conversa';
import PedidoEmJanela from './PedidoEmJanela';
import { useToast } from './Toast';

const chave = (v) => String(v || '').replace(/\D/g, '').slice(-8) || String(v || '');

function Aberta({ c, onVoltar, onSumiu, onAuthError }) {
  const conversa = useConversa(c.acompanhada ? c.phone : null, onAuthError);
  const { painel } = usePainel();
  const [lendo, setLendo] = useState(false);
  const [novo, setNovo] = useState(false);
  const toast = useToast();
  const nome = c.nome || formatPhoneBR(c.phone);
  const pendentes = (painel?.fila || []).filter((i) => chave(i.pessoa?.telefone) === chave(c.phone));

  const ler = async () => {
    setLendo(true);
    try {
      const r = await api.analyzeChat(c.phone);
      atualizarPainel();
      if (r.suggestion) toast('A leitura virou um item na fila.', 'success');
      else if (r.error) toast(r.error, 'error');
      else toast('Nada novo para sugerir nesta conversa.', 'info');
    } catch (err) {
      if (!onAuthError(err)) toast(err.message, 'error');
    } finally {
      setLendo(false);
    }
  };
  const parar = async () => {
    if (!(await confirmar(`Parar de acompanhar ${nome}?\n\nAs próximas mensagens deixam de ser guardadas no sistema.`, { acao: 'Parar de acompanhar' }))) return;
    try {
      await api.unwatchChat(c.phone);
      onSumiu();
    } catch (err) {
      if (!onAuthError(err)) toast(err.message, 'error');
    }
  };

  return (
    <div className="h-full min-h-0 flex flex-col">
      <header className="shrink-0 flex flex-wrap items-center gap-x-2 gap-y-2 px-5 sm:px-7 py-4 border-b border-black/5">
        <button onClick={onVoltar} className="btn-icone lg:hidden -ml-2.5" aria-label="Voltar para as conversas"><ArrowLeft size={19} /></button>
        <div className="flex-1 min-w-[10rem]">
          <h2 className="text-xl leading-tight text-brand-950 truncate">{nome}</h2>
          <p className="mt-0.5 text-xs text-slate-500 truncate">{[c.nome && formatPhoneBR(c.phone), c.quem && `com ${c.quem}`].filter(Boolean).join(' · ')}</p>
        </div>
        {c.acompanhada && (
          <button onClick={ler} disabled={lendo} title="Procurar pedido ou aprovação nesta conversa" className="btn btn-claro btn-p">
            {lendo ? <LoaderCircle size={14} className="animate-spin" /> : <ScanText size={14} />} Ler com IA
          </button>
        )}
        <button onClick={() => setNovo(true)} className="btn btn-claro btn-p"><Plus size={14} /> Pedido</button>
        <button onClick={() => openWhatsApp(c.phone)} className="btn btn-tinta btn-p"><MessageCircle size={14} /> Responder no WhatsApp</button>
        {c.acompanhada && <button onClick={parar} title="Parar de acompanhar" aria-label="Parar de acompanhar" className="btn-icone perigo -mr-2"><EyeOff size={17} /></button>}
      </header>
      {pendentes.length > 0 && (
        <div className="shrink-0 flex flex-wrap items-center gap-2 px-5 sm:px-7 py-2.5 border-b border-black/5">
          <span className="text-[13px] text-slate-500">Esperando você:</span>
          {pendentes.map((i) => (
            <button key={i.id} onClick={() => irPara(`atendimento/fila/${i.id}`)} className="btn btn-claro btn-p">{assunto(i)}</button>
          ))}
        </div>
      )}
      {c.nota && <p className="shrink-0 px-5 sm:px-7 py-2.5 text-[13px] text-slate-600 border-b border-black/5">{c.nota}</p>}
      {c.acompanhada ? (
        conversa ? <Transcricao conversa={conversa} /> : <div className="flex-1 bg-slate-50" />
      ) : (
        <div className="flex-1 flex items-center justify-center bg-slate-50">
          <Vazio titulo="As mensagens não estão aqui">Para guardar esta conversa no sistema, abra ela no WhatsApp Web e toque no olho da extensão.</Vazio>
        </div>
      )}
      {novo && <PedidoEmJanela modelo={{ customer_name: c.nome || '', phone: c.phone }} onFechar={() => setNovo(false)} onAuthError={onAuthError} />}
    </div>
  );
}

// Conversas do WhatsApp que alguém marcou na extensão: acompanhadas (com as mensagens)
// e as que têm responsável. Só leitura: a resposta sai pelo WhatsApp.
export default function Conversas({ item: aberta, onAuthError }) {
  const [dados, setDados] = useState(null);
  const [termo, setTermo] = useState('');
  const estreita = useTelaEstreita();
  const toast = useToast();

  const load = useCallback(
    async ({ silent } = {}) => {
      try {
        const [acompanhadas, marcadas] = await Promise.all([api.listWatchedChats(), api.listChats()]);
        setDados({ acompanhadas, marcadas });
      } catch (err) {
        if (!onAuthError(err) && !silent) toast(err.message, 'error');
      }
    },
    [onAuthError, toast]
  );
  usePolling(load);

  const lista = useMemo(() => {
    if (!dados) return [];
    const mapa = new Map();
    for (const c of dados.acompanhadas) mapa.set(chave(c.phone), { phone: c.phone, nome: c.chat_name, acompanhada: true, mensagens: Number(c.messages_count) || 0, quando: c.last_message_at || c.created_at });
    for (const m of dados.marcadas) {
      if (!m.employee && !m.note) continue;
      const k = chave(m.phone);
      const c = mapa.get(k) || { phone: m.phone, nome: m.chat_name, acompanhada: false, quando: m.updated_at };
      mapa.set(k, { ...c, nome: c.nome || m.chat_name, quem: m.employee, nota: m.note });
    }
    return [...mapa.values()].sort((a, b) => new Date(b.quando) - new Date(a.quando));
  }, [dados]);

  if (!dados) return <div className="cartao h-full"><Vazio titulo="Carregando as conversas…" /></div>;
  if (!lista.length) {
    return (
      <div className="cartao h-full flex items-center justify-center">
        <Vazio titulo="Nenhuma conversa marcada" acao={<button onClick={() => irPara('extension')} className="btn btn-claro">Ver a extensão</button>}>
          No WhatsApp Web, abra uma conversa e toque no olho da extensão. As mensagens passam a aparecer aqui, os arquivos vão para o Drive e a IA avisa quando surge um pedido ou uma arte aprovada.
        </Vazio>
      </div>
    );
  }
  const t = normalizar(termo);
  const visiveis = lista.filter((c) => !t || [c.nome, c.quem, c.phone].some((v) => normalizar(v).includes(t)));
  const atual = lista.find((c) => chave(c.phone) === chave(aberta) && aberta) || (!aberta && !estreita && visiveis[0]) || null;

  return (
    <div className="cartao h-full overflow-hidden lg:grid lg:grid-cols-[minmax(17rem,22rem)_minmax(0,1fr)]">
      <div className={`${atual ? 'hidden lg:flex' : 'flex'} h-full min-h-0 flex-col lg:border-r border-black/5`}>
        <div className="shrink-0 p-3">
          <input type="search" value={termo} onChange={(e) => setTermo(e.target.value)} placeholder="Nome, telefone ou responsável" aria-label="Buscar conversa" className="campo" />
        </div>
        <ul className="flex-1 min-h-0 overflow-y-auto px-2 pb-3">
          {visiveis.map((c) => {
            const sel = atual && chave(atual.phone) === chave(c.phone);
            return (
              <li key={c.phone}>
                <button onClick={() => irPara(`atendimento/conversas/${c.phone}`, { trocar: !estreita })} aria-current={sel ? 'true' : undefined} className={`w-full rounded-2xl px-3.5 py-3 text-left transition-colors ${sel ? 'bg-brand-50' : 'hover:bg-black/[0.025]'}`}>
                  <span className="flex items-baseline gap-3">
                    <span className="flex-1 min-w-0 truncate text-[15px] font-bold text-brand-950">{c.nome || formatPhoneBR(c.phone)}</span>
                    <span className="shrink-0 text-[11px] tabular-nums text-slate-500">{haQuanto(c.quando)}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-[13px] text-slate-500">
                    {[c.quem && `Com ${c.quem}`, c.acompanhada ? `${c.mensagens} ${c.mensagens === 1 ? 'mensagem' : 'mensagens'}` : 'sem mensagens guardadas'].filter(Boolean).join(' · ')}
                  </span>
                </button>
              </li>
            );
          })}
          {!visiveis.length && <li className="px-4 py-6 text-[13px] text-slate-500">Nenhuma conversa com "{termo}".</li>}
        </ul>
      </div>
      <div className={`${atual ? 'block' : 'hidden lg:block'} h-full min-h-0`}>
        {atual && (
          <Aberta
            key={atual.phone}
            c={atual}
            onVoltar={() => irPara('atendimento/conversas')}
            onSumiu={() => {
              irPara('atendimento/conversas', { trocar: true });
              load({ silent: true });
            }}
            onAuthError={onAuthError}
          />
        )}
      </div>
    </div>
  );
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Copy, ExternalLink, LoaderCircle, MessageCircle, Trash2 } from 'lucide-react';
import { agentesApi, api, NfeLockError } from '../api';
import { confirmar } from '../confirmar';
import { PLATE_SIZES, PRODUCTS } from '../constants';
import { GRUPOS_FILA, assunto, demorando, quem, resumo } from '../fila';
import { atualizarPainel, usePainel } from '../painel';
import { normalizar } from '../pedidos';
import { largarRascunho, useRascunho } from '../rascunhos';
import { irPara } from '../rota';
import { Vazio, formatPhoneBR, haQuanto } from '../ui';
import { useTelaEstreita } from '../useCelular';
import { openWhatsApp } from '../whatsapp';
import { Anexo, PinModal, Transcricao, hora, useConversa } from './conversa';
import PedidoEmJanela from './PedidoEmJanela';
import { useToast } from './Toast';

const tamanhoArquivo = (bytes) => {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '';
  return n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1).replace('.', ',')} MB`;
};

// Respostas prontas (as mesmas da extensão) para começar o texto com um clique.
export function Prontas({ onUsar }) {
  const [lista, setLista] = useState([]);
  useEffect(() => {
    let vivo = true;
    api
      .listQuickMessages()
      .then((l) => vivo && setLista(l))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, []);
  if (!lista.length) return null;
  return (
    <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]" role="group" aria-label="Respostas prontas">
      {lista.map((m) => (
        <button key={m.id} type="button" onClick={() => onUsar(m.body)} title={m.body} className="btn btn-claro btn-p shrink-0">{m.title}</button>
      ))}
    </div>
  );
}

function Escrita({ rotulo, dica, valor, onTrocar, onEnviar, children }) {
  const campo = useRef(null);
  return (
    <label className="block">
      <span className="rotulo">{rotulo}</span>
      <textarea
        ref={campo}
        rows={4}
        value={valor}
        placeholder={dica}
        onChange={(e) => onTrocar(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            onEnviar();
          }
        }}
        className="campo resize-y min-h-28 leading-relaxed"
      />
      {children}
    </label>
  );
}

const ATALHO = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ Enter' : 'Ctrl Enter';
const Carregando = () => <LoaderCircle size={15} className="animate-spin" />;
const Tecla = ({ children }) => <kbd aria-hidden="true" className="tecla hidden lg:inline-flex opacity-60">{children}</kbd>;

// Dúvida, arte, nota ou ficha que o Hermes mandou para uma pessoa decidir.
function DoHermes({ item, travado, onResolvido, onAuthError }) {
  const m = item.mensagem;
  const [texto, setTexto] = useRascunho(item.id);
  const [corrigindo, setCorrigindo] = useState(Boolean(texto) && m.tipo !== 'pergunta');
  const [ocupado, setOcupado] = useState(false);
  const [pin, setPin] = useState(false);
  const toast = useToast();
  const parado = ocupado || travado;

  const rodar = async (fazer, aviso) => {
    if (parado) return;
    setOcupado(true);
    try {
      const r = await fazer();
      largarRascunho(item.id);
      if (r?.estado === 'erro') toast(r.resposta || 'A nota não foi autorizada.', 'error', 10000);
      else toast(aviso, 'success');
      onResolvido();
    } catch (err) {
      if (err instanceof NfeLockError) setPin(true);
      else if (!onAuthError(err)) toast(err.message, 'error');
    } finally {
      setOcupado(false);
    }
  };
  const decidir = (decisao, aviso) => rodar(() => agentesApi.decidir(m.id, decisao, texto.trim() || undefined), aviso);
  const emitir = () => rodar(() => agentesApi.aprovarNf(m.id), 'Nota emitida. O Hermes manda o PDF ao cliente.');
  const responder = () => texto.trim() && decidir('respondido', 'Resposta enviada. O Hermes repassa ao cliente.');
  const corrigir = () => texto.trim() && decidir('corrigir', 'Correção enviada ao Hermes.');

  return (
    <>
      <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-7 py-6">
        <p className="max-w-2xl whitespace-pre-line text-[17px] leading-relaxed text-brand-950 [overflow-wrap:anywhere]">{m.texto}</p>
        {m.anexos.map((a) => (
          <Anexo key={a.ref} anexo={a} grande onAuthError={onAuthError} />
        ))}
        {m.tipo === 'ficha' && (
          <div className="mt-5 max-w-xl rounded-2xl bg-slate-50 px-4 py-3.5 text-[13px] leading-relaxed text-slate-600">
            <p>Esta arte é feita no Mac. Abra o Claude e peça:</p>
            <button
              onClick={() => navigator.clipboard?.writeText(`faz a placa da ficha ${m.codigo}`).then(() => toast('Pedido copiado.', 'success'))}
              className="mt-1.5 inline-flex items-center gap-2 text-left text-brand-950 font-bold hover:underline underline-offset-4"
            >
              faz a placa da ficha {m.codigo} <Copy size={14} strokeWidth={1.7} />
            </button>
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-black/5 px-5 sm:px-7 py-4">
        {m.tipo === 'pergunta' ? (
          <>
            <Escrita
              rotulo={item.pessoa?.telefone ? 'Sua resposta. O Hermes repassa ao cliente com as palavras dele.' : 'Sua resposta para o Hermes'}
              dica="Ex.: dá sim, fica melhor em foto com bom contraste."
              valor={texto}
              onTrocar={setTexto}
              onEnviar={responder}
            />
            <Prontas onUsar={(t) => setTexto(texto.trim() ? `${texto.trim()}\n${t}` : t)} />
            <div className="mt-3 flex items-center justify-end gap-3">
              <span className="hidden lg:block mr-auto text-xs text-slate-500">{ATALHO} envia</span>
              <button onClick={responder} disabled={parado || !texto.trim()} className="btn btn-tinta">{ocupado && <Carregando />} Enviar resposta</button>
            </div>
          </>
        ) : m.tipo === 'ficha' ? (
          <button
            onClick={async () => {
              if (await confirmar('Devolver esta arte ao Hermes?\n\nO Claude do servidor faz a placa no lugar do Mac.', { acao: 'Devolver' })) decidir('devolvida', 'Ficha devolvida ao Hermes.');
            }}
            disabled={parado}
            className="btn btn-claro"
          >
            Não vou fazer: devolver ao Hermes
          </button>
        ) : corrigindo ? (
          <>
            <Escrita rotulo="O que precisa mudar?" dica={m.tipo === 'nf' ? 'Ex.: o endereço é o da filial.' : 'Ex.: brasão um pouco maior e o nome em uma linha só.'} valor={texto} onTrocar={setTexto} onEnviar={corrigir} />
            <div className="mt-3 flex justify-end gap-1.5">
              <button onClick={() => setCorrigindo(false)} className="btn btn-nu">Cancelar</button>
              <button onClick={corrigir} disabled={parado || !texto.trim()} className="btn btn-tinta">{ocupado && <Carregando />} Enviar correção</button>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button data-atalho="c" onClick={() => setCorrigindo(true)} disabled={parado} className="btn btn-claro">Pedir correção <Tecla>C</Tecla></button>
            {m.tipo === 'nf' ? (
              <button
                data-atalho="a"
                onClick={async () => {
                  if (await confirmar(`Emitir a nota de ${quem(item)}?\n\nEla vai direto para a SEFAZ.`, { acao: 'Emitir nota' })) emitir();
                }}
                disabled={parado}
                className="btn btn-tinta"
              >
                {ocupado ? <Carregando /> : <Check size={16} />} Aprovar e emitir <Tecla>A</Tecla>
              </button>
            ) : (
              <button data-atalho="a" onClick={() => decidir('aprovado', 'Aprovado. O Hermes segue com o cliente.')} disabled={parado} className="btn btn-tinta">
                {ocupado ? <Carregando /> : <Check size={16} />} Aprovar <Tecla>A</Tecla>
              </button>
            )}
          </div>
        )}
      </div>
      {pin && (
        <PinModal
          onClose={() => setPin(false)}
          onOk={() => {
            setPin(false);
            emitir();
          }}
        />
      )}
    </>
  );
}

function useSugestao({ item, onResolvido, onAuthError }) {
  const [ocupado, setOcupado] = useState(false);
  const toast = useToast();
  const rodar = async (fazer, aviso) => {
    setOcupado(true);
    try {
      const r = await fazer();
      toast(aviso(r), 'success');
      onResolvido();
    } catch (err) {
      if (!onAuthError(err)) toast(err.message, 'error');
    } finally {
      setOcupado(false);
    }
  };
  return {
    ocupado,
    aceitar: (dados, aviso) => rodar(() => api.acceptSuggestion(item.sugestao.id, dados), aviso),
    descartar: () => rodar(() => api.dismissSuggestion(item.sugestao.id), () => 'Sugestão descartada.')
  };
}

// Conversa que virou pedido: os campos vêm da leitura da IA e podem ser corrigidos.
function PedidoNovo({ item, travado, onResolvido, onAuthError }) {
  const d = item.sugestao.data || {};
  const [form, setForm] = useState({
    customer_name: d.cliente || item.pessoa?.nome || '',
    product: d.produto || '',
    size: d.tamanho || '',
    value: d.valor || '',
    due_date: d.prazo || '',
    description: [d.descricao, d.quantidade ? `Quantidade: ${d.quantidade}` : ''].filter(Boolean).join('\n')
  });
  const { ocupado, aceitar, descartar } = useSugestao({ item, onResolvido, onAuthError });
  const campo = (k) => ({ value: form[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })), className: 'campo' });
  const parado = ocupado || travado;
  return (
    <>
      <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-7 py-6">
        <p className="max-w-2xl text-[17px] leading-relaxed text-brand-950">{item.sugestao.summary}</p>
        {item.sugestao.stage_label && <p className="mt-2"><span className="selo">{item.sugestao.stage_label}</span></p>}
        <div className="mt-6 grid sm:grid-cols-2 gap-x-3 gap-y-4 max-w-2xl">
          <label className="sm:col-span-2"><span className="rotulo">Cliente</span><input {...campo('customer_name')} /></label>
          <label>
            <span className="rotulo">Produto</span>
            <input list="fila-produtos" placeholder="Não identificado" {...campo('product')} />
            <datalist id="fila-produtos">{PRODUCTS.map((p) => <option key={p} value={p} />)}</datalist>
          </label>
          <label>
            <span className="rotulo">Tamanho em cm</span>
            <input list="fila-tamanhos" placeholder="Ex.: 14x20" {...campo('size')} />
            <datalist id="fila-tamanhos">{PLATE_SIZES.map((p) => <option key={p} value={p} />)}</datalist>
          </label>
          <label><span className="rotulo">Valor</span><input inputMode="decimal" placeholder="Ex.: 335,00" {...campo('value')} /></label>
          <label><span className="rotulo">Entrega</span><input type="date" {...campo('due_date')} /></label>
          <label className="sm:col-span-2"><span className="rotulo">Detalhes</span><textarea rows={3} {...campo('description')} className="campo resize-y" /></label>
        </div>
      </div>
      <div className="shrink-0 border-t border-black/5 px-5 sm:px-7 py-4 flex flex-wrap items-center gap-2">
        <button onClick={descartar} disabled={parado} className="btn btn-nu perigo mr-auto -ml-3">Não é pedido</button>
        <button
          data-atalho="a"
          onClick={() => aceitar(form, (r) => `Pedido ${r.order.order_number} criado${r.attached_files ? `, com ${r.attached_files} arquivo${r.attached_files > 1 ? 's' : ''}` : ''}.`)}
          disabled={parado || !form.customer_name.trim()}
          className="btn btn-tinta"
        >
          {ocupado ? <Carregando /> : <Check size={16} />} Criar pedido <Tecla>A</Tecla>
        </button>
      </div>
    </>
  );
}

function ArteAprovada({ item, travado, onResolvido, onAuthError }) {
  const s = item.sugestao;
  const { ocupado, aceitar, descartar } = useSugestao({ item, onResolvido, onAuthError });
  const parado = ocupado || travado;
  const pedido = item.pessoa?.pedido;
  return (
    <>
      <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-7 py-6">
        {s.data?.evidencia && <blockquote className="max-w-2xl text-[22px] leading-snug text-brand-950">“{s.data.evidencia}”</blockquote>}
        <p className="mt-3 max-w-2xl text-[13px] leading-relaxed text-slate-500">{s.summary}</p>
        {pedido && (
          <p className="mt-5 text-[13px] text-slate-500">
            Pedido {pedido.order_number}: {[pedido.product, pedido.size].filter(Boolean).join(' ') || pedido.customer_name}
          </p>
        )}
        {!s.order_id && <p className="mt-5 text-[13px] text-flame-600">Não achei o pedido desta conversa. Abra o quadro e mova por lá.</p>}
      </div>
      <div className="shrink-0 border-t border-black/5 px-5 sm:px-7 py-4 flex flex-wrap items-center gap-2">
        <button onClick={descartar} disabled={parado} className="btn btn-nu perigo mr-auto -ml-3">Não é aprovação</button>
        <button data-atalho="a" onClick={() => aceitar({}, (r) => `${r.order.order_number} foi para Em produção.`)} disabled={parado || !s.order_id} className="btn btn-tinta">
          {ocupado ? <Carregando /> : <Check size={16} />} Mandar para produção <Tecla>A</Tecla>
        </button>
      </div>
    </>
  );
}

// Arquivos que chegaram pelo WhatsApp de quem ainda não tem pedido aberto.
function Arquivos({ item, travado, onResolvido, onNovoPedido, onAuthError }) {
  const [pedidos, setPedidos] = useState([]);
  const [escolhido, setEscolhido] = useState(item.pessoa?.pedido?.id ? String(item.pessoa.pedido.id) : '');
  const [fora, setFora] = useState(() => new Set());
  const [ocupado, setOcupado] = useState(false);
  const toast = useToast();
  const vao = item.arquivos.filter((a) => !fora.has(a.id));

  useEffect(() => {
    let vivo = true;
    api
      .listOrders()
      .then((l) => vivo && setPedidos([...l].sort((a, b) => normalizar(a.customer_name).localeCompare(normalizar(b.customer_name)))))
      .catch((err) => onAuthError(err));
    return () => {
      vivo = false;
    };
  }, [onAuthError]);

  const terminar = (restam) => {
    if (restam > 0) atualizarPainel();
    else onResolvido();
  };
  const anexar = async () => {
    setOcupado(true);
    let ok = 0;
    try {
      for (const a of vao) {
        await api.attachInboxFile(a.id, Number(escolhido));
        ok += 1;
      }
      const numero = pedidos.find((o) => o.id === Number(escolhido))?.order_number || '';
      toast(`${ok === 1 ? 'Arquivo anexado' : `${ok} arquivos anexados`} ao pedido ${numero}.`, 'success');
    } catch (err) {
      if (!onAuthError(err)) toast(err.message, 'error');
    } finally {
      setOcupado(false);
      if (ok) terminar(item.arquivos.length - ok);
    }
  };
  const excluir = async (a) => {
    if (!(await confirmar(`Excluir "${a.name}"?\n\nEle sai também do Google Drive.`, { acao: 'Excluir', perigo: true }))) return;
    try {
      await api.deleteInboxFile(a.id);
      terminar(item.arquivos.length - 1);
    } catch (err) {
      if (!onAuthError(err)) toast(err.message, 'error');
    }
  };

  return (
    <>
      <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-7 py-6">
        <p className="max-w-xl text-[13px] leading-relaxed text-slate-500">Chegou pelo WhatsApp de um contato sem pedido aberto. Escolha para qual pedido vai.</p>
        <ul className="mt-4 max-w-2xl divide-y divide-black/5">
          {item.arquivos.map((a) => (
            <li key={a.id} className="flex items-center gap-1 py-1.5">
              <label className="flex-1 min-w-0 flex items-center gap-3 py-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!fora.has(a.id)}
                  onChange={() =>
                    setFora((s) => {
                      const n = new Set(s);
                      if (!n.delete(a.id)) n.add(a.id);
                      return n;
                    })
                  }
                  className="w-4 h-4 shrink-0 accent-brand-600"
                />
                <span className="min-w-0">
                  <span className="block text-[15px] text-brand-950 truncate">{a.name}</span>
                  <span className="block text-xs text-slate-500">{[tamanhoArquivo(a.size), hora(a.created_at)].filter(Boolean).join(' · ')}</span>
                </span>
              </label>
              {a.web_view_link && (
                <a href={a.web_view_link} target="_blank" rel="noopener noreferrer" title="Abrir no Drive" aria-label={`Abrir ${a.name} no Drive`} className="btn-icone"><ExternalLink size={16} /></a>
              )}
              <button onClick={() => excluir(a)} title="Excluir" aria-label={`Excluir ${a.name}`} className="btn-icone perigo"><Trash2 size={16} /></button>
            </li>
          ))}
        </ul>
      </div>
      <div className="shrink-0 border-t border-black/5 px-5 sm:px-7 py-4 flex flex-wrap items-center gap-2">
        <button onClick={onNovoPedido} disabled={travado} className="btn btn-nu -ml-3 mr-auto">Criar pedido novo</button>
        <select value={escolhido} onChange={(e) => setEscolhido(e.target.value)} aria-label="Pedido" className="campo !w-auto max-w-[16rem]">
          <option value="">Escolha o pedido</option>
          {pedidos.map((o) => (
            <option key={o.id} value={o.id}>{o.customer_name} ({o.order_number})</option>
          ))}
        </select>
        <button onClick={anexar} disabled={!escolhido || !vao.length || ocupado || travado} className="btn btn-tinta">
          {ocupado && <Carregando />} {vao.length > 1 ? `Anexar ${vao.length}` : 'Anexar'}
        </button>
      </div>
    </>
  );
}

function Detalhe({ item, onVoltar, onResolvido, onAuthError }) {
  const [abrir, setAbrir] = useState(null); // { pedido } | { modelo }
  // A fila anda sozinha: por um instante os botões do próximo item ficam parados, para um
  // clique duplo não aprovar também o que acabou de aparecer.
  const [travado, setTravado] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setTravado(false), 550);
    return () => clearTimeout(t);
  }, []);
  const { telefone, pedido, nome, teste } = item.pessoa || {};
  const conversa = useConversa(telefone, onAuthError);
  const comConversa = Boolean(conversa?.watched && conversa.messages?.length);
  const Corpo = item.mensagem ? DoHermes : item.tipo === 'arte_aprovada' ? ArteAprovada : item.tipo === 'novo_pedido' ? PedidoNovo : Arquivos;

  return (
    <div className="h-full min-h-0 flex flex-col">
      <header className="shrink-0 flex flex-wrap items-center gap-x-3 gap-y-2 px-5 sm:px-7 py-4 border-b border-black/5">
        <button onClick={onVoltar} className="btn-icone lg:hidden -ml-2.5" aria-label="Voltar para a fila"><ArrowLeft size={19} /></button>
        <div className="flex-1 min-w-[10rem]">
          <h2 className="text-xl leading-tight text-brand-950 truncate">{quem(item)} {teste && <span className="selo align-middle">Teste</span>}</h2>
          <p className="mt-0.5 text-xs text-slate-500 truncate">{[assunto(item), item.mensagem?.codigo, telefone && nome && formatPhoneBR(telefone), haQuanto(item.desde)].filter(Boolean).join(' · ')}</p>
        </div>
        {pedido && <button onClick={() => setAbrir({ pedido })} className="btn btn-claro btn-p">Pedido {pedido.order_number}</button>}
        {telefone && !teste && <button onClick={() => openWhatsApp(telefone)} className="btn btn-claro btn-p"><MessageCircle size={14} /> Abrir no WhatsApp</button>}
      </header>
      <div className={`flex-1 min-h-0 ${comConversa ? 'xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(18rem,23rem)]' : ''}`}>
        <div className="h-full min-h-0 flex flex-col">
          <Corpo
            item={item}
            travado={travado}
            onResolvido={onResolvido}
            onNovoPedido={() => setAbrir({ modelo: { customer_name: nome || '', phone: telefone || '' } })}
            onAuthError={onAuthError}
          />
        </div>
        {comConversa && (
          <aside className="hidden xl:flex min-h-0 flex-col border-l border-black/5" aria-label="Conversa no WhatsApp">
            <Transcricao conversa={conversa} />
          </aside>
        )}
      </div>
      {abrir && <PedidoEmJanela {...abrir} onFechar={() => setAbrir(null)} onAuthError={onAuthError} />}
    </div>
  );
}

export default function Fila({ item: idAberto, onAuthError }) {
  const { painel, falha, resolver } = usePainel();
  const [grupo, setGrupo] = useState('tudo');
  const estreita = useTelaEstreita();
  const fila = painel?.fila || [];
  const contas = useMemo(
    () => Object.fromEntries(GRUPOS_FILA.map((g) => [g.id, fila.filter((i) => !g.tipos || g.tipos.includes(i.tipo)).length])),
    [fila]
  );
  const ativo = contas[grupo] ? grupo : 'tudo';
  const tipos = GRUPOS_FILA.find((g) => g.id === ativo).tipos;
  const lista = fila.filter((i) => !tipos || tipos.includes(i.tipo));
  const aberto = fila.find((i) => i.id === idAberto) || (!idAberto && !estreita && lista[0]) || null;
  const sumiu = Boolean(idAberto && painel && !aberto);

  // Teclado: J e K andam na fila, A leva o foco ao botão principal (Enter confirma), C pede
  // correção e R escreve a resposta. A sozinho nunca aprova: a arte aprovada vai ao cliente.
  const andar = useRef(null);
  andar.current = (tecla) => {
    if (tecla === 'j' || tecla === 'k') {
      const i = lista.findIndex((x) => x.id === aberto?.id);
      const alvo = lista[i < 0 ? 0 : i + (tecla === 'j' ? 1 : -1)];
      if (alvo) irPara(`atendimento/fila/${alvo.id}`, { trocar: true });
      return Boolean(alvo);
    }
    const el = document.querySelector(tecla === 'r' ? '[data-detalhe] textarea' : `[data-detalhe] [data-atalho="${tecla}"]`);
    if (!el || el.disabled) return false;
    if (tecla === 'c') el.click();
    else el.focus();
    return true;
  };
  useEffect(() => {
    const f = (e) => {
      const tecla = e.key.toLowerCase();
      if (!'jkacr'.includes(tecla) || tecla.length !== 1 || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target.closest?.('input, textarea, select, [contenteditable]') || document.querySelector('[role="dialog"], [role="menu"], dialog[open]')) return;
      if (andar.current(tecla)) e.preventDefault();
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);
  useEffect(() => {
    if (aberto) document.querySelector(`[data-fila="${CSS.escape(aberto.id)}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [aberto?.id]);

  if (!painel) return <div className="cartao h-full"><Vazio titulo={falha ? 'Não consegui carregar a fila' : 'Carregando a fila…'}>{falha}</Vazio></div>;
  if (!fila.length) {
    return (
      <div className="cartao h-full flex items-center justify-center">
        <Vazio titulo="Fila zerada" acao={<button onClick={() => irPara('board')} className="btn btn-claro">Ir para os pedidos</button>}>
          Dúvidas de clientes, artes e notas para aprovar, pedidos lidos nas conversas e arquivos soltos aparecem aqui sozinhos.
        </Vazio>
      </div>
    );
  }

  const resolvido = (item) => {
    const i = lista.findIndex((x) => x.id === item.id);
    const proximo = lista[i + 1] || lista[i - 1];
    resolver(item.id);
    irPara(!estreita && proximo ? `atendimento/fila/${proximo.id}` : 'atendimento/fila', { trocar: true });
  };

  return (
    <div className="cartao h-full overflow-hidden lg:grid lg:grid-cols-[minmax(17rem,22rem)_minmax(0,1fr)]">
      <div className={`${aberto || sumiu ? 'hidden lg:flex' : 'flex'} h-full min-h-0 flex-col lg:border-r border-black/5`}>
        <div className="shrink-0 flex flex-wrap gap-0.5 px-3 pt-3 pb-2" role="group" aria-label="Filtrar a fila">
          {GRUPOS_FILA.filter((g) => contas[g.id] > 0).map((g) => (
            <button
              key={g.id}
              onClick={() => setGrupo(g.id)}
              aria-pressed={ativo === g.id}
              className={`btn btn-p shrink-0 ${ativo === g.id ? 'bg-brand-100 text-brand-950' : 'btn-nu'}`}
            >
              {g.label} <span className="tabular-nums opacity-60">{contas[g.id]}</span>
            </button>
          ))}
        </div>
        <ul className="flex-1 min-h-0 overflow-y-auto px-2 pb-3">
          {lista.map((item) => {
            const sel = aberto?.id === item.id;
            return (
              <li key={item.id}>
                <button
                  data-fila={item.id}
                  onClick={() => irPara(`atendimento/fila/${item.id}`, { trocar: !estreita })}
                  aria-current={sel ? 'true' : undefined}
                  className={`w-full rounded-2xl px-3.5 py-3 text-left transition-colors ${sel ? 'bg-brand-50' : 'hover:bg-black/[0.025]'}`}
                >
                  <span className="flex items-baseline gap-3">
                    <span className="flex-1 min-w-0 truncate text-[15px] font-bold text-brand-950">{quem(item)}</span>
                    <span className={`shrink-0 text-[11px] tabular-nums ${demorando(item) ? 'font-bold text-flame-600' : 'text-slate-500'}`}>{haQuanto(item.desde)}</span>
                  </span>
                  <span className="mt-0.5 block text-[13px] text-slate-600">{assunto(item)}</span>
                  <span className="mt-0.5 block truncate text-[13px] text-slate-500">{resumo(item)}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="hidden lg:flex shrink-0 items-center gap-1.5 border-t border-black/5 px-5 py-2.5 text-xs text-slate-500"><kbd className="tecla">J</kbd> <kbd className="tecla">K</kbd> andam na fila <span className="mx-1">·</span> <kbd className="tecla">?</kbd> todos os atalhos</p>
      </div>
      <div data-detalhe="" className={`${aberto || sumiu ? 'block' : 'hidden lg:block'} h-full min-h-0`}>
        {aberto ? (
          <Detalhe key={aberto.id} item={aberto} onVoltar={() => irPara('atendimento/fila')} onResolvido={() => resolvido(aberto)} onAuthError={onAuthError} />
        ) : sumiu ? (
          <div className="h-full flex items-center justify-center">
            <Vazio titulo="Este item já foi resolvido" acao={<button onClick={() => irPara('atendimento/fila', { trocar: true })} className="btn btn-claro">Ver o que falta</button>} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Archive, Copy, ExternalLink, FileText, LoaderCircle, MessageCircle, Paperclip, Printer, Receipt, RotateCcw, Trash2, X } from 'lucide-react';
import { api, getUser } from '../api';
import {
  CASE_COLORS,
  CASE_COLOR_DOT,
  PLATE_SIZES,
  PRODUCT_TYPES,
  PRODUCTS,
  CASE_PRODUCT,
  SIZED_PRODUCTS,
  COLUMNS,
  PAYMENT_STATUSES,
  addDaysISO,
  todayISO
} from '../constants';
import { podeMover } from '../acoesPedido';
import { confirmar } from '../confirmar';
import { imprimirFicha, resumoProduto, somaDiasUteis } from '../pedidos';
import { openWhatsApp } from '../whatsapp';
import { useToast } from './Toast';

const formatDateTime = (value) => {
  const d = new Date(value);
  return isNaN(d) ? value : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
};

const formatBytes = (bytes) => {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
};

const emptyForm = {
  customer_name: '',
  phone: '',
  description: '',
  product_type: 'Maquina',
  case_color: '',
  case_only: 0,
  size: '',
  product: '',
  value: '',
  due_date: '',
  pickup_time: '',
  payment_status: 'pendente'
};

const paraEnviar = (form) => ({
  customer_name: form.customer_name,
  phone: form.phone,
  description: form.description,
  // Estojo avulso não tem placa: o tipo de produção não se aplica.
  product_type: form.case_only ? null : form.product_type,
  case_color: form.case_color,
  product: form.product,
  case_only: form.product === CASE_PRODUCT ? 1 : 0,
  size: form.size,
  value: form.value,
  due_date: form.due_date,
  pickup_time: form.pickup_time,
  payment_status: form.payment_status || 'pendente'
});

// Só os campos que a pessoa mexeu: outro usuário (ou o bot) pode ter alterado o mesmo
// pedido enquanto este estava aberto, e salvar tudo desfaria a mudança dele.
const mudancas = (inicial, form) => {
  const antes = paraEnviar(inicial);
  return Object.fromEntries(Object.entries(paraEnviar(form)).filter(([k, v]) => (v || '') !== (antes[k] || '')));
};

const PRAZOS = [
  ['Hoje', () => todayISO()],
  ['Amanhã', () => addDaysISO(todayISO(), 1)],
  ['3 dias úteis', () => somaDiasUteis(todayISO(), 3)],
  ['5 dias úteis', () => somaDiasUteis(todayISO(), 5)]
];

// "Repetir" abre um pedido novo com os mesmos dados, sem data nem pagamento.
export default function OrderModal(props) {
  const [modelo, setModelo] = useState(null);
  if (!modelo) return <PedidoAberto {...props} onRepetir={setModelo} />;
  return <PedidoAberto key="copia" {...props} order={null} modelo={modelo} />;
}

function PedidoAberto({ order, modelo, onClose, onSaved, onMoved, onDeleted, onArchived, onAuthError, onRepetir }) {
  const isNew = !order;
  const toast = useToast();
  const [inicial] = useState(() => {
    const base = Object.fromEntries(Object.entries(order || modelo || {}).filter(([, v]) => v !== null && v !== undefined));
    return modelo ? { ...emptyForm, ...base, due_date: '', pickup_time: '', payment_status: 'pendente' } : { ...emptyForm, ...base };
  });
  const [form, setForm] = useState(inicial);
  const [status, setStatus] = useState(order?.status);
  const [movendo, setMovendo] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [messages, setMessages] = useState([]);
  const [clients, setClients] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);
  const uploadCategoryRef = useRef('arquivo');

  useEffect(() => {
    if (!order) return;
    api
      .getOrder(order.id)
      .then((full) => {
        setMessages(full.messages || []);
        setAttachments(full.attachments || []);
        setComments(full.comments || []);
      })
      .catch((err) => onAuthError(err));
  }, [order, onAuthError]);

  const postComment = async () => {
    const body = newComment.trim();
    if (!body) return;
    if (!getUser()) {
      setError('Escolha seu nome no menu antes de comentar.');
      return;
    }
    setPostingComment(true);
    setError('');
    try {
      const created = await api.addComment(order.id, body);
      setComments((prev) => [...prev, created]);
      setNewComment('');
    } catch (err) {
      if (!onAuthError(err)) setError(err.message);
    } finally {
      setPostingComment(false);
    }
  };

  const removeComment = async (id) => {
    try {
      await api.deleteComment(id);
      setComments((prev) => prev.filter((c) => c.id !== id));
    } catch (err) {
      if (!onAuthError(err)) setError(err.message);
    }
  };

  // Autocomplete de clientes ao criar pedido novo
  useEffect(() => {
    if (!isNew) return;
    api.listClients().then(setClients).catch(() => {});
  }, [isNew]);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  const setCustomerName = (e) => {
    const name = e.target.value;
    const match = clients.find((c) => c.name.toLowerCase() === name.trim().toLowerCase());
    setForm((f) => ({
      ...f,
      customer_name: name,
      // ao escolher um cliente conhecido, puxa o telefone dele
      phone: match && match.phone && !f.phone ? match.phone : f.phone
    }));
  };

  const alterado = Object.keys(mudancas(inicial, form)).length > 0 || Boolean(newComment.trim());
  const fechar = async () => {
    if (alterado && !(await confirmar('Fechar sem salvar?\n\nO que você digitou neste pedido se perde.', { acao: 'Fechar sem salvar', cancelar: 'Continuar editando', perigo: true }))) return;
    onClose();
  };

  // Esc fecha, Ctrl/⌘ + Enter salva. Sem lista de dependências: sempre a versão atual.
  useEffect(() => {
    const f = (e) => {
      if (e.key === 'Escape') fechar();
      else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !saving) save();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  });

  const mover = async (col) => {
    if (col.id === status || movendo) return;
    if (!(await podeMover(order, col))) return;
    setMovendo(col.id);
    setError('');
    try {
      const resultado = await api.moveOrder(order.id, col.id);
      setStatus(col.id);
      if (onMoved) onMoved(resultado);
      else toast(`Pedido ${order.order_number} movido para ${col.title}.`, 'success');
    } catch (err) {
      if (!onAuthError(err)) setError(err.message);
    } finally {
      setMovendo('');
    }
  };

  const save = async () => {
    if (!form.customer_name.trim()) {
      setError('Preencha o nome do cliente.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const saved = isNew ? await api.createOrder(paraEnviar(form)) : await api.updateOrder(order.id, mudancas(inicial, form));
      onSaved(saved, isNew);
    } catch (err) {
      if (!onAuthError(err)) setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!(await confirmar(`Excluir o pedido ${order.order_number}?\n\nNão dá para desfazer. Para só tirar do quadro, use Arquivar.`, { acao: 'Excluir', perigo: true }))) return;
    try {
      await api.deleteOrder(order.id);
      onDeleted(order);
    } catch (err) {
      if (!onAuthError(err)) setError(err.message);
    }
  };

  // arquiva ou restaura, dependendo do estado atual do pedido
  const toggleArchive = async () => {
    try {
      const updated = await api.archiveOrder(order.id, !order.archived);
      onArchived(updated);
    } catch (err) {
      if (!onAuthError(err)) setError(err.message);
    }
  };

  const resend = async () => {
    try {
      const { notification } = await api.notifyOrder(order.id, status);
      if (notification?.sent) {
        toast(`WhatsApp reenviado para o cliente do pedido ${order.order_number}.`, 'success');
      } else {
        toast(notification?.error || notification?.reason || 'Não foi possível enviar.', notification?.error ? 'error' : 'info', 7000);
      }
    } catch (err) {
      if (!onAuthError(err)) setError(err.message);
    }
  };

  const pickFile = (category) => {
    uploadCategoryRef.current = category;
    fileInputRef.current?.click();
  };

  const uploadFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const category = uploadCategoryRef.current;
    setUploading(true);
    setError('');
    try {
      const { uploadUrl } = await api.createUploadSession(order.id, {
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        category
      });
      // envia o arquivo direto do navegador para o Google Drive
      const up = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file
      });
      if (!up.ok) throw new Error(`Falha no envio para o Google Drive (${up.status}).`);
      const uploaded = await up.json();
      const attachment = await api.registerAttachment(order.id, uploaded.id, category);
      setAttachments((prev) => [attachment, ...prev]);
    } catch (err) {
      if (!onAuthError(err)) setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const hasInvoice = attachments.some((a) => a.category === 'nota_fiscal');

  const removeAttachment = async (attachment) => {
    if (!(await confirmar(`Excluir "${attachment.name}"?\n\nEle sai também do Google Drive.`, { acao: 'Excluir', perigo: true }))) return;
    try {
      await api.deleteAttachment(attachment.id);
      setAttachments((prev) => prev.filter((a) => a.id !== attachment.id));
    } catch (err) {
      if (!onAuthError(err)) setError(err.message);
    }
  };

  const opcoes = (lista, escolhida, onEscolher, rotulo) => (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={rotulo}>
      {lista.map((o) => (
        <button key={o} type="button" aria-pressed={escolhida === o} onClick={() => onEscolher(escolhida === o ? '' : o)} className="opcao">
          {CASE_COLOR_DOT[o] && <i className={`w-2.5 h-2.5 rounded-full ring-1 ring-black/25 ${CASE_COLOR_DOT[o]}`} />}
          {o === 'Maquina' ? 'Máquina' : o}
        </button>
      ))}
    </div>
  );

  // Pedidos antigos não têm produto: caem no comportamento anterior.
  const isCaseOnly = form.product ? form.product === CASE_PRODUCT : Boolean(form.case_only);
  const showSize = form.product ? SIZED_PRODUCTS.includes(form.product) : true;

  const campo = (nome, extra = {}) => ({ className: 'campo', value: form[nome] || '', onChange: set(nome), ...extra });
  const trocarProduto = (v) =>
    setForm((f) => ({
      ...f,
      product: v,
      case_only: v === CASE_PRODUCT ? 1 : 0,
      product_type: v === CASE_PRODUCT ? '' : f.product_type || 'Maquina',
      // produto sem medida não guarda tamanho
      size: !v || SIZED_PRODUCTS.includes(v) ? f.size : ''
    }));
  const semNota = status === 'entregue' && !hasInvoice;

  const formulario = (
    <div className="grid sm:grid-cols-2 gap-x-3 gap-y-5 content-start">
      <label>
        <span className="rotulo">Cliente</span>
        <input {...campo('customer_name', { onChange: isNew ? setCustomerName : set('customer_name') })} autoFocus={isNew && !modelo} placeholder="Nome da pessoa ou empresa" list={isNew ? 'clients-datalist' : undefined} />
        {isNew && <datalist id="clients-datalist">{clients.map((c) => <option key={c.id} value={c.name} />)}</datalist>}
      </label>
      <label>
        <span className="rotulo">WhatsApp</span>
        <input {...campo('phone')} inputMode="tel" placeholder="51 99999-9999" />
      </label>

      <label>
        <span className="rotulo">Entrega</span>
        <input type="date" {...campo('due_date')} />
      </label>
      <label>
        <span className="rotulo">Retirada a partir das</span>
        <input type="time" {...campo('pickup_time')} />
      </label>
      <div className="sm:col-span-2 -mt-3.5 flex flex-wrap gap-1" role="group" aria-label="Atalhos da data de entrega">
        {PRAZOS.map(([nome, data]) => (
          <button
            key={nome}
            type="button"
            title={nome.includes('úteis') ? 'Conta de segunda a sexta, sem descontar feriados' : undefined}
            aria-pressed={form.due_date === data()}
            onClick={() => setForm((f) => ({ ...f, due_date: data() }))}
            className="opcao opcao-p"
          >
            {nome}
          </button>
        ))}
      </div>

      <label>
        <span className="rotulo">Valor em R$</span>
        <input {...campo('value')} inputMode="decimal" placeholder="150,00" />
      </label>
      <div>
        <span className="rotulo">Pagamento</span>
        <div className="flex gap-1.5" role="group" aria-label="Pagamento">
          {PAYMENT_STATUSES.map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={(form.payment_status || 'pendente') === id} onClick={() => setForm((f) => ({ ...f, payment_status: id }))} className="opcao flex-1">{label}</button>
          ))}
        </div>
      </div>

      {/* "Estojo avulso" não tem placa: some o tipo de produção e o tamanho passa a ser
          o da placa que cabe dentro dele. */}
      <div className="sm:col-span-2">
        <span className="rotulo">Produto</span>
        {opcoes(PRODUCTS, form.product, trocarProduto, 'Produto')}
      </div>
      {showSize && (
        <div className="sm:col-span-2">
          <span className="rotulo">{isCaseOnly ? 'Tamanho da placa que cabe, em cm' : 'Tamanho da placa em cm'}</span>
          {opcoes(PLATE_SIZES, form.size, (v) => setForm((f) => ({ ...f, size: v })), 'Tamanho')}
        </div>
      )}
      <div>
        <span className="rotulo">{isCaseOnly ? 'Cor do estojo' : 'Estojo'}</span>
        {opcoes(CASE_COLORS, form.case_color, (v) => setForm((f) => ({ ...f, case_color: v })), 'Estojo')}
      </div>
      {!isCaseOnly && (
        <div>
          <span className="rotulo">Produção</span>
          {opcoes(PRODUCT_TYPES, form.product_type, (v) => setForm((f) => ({ ...f, product_type: v })), 'Produção')}
        </div>
      )}
      <label className="sm:col-span-2">
        <span className="rotulo">Detalhes</span>
        <textarea rows={4} {...campo('description')} className="campo resize-y leading-relaxed" placeholder="Texto da placa, quantidade, combinados com o cliente" />
      </label>
    </div>
  );

  const acompanhamento = !isNew && (
    <div className="grid gap-8 content-start">
      <section aria-labelledby="pedido-arquivos">
        <div className="flex items-center gap-1.5">
          <h3 id="pedido-arquivos" className="mr-auto text-[15px] font-bold text-brand-950">Arquivos</h3>
          {[['arquivo', 'Anexar', Paperclip], ['nota_fiscal', 'Nota fiscal', Receipt]].map(([categoria, nome, Icone]) => (
            <button key={categoria} type="button" onClick={() => pickFile(categoria)} disabled={uploading} className="btn btn-claro btn-p">
              {uploading && uploadCategoryRef.current === categoria ? <LoaderCircle size={13} className="animate-spin" /> : <Icone size={13} />} {nome}
            </button>
          ))}
          <input ref={fileInputRef} type="file" className="hidden" onChange={uploadFile} />
        </div>
        {semNota && <p className="mt-3 rounded-2xl bg-sun-100 px-4 py-3 text-[13px] text-yellow-800">Entregue sem nota fiscal anexada.</p>}
        {attachments.length === 0 ? (
          <p className="mt-2 text-[13px] text-slate-500">Nenhum arquivo. O que você anexar vai para a pasta do pedido no Google Drive.</p>
        ) : (
          <ul className="mt-2">
            {attachments.map((a) => (
              <li key={a.id} className="flex items-center gap-2.5 py-1">
                {a.category === 'nota_fiscal' ? <Receipt size={16} strokeWidth={1.6} className="shrink-0 text-yellow-700" /> : <FileText size={16} strokeWidth={1.6} className="shrink-0 text-slate-500" />}
                <span className="flex-1 min-w-0">
                  <span className="block truncate text-[13px] text-brand-950">{a.name}</span>
                  <span className="block text-xs text-slate-500">{[a.category === 'nota_fiscal' && 'Nota fiscal', formatBytes(a.size)].filter(Boolean).join(' · ')}</span>
                </span>
                {a.web_view_link && <a href={a.web_view_link} target="_blank" rel="noreferrer" title="Abrir no Google Drive" aria-label={`Abrir ${a.name} no Google Drive`} className="btn-icone"><ExternalLink size={15} /></a>}
                <button type="button" onClick={() => removeAttachment(a)} title="Excluir arquivo" aria-label={`Excluir ${a.name}`} className="btn-icone perigo -ml-2 -mr-2"><Trash2 size={15} /></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="pedido-equipe">
        <h3 id="pedido-equipe" className="text-[15px] font-bold text-brand-950">Recados da equipe</h3>
        {comments.length > 0 && (
          <ul className="mt-3 grid gap-3.5">
            {comments.map((c) => (
              <li key={c.id} className="group">
                <p className="flex items-center gap-2 text-xs text-slate-500">
                  <b className="text-brand-950">{c.author || 'Alguém'}</b> {formatDateTime(c.created_at)}
                  <button type="button" onClick={() => removeComment(c.id)} title="Excluir recado" aria-label="Excluir recado" className="ml-auto opacity-60 group-hover:opacity-100 hover:text-flame-600 transition-opacity"><Trash2 size={13} /></button>
                </p>
                <p className="mt-0.5 whitespace-pre-line text-[13px] leading-relaxed text-slate-700 [overflow-wrap:anywhere]">{c.body}</p>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex gap-1.5">
          <input
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey && postComment()}
            placeholder={getUser() ? `Escrever como ${getUser()}` : 'Escolha seu nome no menu para escrever'}
            aria-label="Novo recado"
            className="campo flex-1"
          />
          <button type="button" onClick={postComment} disabled={postingComment || !newComment.trim()} className="btn btn-claro">{postingComment ? <LoaderCircle size={15} className="animate-spin" /> : 'Enviar'}</button>
        </div>
      </section>

      <section aria-labelledby="pedido-whats">
        <h3 id="pedido-whats" className="text-[15px] font-bold text-brand-950">Avisos no WhatsApp</h3>
        {messages.length === 0 ? (
          <p className="mt-1.5 text-[13px] text-slate-500">Nenhum aviso enviado. Eles saem quando o pedido vai para Pronto ou Entregue.</p>
        ) : (
          <ul className="mt-3 grid gap-3.5">
            {messages.map((m) => (
              <li key={m.id}>
                <p className="flex items-center gap-2 text-xs text-slate-500">
                  <span className={`selo ${m.success ? 'verde' : 'vermelho'}`}>{m.success ? 'Enviado' : 'Falhou'}</span>
                  {COLUMNS.find((c) => c.id === m.status_trigger)?.title || m.status_trigger}
                  <span className="ml-auto">{formatDateTime(m.created_at)}</span>
                </p>
                <p className={`mt-1 text-[13px] leading-relaxed ${m.success ? 'text-slate-600 line-clamp-2 whitespace-pre-line' : 'text-flame-600'}`}>{m.success ? m.body : m.error}</p>
              </li>
            ))}
          </ul>
        )}
        {(status === 'pronto' || status === 'entregue') && <button type="button" onClick={resend} className="btn btn-claro btn-p mt-3">Reenviar o aviso desta etapa</button>}
      </section>

      {(order.created_by || order.updated_by) && (
        <p className="text-xs text-slate-500">
          {[order.created_by && `Criado por ${order.created_by}`, order.updated_by && order.updated_by !== order.created_by && `alterado por ${order.updated_by}`].filter(Boolean).join(', ')}
        </p>
      )}
    </div>
  );

  return createPortal(
    <div className="fixed inset-0 bg-brand-950/60 z-40 flex items-end sm:items-center justify-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && fechar()}>
      <div
        role="dialog"
        data-janela-pedido=""
        aria-modal="true"
        aria-label={isNew ? 'Novo pedido' : `Pedido ${order.order_number}`}
        className={`bg-white rounded-t-[1.75rem] sm:rounded-[1.75rem] shadow-2xl w-full ${isNew ? 'max-w-2xl' : 'max-w-5xl'} h-[96dvh] ${isNew ? 'sm:h-auto' : 'sm:h-[92dvh]'} sm:max-h-[92dvh] flex flex-col overflow-hidden animate-fade-up`}
      >
        <header className="shrink-0 px-5 sm:px-7 pt-4 sm:pt-5 pb-4 flex flex-wrap items-center gap-x-2 gap-y-3">
          <div className="flex-1 min-w-0">
            <h2 className="text-[22px] leading-tight text-brand-950 truncate">{isNew ? 'Novo pedido' : form.customer_name || order.customer_name}</h2>
            <p className="mt-0.5 text-[13px] text-slate-500 truncate">
              {isNew ? (modelo?.order_number ? `Cópia do ${modelo.order_number}, sem data nem pagamento` : modelo ? 'Dados do contato já preenchidos' : 'Entra em Novo no quadro') : [order.order_number, resumoProduto(form), Boolean(order.archived) && 'arquivado'].filter(Boolean).join(' · ')}
            </p>
          </div>
          {!isNew && order.pickup_code && (
            <button
              type="button"
              onClick={() => navigator.clipboard?.writeText(order.pickup_code).then(() => toast(`Código de retirada ${order.pickup_code} copiado.`, 'success', 2500))}
              title="Código de retirada. Clique para copiar"
              className="btn btn-claro btn-p hidden sm:inline-flex"
            >
              Retirada <span className="font-mono">{order.pickup_code}</span>
            </button>
          )}
          {!isNew && form.phone && <button type="button" onClick={() => openWhatsApp(form.phone)} className="btn btn-claro btn-p"><MessageCircle size={14} /> WhatsApp</button>}
          <button type="button" onClick={fechar} aria-label="Fechar" className="btn-icone -mr-2.5"><X size={19} /></button>
          {!isNew && !order.archived && (
            <div className="w-full grid grid-cols-4 gap-1 rounded-full bg-slate-100 p-1" role="group" aria-label="Etapa do pedido">
              {COLUMNS.map((col) => (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => mover(col)}
                  aria-pressed={status === col.id}
                  disabled={Boolean(movendo)}
                  className={`min-h-9 rounded-full px-1 text-[13px] flex items-center justify-center gap-2 transition-colors ${status === col.id ? 'bg-white text-brand-950 font-bold shadow-sm' : 'text-slate-600 hover:text-brand-950'}`}
                >
                  {movendo === col.id ? <LoaderCircle size={13} className="animate-spin" /> : <i className={`hidden sm:block w-2 h-2 rounded-full ${col.color}`} />}
                  <span className="truncate">{col.id === 'producao' ? <><span className="sm:hidden">Produção</span><span className="hidden sm:inline">{col.title}</span></> : col.title}</span>
                </button>
              ))}
            </div>
          )}
        </header>

        <div className={`flex-1 min-h-0 overflow-y-auto border-t border-black/5 ${isNew ? '' : 'lg:overflow-hidden lg:grid lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]'}`}>
          <div className="px-5 sm:px-7 py-6 lg:overflow-y-auto">{formulario}</div>
          {!isNew && <div className="px-5 sm:px-7 py-6 bg-slate-50 lg:overflow-y-auto lg:border-l border-black/5">{acompanhamento}</div>}
        </div>

        {error && <p role="alert" className="shrink-0 bg-flame-50 px-5 sm:px-7 py-2.5 text-[13px] text-flame-700">{error}</p>}
        <footer className="shrink-0 px-4 sm:px-6 py-3 border-t border-black/5 flex items-center gap-0.5">
          {!isNew &&
            [
              [Printer, 'Imprimir ficha', () => imprimirFicha({ ...order, ...form })],
              [
                Copy,
                'Repetir',
                async () => {
                  if (alterado && !(await confirmar('Repetir sem salvar?\n\nO que você digitou neste pedido se perde.', { acao: 'Repetir', cancelar: 'Voltar' }))) return;
                  onRepetir({ ...order });
                }
              ],
              [order.archived ? RotateCcw : Archive, order.archived ? 'Voltar ao quadro' : 'Arquivar', toggleArchive],
              [Trash2, 'Excluir', remove, 'perigo']
            ].map(([Icone, nome, fazer, classe = '']) => (
              <button key={nome} type="button" onClick={fazer} title={nome} aria-label={nome} className={`btn btn-nu ${classe} !px-2.5 sm:!px-3`}>
                <Icone size={16} strokeWidth={1.7} /> <span className="hidden md:inline">{nome}</span>
              </button>
            ))}
          <span className="ml-auto" />
          <button type="button" onClick={fechar} className="btn btn-nu hidden sm:inline-flex">Cancelar</button>
          <button type="button" onClick={save} disabled={saving} className="btn btn-tinta">
            {saving && <LoaderCircle size={15} className="animate-spin" />} {isNew ? 'Criar pedido' : 'Salvar'}
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
}

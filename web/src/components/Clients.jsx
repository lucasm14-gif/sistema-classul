import React, { useCallback, useEffect, useState } from 'react';
import { LoaderCircle, MessageCircle, Plus, Search, Trash2, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { api } from '../api';
import { confirmar } from '../confirmar';
import { COLUMNS, formatBRL, formatDateBR, parseBRL } from '../constants';
import { normalizar, resumoProduto } from '../pedidos';
import { Abertura, formatPhoneBR, Vazio } from '../ui';
import { openWhatsApp } from '../whatsapp';
import PedidoEmJanela from './PedidoEmJanela';
import { useToast } from './Toast';

const vazio = { name: '', phone: '', email: '', company: '', notes: '' };
const CAMPOS = [
  ['name', 'Nome', 'Nome do cliente'],
  ['phone', 'WhatsApp', '(51) 99999-9999'],
  ['email', 'E-mail', 'cliente@email.com'],
  ['company', 'Empresa', 'Nome da empresa']
];
const enviar = (f) => Object.fromEntries(Object.keys(vazio).map((k) => [k, f[k] || '']));
const reais = (n) => formatBRL(n.toFixed(2).replace('.', ','));

export function ClientModal({ client, onClose, onSaved, onDeleted, onAuthError }) {
  const isNew = !client;
  const [inicial] = useState(() => enviar(client || vazio));
  const [form, setForm] = useState(inicial);
  const [orders, setOrders] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [pedido, setPedido] = useState(null); // { pedido } | { modelo }
  const mudou = Object.keys(vazio).some((k) => form[k] !== inicial[k]);

  const reloadOrders = useCallback(() => {
    if (!client) return;
    api
      .getClient(client.id)
      .then((full) => setOrders(full.orders || []))
      .catch((err) => {
        if (!onAuthError(err)) setError(err.message);
      });
  }, [client, onAuthError]);

  useEffect(() => {
    reloadOrders();
  }, [reloadOrders]);

  const fechar = async () => {
    if (mudou && !(await confirmar('Fechar sem salvar?\n\nO que você mudou neste cliente se perde.', { acao: 'Fechar sem salvar', cancelar: 'Voltar', perigo: true }))) return;
    onClose();
  };

  // Esc fecha esta janela, menos quando há um pedido aberto por cima.
  useEffect(() => {
    const tecla = (e) => e.key === 'Escape' && !pedido && fechar();
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  });

  const save = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Preencha o nome do cliente.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const saved = isNew ? await api.createClient(form) : await api.updateClient(client.id, form);
      onSaved(saved, isNew);
    } catch (err) {
      if (!onAuthError(err)) setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!(await confirmar(`Excluir "${client.name}"?\n\nOs pedidos não são apagados, só deixam de estar ligados a este cliente.`, { acao: 'Excluir', perigo: true }))) return;
    try {
      await api.deleteClient(client.id);
      onDeleted(client);
    } catch (err) {
      if (!onAuthError(err)) setError(err.message);
    }
  };

  const total = (orders || []).reduce((sum, o) => sum + parseBRL(o.value), 0);

  return createPortal(
    <div className="fixed inset-0 bg-black/55 z-40 flex items-center justify-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && fechar()}>
      <form
        onSubmit={save}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cliente-titulo"
        className="bg-white sm:rounded-[1.75rem] shadow-2xl w-full max-w-2xl h-full sm:h-auto sm:max-h-[92vh] flex flex-col overflow-hidden animate-fade-up"
      >
        <header className="px-5 sm:px-7 py-4 flex items-center gap-2 border-b border-black/5">
          <div className="mr-auto min-w-0">
            <h2 id="cliente-titulo" className="text-xl font-medium tracking-tight text-brand-950 truncate">{isNew ? 'Novo cliente' : form.name || 'Sem nome'}</h2>
            {orders?.length > 0 && (
              <p className="text-[13px] text-slate-500">
                {orders.length} pedido{orders.length > 1 ? 's' : ''}
                {total > 0 && `, ${reais(total)} no total`}
              </p>
            )}
          </div>
          {!isNew && form.phone && (
            <button type="button" onClick={() => openWhatsApp(form.phone)} title="Abrir no WhatsApp" aria-label="Abrir no WhatsApp" className="btn-icone"><MessageCircle size={18} /></button>
          )}
          <button type="button" onClick={fechar} aria-label="Fechar" className="btn-icone"><X size={19} /></button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-5 grid sm:grid-cols-2 gap-4 content-start">
          {CAMPOS.map(([id, nome, dica]) => (
            <label key={id}>
              <span className="rotulo">{nome}</span>
              <input className="campo" value={form[id]} onChange={(e) => setForm((f) => ({ ...f, [id]: e.target.value }))} placeholder={dica} autoFocus={isNew && id === 'name'} inputMode={id === 'phone' ? 'tel' : undefined} />
            </label>
          ))}
          <label className="sm:col-span-2">
            <span className="rotulo">Observações</span>
            <textarea className="campo h-20 resize-none" value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Preferências, endereço, detalhes de entrega" />
          </label>

          {!isNew && (
            <section className="sm:col-span-2 mt-2" aria-label="Pedidos do cliente">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-[15px] font-bold text-brand-950">Pedidos</h3>
                <button type="button" onClick={() => setPedido({ modelo: { customer_name: form.name, phone: form.phone } })} className="btn btn-claro btn-p"><Plus size={14} /> Novo pedido</button>
              </div>
              {!orders ? (
                <p className="text-[13px] text-slate-500">Carregando…</p>
              ) : orders.length === 0 ? (
                <p className="text-[13px] text-slate-500">Nenhum pedido ainda. Pedidos com o telefone deste cliente entram aqui sozinhos.</p>
              ) : (
                <ul className="divide-y divide-black/5 border-y border-black/5">
                  {orders.map((o) => (
                    <li key={o.id}>
                      <button type="button" onClick={() => setPedido({ pedido: o })} className="w-full min-h-14 py-2 flex items-center gap-3 text-left text-[13px] hover:bg-black/[0.025] transition-colors">
                        <span className="flex-1 min-w-0">
                          <span className="block truncate text-brand-950">{resumoProduto(o) || o.description || 'Sem descrição'}</span>
                          <span className="text-xs text-slate-500">{[o.order_number, o.due_date && formatDateBR(o.due_date)].filter(Boolean).join(' · ')}</span>
                        </span>
                        {o.value && <span className="tabular-nums text-slate-600">{formatBRL(o.value)}</span>}
                        <span className={`selo ${o.status === 'pronto' ? 'verde' : ''}`}>{o.archived ? 'Arquivado' : COLUMNS.find((c) => c.id === o.status)?.title || o.status}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>

        <footer className="px-5 sm:px-7 py-3.5 border-t border-black/5 flex items-center gap-2">
          {!isNew && <button type="button" onClick={remove} title="Excluir cliente" aria-label="Excluir cliente" className="btn-icone perigo -ml-2"><Trash2 size={17} /></button>}
          {error && <p role="alert" className="text-[13px] text-flame-600">{error}</p>}
          <span className="ml-auto flex gap-1">
            <button type="button" onClick={fechar} className="btn btn-nu">{mudou ? 'Cancelar' : 'Fechar'}</button>
            <button disabled={saving || !mudou} className="btn btn-tinta">{saving && <LoaderCircle size={15} className="animate-spin" />} {isNew ? 'Criar cliente' : 'Salvar'}</button>
          </span>
        </footer>
      </form>

      {pedido && <PedidoEmJanela {...pedido} onFechar={() => setPedido(null)} onMudou={reloadOrders} onAuthError={onAuthError} />}
    </div>,
    document.body
  );
}

export default function Clients({ onAuthError }) {
  const [clients, setClients] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null); // null | 'new' | client
  const toast = useToast();

  const load = useCallback(async () => {
    try {
      setClients(await api.listClients());
    } catch (err) {
      if (!onAuthError(err)) toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [onAuthError, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const term = normalizar(search);
  const filtered = term
    ? clients.filter(
        (c) =>
          normalizar(c.name).includes(term) ||
          (c.phone || '').includes(term.replace(/\D/g, '') || ' ') ||
          normalizar(c.company).includes(term)
      )
    : clients;

  return (
    <div className="px-3 md:px-6 pb-8 max-w-5xl">
      <Abertura acoes={<button onClick={() => setModal('new')} className="btn btn-tinta"><Plus size={16} /> Novo cliente</button>}>
        Cada pedido novo já cria o cliente. Aqui você corrige os dados e vê o que cada um pediu.
      </Abertura>

      <label className="relative block mb-4">
        <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nome, telefone ou empresa" aria-label="Buscar cliente" className="campo !rounded-full !pl-10" />
      </label>

      <div className="cartao overflow-hidden">
        {loading ? (
          <p className="px-6 py-14 text-center text-[13px] text-slate-500">Carregando…</p>
        ) : filtered.length === 0 ? (
          clients.length === 0 ? (
            <Vazio titulo="Nenhum cliente ainda">Eles aparecem sozinhos quando você cria pedidos.</Vazio>
          ) : (
            <Vazio titulo="Ninguém com esse nome">Confira a grafia ou busque pelo telefone.</Vazio>
          )
        ) : (
          <ul className="divide-y divide-black/5">
            {filtered.map((c) => (
              <li key={c.id} className="flex items-center gap-1 pr-3 hover:bg-black/[0.025] transition-colors">
                <button onClick={() => setModal(c)} className="flex-1 min-w-0 min-h-16 pl-5 py-2.5 flex items-center gap-4 text-left">
                  <span className="flex-1 min-w-0">
                    <span className="block truncate text-sm font-bold text-brand-950">{c.name}</span>
                    <span className="block truncate text-[13px] text-slate-500">{[c.company, formatPhoneBR(c.phone)].filter(Boolean).join(' · ') || 'Sem telefone'}</span>
                  </span>
                  <span className="shrink-0 text-[13px] text-slate-500 tabular-nums">{c.orders_count ? `${c.orders_count} pedido${c.orders_count > 1 ? 's' : ''}` : 'sem pedidos'}</span>
                </button>
                {c.phone ? <button onClick={() => openWhatsApp(c.phone)} title="Abrir no WhatsApp" aria-label={`Abrir ${c.name} no WhatsApp`} className="btn-icone"><MessageCircle size={17} /></button> : <span className="w-10" />}
              </li>
            ))}
          </ul>
        )}
      </div>

      {modal && (
        <ClientModal
          client={modal === 'new' ? null : modal}
          onClose={() => {
            setModal(null);
            load();
          }}
          onAuthError={onAuthError}
          onSaved={(saved, isNew) => {
            setModal(null);
            load();
            toast(isNew ? `${saved.name} entrou nos clientes.` : 'Cliente atualizado.', 'success');
          }}
          onDeleted={(client) => {
            setModal(null);
            setClients((prev) => prev.filter((c) => c.id !== client.id));
            toast(`${client.name} saiu dos clientes.`, 'info');
          }}
        />
      )}
    </div>
  );
}

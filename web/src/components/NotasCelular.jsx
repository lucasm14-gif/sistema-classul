import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle, ArrowLeft, Ban, Building2, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Clock, Download,
  FileText, House, LoaderCircle, LogOut, Menu, MessageCircle, Minus, Package, PenLine, Plus, RefreshCw, RotateCcw,
  Search, Send, Settings2, Share2, Trash2, TrendingUp, TrendingDown, Users, X
} from 'lucide-react';
import { nfeApi, faturamentoApi, envioIncerto } from '../api';
import { buscarProdutos } from '../productSearch';
import { Rolagem } from './interativos';
import {
  Badge, ClienteForm, Clientes, Configurar, Explicacao, NotaModal, PinScreen, ProdutoForm, Produtos,
  abrirBlob, brl, digits, fmtData, fmtDoc, guardarRascunho, lerRascunho, num, useAcessoNotas
} from './Notas';

// Notas fiscais no celular: só notas e faturamento, pensado para o polegar.
// Usa a mesma API e os mesmos formulários da aba do computador (Notas.jsx).

const botao = 'w-full min-h-14 rounded-2xl font-bold text-base flex items-center justify-center gap-2.5 px-4 transition-transform active:scale-[0.98] disabled:opacity-40';
const primario = `${botao} bg-brand-600 text-white`;
const secundario = `${botao} bg-white border border-black/10 text-brand-950`;
const cartao = 'bg-white rounded-3xl border border-black/5 shadow-sm';
const campo = 'w-full min-h-14 rounded-2xl border-2 border-slate-200 bg-white px-4 text-base font-medium outline-none focus:border-brand-500';
const rotulo = 'block text-[13px] font-bold text-slate-500 mb-1.5';

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const hoje = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const nomeMes = (ym) => MESES[Number(ym.slice(5, 7)) - 1];
const maiuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const somaMes = (ym, n) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
const fimDoMes = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
const valorTela = (v) => (Number(v) ? Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 10 }) : '');

function Girando({ size = 20 }) {
  return <LoaderCircle size={size} className="animate-spin shrink-0" />;
}

// Abre a folha de compartilhar do celular; sem suporte, baixa o arquivo.
async function compartilhar(blob, nome) {
  const arquivo = new File([blob], nome, { type: blob.type || 'application/octet-stream' });
  if (navigator.canShare?.({ files: [arquivo] })) {
    try {
      await navigator.share({ files: [arquivo] });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }
  abrirBlob(blob, nome);
}

// Tela por cima de tudo (nova nota, nota aberta, escolher produto…).
function Folha({ titulo, sub, onVoltar, fechar, children, rodape, progresso, z = 'z-20' }) {
  return createPortal(
    <div className={`notas-cel fixed inset-0 ${z} flex flex-col bg-[var(--page)]`}>
      <header className="shrink-0 pt-[env(safe-area-inset-top)]">
        <div className="flex items-center gap-1 px-2 h-14">
          <button onClick={onVoltar} aria-label={fechar ? 'Fechar' : 'Voltar'} className="w-12 h-12 flex items-center justify-center rounded-full text-brand-950 active:bg-black/5">
            {fechar ? <X size={24} /> : <ArrowLeft size={24} />}
          </button>
          <div className="min-w-0">
            <h1 className="text-lg font-extrabold text-brand-950 truncate leading-tight">{titulo}</h1>
            {sub && <p className="text-xs font-semibold text-slate-500 truncate">{sub}</p>}
          </div>
        </div>
        {progresso && (
          <div className="flex gap-1.5 px-4 pb-1" role="progressbar" aria-valuemin={1} aria-valuemax={3} aria-valuenow={progresso}>
            {[1, 2, 3].map((p) => (
              <span key={p} className={`h-1.5 flex-1 rounded-full ${p <= progresso ? 'bg-brand-600' : 'bg-black/10'}`} />
            ))}
          </div>
        )}
      </header>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4">{children}</div>
      {rodape && <footer className="shrink-0 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] bg-white border-t border-black/5">{rodape}</footer>}
    </div>,
    document.body
  );
}

function BuscaGrande({ value, onChange, placeholder, autoFocus }) {
  return (
    <div className="relative">
      <Search size={20} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
      <input
        className={`${campo} pl-12 pr-12`} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        autoFocus={autoFocus} autoComplete="off" autoCorrect="off" enterKeyHint="search" aria-label={placeholder}
      />
      {value && (
        <button onClick={() => onChange('')} aria-label="Limpar busca" className="absolute right-1 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center text-slate-400">
          <X size={20} />
        </button>
      )}
    </div>
  );
}

// Dinheiro como nos aplicativos de banco: digita só os números, os centavos entram sozinhos.
function Dinheiro({ value, onChange, falta, ...resto }) {
  return (
    <div className={`flex items-center rounded-2xl border-2 bg-white min-h-14 px-3 focus-within:border-brand-500 ${falta ? 'border-flame-400' : 'border-slate-200'}`}>
      <span className="text-sm font-bold text-slate-400 mr-1.5">R$</span>
      <input
        {...resto} className="w-full min-w-0 bg-transparent outline-none text-base font-bold !shadow-none !border-0" inputMode="numeric" value={value} placeholder="0,00"
        onFocus={(e) => e.target.setSelectionRange(99, 99)}
        onChange={(e) => {
          const c = Number(digits(e.target.value).slice(0, 11));
          onChange(c ? (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '');
        }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ Nova nota */

function EscolherCliente({ atual, onEscolher, onNovo, onError }) {
  const [busca, setBusca] = useState('');
  const [lista, setLista] = useState(null);
  const [recentes, setRecentes] = useState([]);
  const pedido = useRef(0);

  // Quem comprou por último aparece primeiro: quase sempre é só tocar.
  useEffect(() => {
    nfeApi
      .notas({ limit: 40 })
      .then((notas) => {
        const vistos = new Map();
        for (const n of notas) if (n.cliente_doc && !vistos.has(n.cliente_doc)) vistos.set(n.cliente_doc, n);
        setRecentes([...vistos.values()].slice(0, 8));
      })
      .catch((e) => onError(e.message, e));
  }, [onError]);

  useEffect(() => {
    const meu = ++pedido.current;
    if (!busca.trim()) {
      setLista(null);
      return undefined;
    }
    const t = setTimeout(
      () =>
        nfeApi
          .clientes(busca)
          .then((l) => {
            if (meu !== pedido.current) return;
            setLista(l);
            // CNPJ completo que ainda não é cliente: já abre o cadastro, que se preenche pela Receita.
            if (!l.length && /^[\d./\s-]+$/.test(busca) && digits(busca).length === 14) onNovo({ documento: digits(busca) });
          })
          .catch((e) => onError(e.message, e)),
      250
    );
    return () => clearTimeout(t);
  }, [busca, onError, onNovo]);

  const abrirRecente = async (n) => {
    try {
      const l = await nfeApi.clientes(n.cliente_doc);
      const c = l.find((x) => digits(x.documento) === digits(n.cliente_doc));
      if (c) onEscolher(c);
      else onNovo({ documento: n.cliente_doc });
    } catch (e) {
      onError(e.message, e);
    }
  };

  const linha = 'w-full text-left px-4 py-3.5 flex items-center gap-3 active:bg-black/5';
  return (
    <div className="space-y-4">
      <BuscaGrande value={busca} onChange={setBusca} placeholder="Nome, CNPJ ou CPF" />
      {!busca.trim() ? (
        <>
          {atual && (
            <button className={`${cartao} ${linha} !border-2 !border-brand-600`} onClick={() => onEscolher(atual)}>
              <Check size={22} className="shrink-0 text-brand-950" />
              <span className="flex-1 min-w-0">
                <span className="block text-[13px] text-slate-500">Continuar com</span>
                <span className="block font-bold text-brand-950 truncate">{atual.nome}</span>
              </span>
              <ChevronRight size={20} className="text-slate-300 shrink-0" />
            </button>
          )}
          <button className={secundario} onClick={() => onNovo(null)}>
            <Plus size={20} /> Cliente novo
          </button>
          {recentes.length > 0 && (
            <section>
              <h2 className={rotulo}>Compraram por último</h2>
              <div className={`${cartao} divide-y divide-black/5 overflow-hidden`}>
                {recentes.map((n) => (
                  <button key={n.cliente_doc} className={linha} onClick={() => abrirRecente(n)}>
                    <span className="flex-1 min-w-0">
                      <span className="block font-bold text-brand-950 truncate">{n.cliente_nome}</span>
                      <span className="block text-[13px] text-slate-500">{fmtDoc(n.cliente_doc)}</span>
                    </span>
                    <ChevronRight size={20} className="text-slate-300 shrink-0" />
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      ) : !lista ? (
        <div className="py-8 flex justify-center text-slate-400"><Girando /></div>
      ) : (
        <div className={`${cartao} divide-y divide-black/5 overflow-hidden`}>
          {lista.slice(0, 30).map((c) => (
            <button key={c.id} className={linha} onClick={() => onEscolher(c)}>
              <span className="flex-1 min-w-0">
                <span className="block font-bold text-brand-950 truncate">{c.nome}</span>
                {c.nome_fantasia && <span className="block text-[13px] font-semibold text-slate-600 truncate">{c.nome_fantasia}</span>}
                <span className="block text-[13px] text-slate-500">{fmtDoc(c.documento)} · {c.municipio} - {c.uf}</span>
              </span>
              <ChevronRight size={20} className="text-slate-300 shrink-0" />
            </button>
          ))}
          <button className={`${linha} font-bold text-brand-950`} onClick={() => onNovo(digits(busca).length >= 11 ? { documento: digits(busca) } : { nome: busca })}>
            <Plus size={20} /> <span className="flex-1 min-w-0 truncate">Cadastrar {digits(busca).length >= 11 ? fmtDoc(busca) : `“${busca}”`}</span>
          </button>
        </div>
      )}
    </div>
  );
}

function EscolherProduto({ produtos, onEscolher, onNovo, autoFocus }) {
  const [busca, setBusca] = useState('');
  // Sem busca, os que mais saem primeiro.
  const lista = useMemo(
    () => (busca.trim() ? buscarProdutos(produtos, busca, 40) : [...produtos].sort((a, b) => (b.uso || 0) - (a.uso || 0)).slice(0, 20)),
    [produtos, busca]
  );
  return (
    <div className="space-y-4">
      <BuscaGrande value={busca} onChange={setBusca} placeholder="Buscar produto" autoFocus={autoFocus} />
      <div className={`${cartao} divide-y divide-black/5 overflow-hidden`}>
        {lista.map((p) => (
          <button key={p.id} className="w-full text-left px-4 py-3.5 flex items-center gap-3 active:bg-black/5" onClick={() => onEscolher(p)}>
            <span className="flex-1 min-w-0">
              <span className="block font-bold text-brand-950 leading-snug">{p.descricao}</span>
              <span className="block text-[13px] text-slate-500">{p.valor ? brl(p.valor) : 'sem preço'}</span>
            </span>
            <Plus size={22} className="text-slate-400 shrink-0" />
          </button>
        ))}
        <button className="w-full text-left px-4 py-3.5 flex items-center gap-3 font-bold text-brand-950 active:bg-black/5" onClick={() => onNovo(busca)}>
          <Plus size={20} className="shrink-0" /> {busca.trim() ? `Cadastrar “${busca}”` : 'Cadastrar produto novo'}
        </button>
      </div>
    </div>
  );
}

function ItemCartao({ item, onMudar, onTirar }) {
  const [mais, setMais] = useState(Boolean(item.info_adicional || num(item.desconto)));
  const qtd = num(item.quantidade);
  return (
    <div className={`${cartao} p-4`}>
      <div className="flex items-start gap-2">
        <p className="flex-1 min-w-0 font-bold text-brand-950 leading-snug">{item.descricao}</p>
        <button onClick={onTirar} aria-label={`Tirar ${item.descricao}`} className="w-11 h-11 -mt-2 -mr-2 shrink-0 flex items-center justify-center rounded-full text-slate-400 active:bg-black/5">
          <Trash2 size={19} />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3 mt-2">
        <div>
          <span className={rotulo}>Quantidade</span>
          <div className="flex items-center rounded-2xl border-2 border-slate-200 bg-white min-h-14">
            <button aria-label="Diminuir" className="w-11 h-12 shrink-0 flex items-center justify-center text-slate-500 disabled:opacity-30" disabled={qtd <= 1} onClick={() => onMudar({ quantidade: qtd - 1 })}>
              <Minus size={18} />
            </button>
            <input
              className="w-full min-w-0 text-center text-base font-bold bg-transparent outline-none !shadow-none !border-0" inputMode="decimal" aria-label="Quantidade"
              value={String(item.quantidade).replace('.', ',')} onFocus={(e) => e.target.select()} onChange={(e) => onMudar({ quantidade: e.target.value.replace(/[^\d,.]/g, '').replace('.', ',') })}
            />
            <button aria-label="Aumentar" className="w-11 h-12 shrink-0 flex items-center justify-center text-slate-500" onClick={() => onMudar({ quantidade: qtd + 1 })}>
              <Plus size={18} />
            </button>
          </div>
        </div>
        <div>
          <span className={rotulo}>Preço de cada</span>
          <Dinheiro aria-label="Preço de cada" value={item.valor_unitario} falta={!(num(item.valor_unitario) > 0)} onChange={(v) => onMudar({ valor_unitario: v })} />
        </div>
      </div>
      {mais && (
        <div className="space-y-3 mt-3">
          <div>
            <span className={rotulo}>Desconto neste item</span>
            <Dinheiro aria-label="Desconto" value={item.desconto} onChange={(v) => onMudar({ desconto: v })} />
          </div>
          <div>
            <span className={rotulo}>Detalhe do item na nota</span>
            <input className={campo} value={item.info_adicional || ''} onChange={(e) => onMudar({ info_adicional: e.target.value })} placeholder="opcional" aria-label="Detalhe do item" />
          </div>
        </div>
      )}
      <div className="flex items-center justify-between mt-3 min-h-8">
        {mais ? <span /> : <button className="text-sm font-bold text-slate-500 py-2 pr-3" onClick={() => setMais(true)}>Desconto ou detalhe</button>}
        <span className="font-extrabold text-brand-950">{brl(qtd * num(item.valor_unitario) - num(item.desconto))}</span>
      </div>
    </div>
  );
}

// inicial: { tipo: 'corrigir' | 'copiar', nota, cliente?, itens, pagamento, frete, inf_cpl } | null
function NovaNota({ config, inicial, interceptar, onSair, onPronta, onError, toast }) {
  const corrigindo = inicial?.tipo === 'corrigir' ? inicial.nota : null;
  const rascunho = useRef(inicial ? null : lerRascunho()).current;
  const base = inicial || rascunho;
  const [passo, setPasso] = useState(corrigindo ? 3 : rascunho?.passo || (inicial?.cliente ? 2 : 1));
  const [cliente, setCliente] = useState(base?.cliente || null);
  const [itens, setItens] = useState(() =>
    (base?.itens || []).map((i, k) => ({ ...i, _k: `i${k}`, valor_unitario: valorTela(num(i.valor_unitario)), desconto: valorTela(num(i.desconto)) }))
  );
  const [tPag, setTPag] = useState(base?.pagamento?.tPag || config.pagamento_padrao || '17');
  const [frete, setFrete] = useState(valorTela(num(base?.frete)));
  const [infCpl, setInfCpl] = useState(base?.inf_cpl ?? config.inf_cpl ?? '');
  const [produtos, setProdutos] = useState(null);
  const [ultima, setUltima] = useState(null);
  const [sub, setSub] = useState(null); // { tipo: 'cliente' | 'produtos' | 'produto', dados }
  const [opcoes, setOpcoes] = useState(false);
  const [busy, setBusy] = useState(false);
  const [incerto, setIncerto] = useState('');
  const [erro, setErro] = useState('');
  const enviando = useRef(false);

  const carregarProdutos = useCallback(
    () => nfeApi.produtos().then((p) => setProdutos(p.filter((x) => x.ativo))).catch((e) => onError(e.message, e)),
    [onError]
  );
  useEffect(() => {
    carregarProdutos();
  }, [carregarProdutos]);

  // Nota rejeitada: o cliente vem do id guardado nos dados.
  useEffect(() => {
    if (!corrigindo?.dados?.cliente_id) return;
    nfeApi
      .clientes(corrigindo.cliente_doc || '')
      .then((l) => {
        const c = l.find((x) => x.id === corrigindo.dados.cliente_id);
        if (c) setCliente(c);
        else setPasso(1);
      })
      .catch((e) => onError(e.message, e));
  }, [corrigindo, onError]);

  useEffect(() => {
    setUltima(null);
    if (!cliente?.id || corrigindo) return undefined;
    let vale = true;
    nfeApi.ultimaDoCliente(cliente.id).then((u) => vale && setUltima(u)).catch(() => {});
    return () => {
      vale = false;
    };
  }, [cliente, corrigindo]);

  // Rascunho: o celular pode fechar a página quando a pessoa vai ao WhatsApp copiar um CNPJ.
  useEffect(() => {
    if (inicial || busy || incerto || enviando.current) return;
    guardarRascunho(cliente || itens.length ? { passo, cliente, itens, pagamento: { tPag }, frete, inf_cpl: infCpl } : null);
  }, [inicial, busy, incerto, passo, cliente, itens, tPag, frete, infCpl]);

  // Voltar do celular: fecha a telinha aberta, depois volta um passo, depois sai.
  interceptar.current = () => {
    if (busy) return true;
    if (incerto) return false;
    if (sub) {
      setSub(sub.tipo === 'produto' && itens.length ? { tipo: 'produtos' } : null);
      return true;
    }
    if (passo > 1) {
      setPasso(passo - 1);
      return true;
    }
    return false;
  };

  const novoCliente = useCallback((dados) => setSub({ tipo: 'cliente', dados }), []);
  const escolherCliente = (c) => {
    setCliente(c);
    setSub(null);
    setErro('');
    setPasso(corrigindo ? 3 : 2);
  };
  const addProduto = (p) => {
    setItens((l) => [
      ...l,
      {
        _k: `n${Date.now()}${Math.random()}`, produto_id: p.id, codigo: p.codigo, descricao: p.descricao, ncm: p.ncm, cest: p.cest,
        cfop_dentro: p.cfop_dentro, cfop_fora: p.cfop_fora, unidade: p.unidade, origem: p.origem, csosn: p.csosn,
        aliq_tributos: p.aliq_tributos, quantidade: 1, valor_unitario: valorTela(p.valor), desconto: '', info_adicional: ''
      }
    ]);
    setSub(null);
  };
  const repetir = () =>
    setItens(ultima.itens.map((i, k) => ({ ...i, _k: `u${Date.now()}${k}`, valor_unitario: valorTela(i.valor_unitario), desconto: valorTela(i.desconto) })));

  const fora = cliente && cliente.uf !== config.emitente.uf;
  const total = itens.reduce((s, i) => s + num(i.quantidade) * num(i.valor_unitario) - num(i.desconto), 0) + num(frete);
  const falta = itens.some((i) => !(num(i.valor_unitario) > 0) || !(num(i.quantidade) > 0));
  const formas = config.formas_pagamento || [];
  const principais = formas.filter(([v]) => ['17', '01', '03', '04', '15'].includes(v) || v === tPag);

  const emitir = async () => {
    if (enviando.current || !cliente || !itens.length || falta) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    if (!inicial) guardarRascunho(null);
    try {
      const nota = await nfeApi.emitir({
        nota_id: corrigindo?.id || null,
        cliente_id: cliente.id,
        itens: itens.map(({ _k, ...i }) => ({ ...i, quantidade: num(i.quantidade), valor_unitario: num(i.valor_unitario), desconto: num(i.desconto), cfop: fora ? i.cfop_fora : i.cfop_dentro })),
        pagamento: { tPag },
        frete: num(frete),
        inf_cpl: infCpl
      });
      onPronta(nota);
    } catch (err) {
      // Internet caiu ou o servidor não respondeu: a nota PODE ter sido emitida. Nunca deixar
      // a pessoa tentar de novo às cegas, senão sai nota em dobro.
      if (envioIncerto(err)) setIncerto(true);
      else {
        enviando.current = false;
        setErro(err.message);
        onError(err.message, err);
      }
    } finally {
      setBusy(false);
    }
  };

  if (busy) {
    return createPortal(
      <div className="notas-cel fixed inset-0 z-20 bg-[var(--page)] flex flex-col items-center justify-center gap-5 p-8 text-center" role="status">
        <Girando size={56} />
        <div>
          <h1 className="text-2xl font-extrabold text-brand-950">Emitindo a nota…</h1>
          <p className="mt-2 text-base text-slate-500">Costuma levar alguns segundos. Não feche esta tela.</p>
        </div>
      </div>,
      document.body
    );
  }

  if (incerto) {
    return (
      <Folha titulo="Confira antes de repetir" fechar onVoltar={onSair} rodape={<button className={primario} onClick={onSair}>Ver minhas notas</button>}>
        <div className="pt-8 text-center px-2">
          <AlertTriangle size={56} className="mx-auto text-yellow-600" />
          <h2 className="mt-5 text-2xl font-extrabold text-brand-950">A conexão caiu no meio do envio</h2>
          <p className="mt-3 text-base text-slate-600">
            A nota de <b>{brl(total)}</b> para <b>{cliente?.nome}</b> pode ter sido emitida. Veja se ela aparece na lista antes de tirar outra.
          </p>
        </div>
      </Folha>
    );
  }

  const titulos = { 1: 'Para quem é a nota?', 2: 'O que você vendeu?', 3: 'Confira e emita' };
  const barra = (texto, acao, desligado) => (
    <div className="flex items-center gap-4">
      <div className="min-w-0 shrink-0">
        <p className="text-[13px] font-semibold text-slate-500">Total</p>
        <p className="text-xl font-extrabold text-brand-950 leading-tight">{brl(total)}</p>
      </div>
      <button className={primario} onClick={acao} disabled={desligado}>{texto}</button>
    </div>
  );

  return (
    <>
      <Folha
        titulo={titulos[passo]}
        sub={corrigindo ? `Corrigindo a nota nº ${corrigindo.numero}` : passo === 2 ? cliente?.nome : undefined}
        fechar={passo === 1}
        onVoltar={() => window.history.back()}
        progresso={passo}
        rodape={
          passo === 2 && itens.length
            ? barra(falta ? 'Falta o preço' : 'Continuar', () => setPasso(3), falta)
            : passo === 3
              ? <button className={primario} onClick={emitir} disabled={!cliente || !itens.length || falta}><Send size={20} /> {corrigindo ? 'Reenviar' : 'Emitir'} nota de {brl(total)}</button>
              : null
        }
      >
        {passo === 1 && (
          <>
            <EscolherCliente atual={cliente} onEscolher={escolherCliente} onNovo={novoCliente} onError={onError} />
            {!inicial && (cliente || itens.length > 0) && (
              <button className="w-full min-h-14 mt-2 font-bold text-[15px] text-slate-500" onClick={() => { setCliente(null); setItens([]); setFrete(''); setInfCpl(config.inf_cpl ?? ''); setTPag(config.pagamento_padrao || '17'); }}>Começar do zero</button>
            )}
          </>
        )}

        {passo === 2 && (
          <div className="space-y-4">
            {ultima?.itens?.length > 0 && !itens.length && (
              <button onClick={repetir} className={`${cartao} w-full p-4 text-left flex items-center gap-4 active:scale-[0.98] transition-transform`}>
                <span className="w-12 h-12 rounded-2xl bg-brand-600 text-white flex items-center justify-center shrink-0"><RotateCcw size={22} /></span>
                <span className="min-w-0">
                  <span className="block font-extrabold text-brand-950">Repetir a última compra</span>
                  <span className="block text-sm text-slate-500 line-clamp-2">{ultima.itens.map((i) => `${num(i.quantidade)}× ${i.descricao}`).join(', ')}</span>
                  <span className="block text-sm font-bold text-slate-600">{brl(ultima.valor_total)}</span>
                </span>
              </button>
            )}
            {itens.map((i) => (
              <ItemCartao
                key={i._k} item={i}
                onMudar={(patch) => setItens((l) => l.map((x) => (x._k === i._k ? { ...x, ...patch } : x)))}
                onTirar={() => setItens((l) => l.filter((x) => x._k !== i._k))}
              />
            ))}
            {itens.length ? (
              <button className={secundario} onClick={() => setSub({ tipo: 'produtos' })}><Plus size={20} /> Adicionar outro produto</button>
            ) : produtos ? (
              <EscolherProduto produtos={produtos} onEscolher={addProduto} onNovo={(descricao) => setSub({ tipo: 'produto', dados: { descricao } })} />
            ) : (
              <div className="py-8 flex justify-center text-slate-400"><Girando /></div>
            )}
          </div>
        )}

        {passo === 3 && (
          <div className="space-y-4">
            {config.ambiente !== 1 && <p className="rounded-2xl bg-sun-100 text-yellow-800 px-4 py-3 text-sm font-semibold">Modo de teste: esta nota não tem valor fiscal.</p>}
            {(erro || corrigindo) && (
              <p className="rounded-2xl bg-flame-50 text-flame-700 px-4 py-3 text-sm font-semibold" role="alert">
                {erro || `A SEFAZ recusou: ${corrigindo.motivo}`}
              </p>
            )}
            <section className={`${cartao} p-4`}>
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-bold text-slate-500">Cliente</p>
                  <p className="font-extrabold text-brand-950 leading-snug">{cliente?.nome || 'Carregando…'}</p>
                  {cliente && <p className="text-sm text-slate-500">{fmtDoc(cliente.documento)} · {cliente.municipio} - {cliente.uf}</p>}
                </div>
                <div className="shrink-0 flex flex-col items-end">
                  <button className="font-bold text-sm text-brand-950 underline underline-offset-4 py-1.5 pl-3" onClick={() => setPasso(1)}>Trocar</button>
                  {cliente && <button className="font-bold text-sm text-brand-950 underline underline-offset-4 py-1.5 pl-3" onClick={() => novoCliente(cliente)}>Editar</button>}
                </div>
              </div>
            </section>
            <section className={`${cartao} p-4`}>
              <div className="flex items-center justify-between">
                <p className="text-[13px] font-bold text-slate-500">Produtos</p>
                <button className="font-bold text-sm text-brand-950 underline underline-offset-4 py-1.5 pl-3" onClick={() => setPasso(2)}>Mudar</button>
              </div>
              {itens.map((i) => (
                <div key={i._k} className="flex gap-3 py-1.5 text-[15px]">
                  <span className="flex-1 min-w-0 text-brand-950"><b>{String(i.quantidade).replace('.', ',')}×</b> {i.descricao}</span>
                  <span className="shrink-0 font-bold text-brand-950">{brl(num(i.quantidade) * num(i.valor_unitario) - num(i.desconto))}</span>
                </div>
              ))}
              {num(frete) > 0 && <div className="flex justify-between py-1.5 text-[15px]"><span>Frete</span><b>{brl(num(frete))}</b></div>}
              <div className="flex justify-between items-baseline border-t border-black/5 mt-2 pt-3">
                <span className="font-bold text-slate-500">Total</span>
                <span className="text-2xl font-extrabold text-brand-950">{brl(total)}</span>
              </div>
            </section>
            <section>
              <p className={rotulo}>Como o cliente pagou?</p>
              <div className="flex flex-wrap gap-2">
                {principais.map(([v, t]) => (
                  <button key={v} onClick={() => setTPag(v)} aria-pressed={tPag === v} className={`min-h-12 rounded-full px-4 font-bold text-[15px] border ${tPag === v ? 'bg-brand-600 text-white border-transparent' : 'bg-white text-brand-950 border-black/10'}`}>
                    {t === 'Boleto bancário' ? 'Boleto' : t}
                  </button>
                ))}
              </div>
            </section>
            <button className="w-full min-h-12 flex items-center justify-between font-bold text-[15px] text-slate-600 px-1" aria-expanded={opcoes} onClick={() => setOpcoes(!opcoes)}>
              Frete, observações e outros <ChevronDown size={20} className={`transition-transform ${opcoes ? 'rotate-180' : ''}`} />
            </button>
            {opcoes && (
              <section className="space-y-3">
                <div>
                  <span className={rotulo}>Frete cobrado</span>
                  <Dinheiro aria-label="Frete" value={frete} onChange={setFrete} />
                </div>
                <label className="block">
                  <span className={rotulo}>Outra forma de pagamento</span>
                  <select className={campo} value={tPag} onChange={(e) => setTPag(e.target.value)}>
                    {formas.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className={rotulo}>Observações na nota</span>
                  <textarea className={`${campo} min-h-28 py-3`} value={infCpl} onChange={(e) => setInfCpl(e.target.value)} />
                </label>
              </section>
            )}
          </div>
        )}
      </Folha>

      {sub?.tipo === 'cliente' && (
        <Folha titulo={sub.dados?.id ? 'Editar cliente' : 'Cliente novo'} sub={sub.dados?.id ? undefined : 'Digite o CNPJ que o resto se preenche'} onVoltar={() => window.history.back()} z="z-30">
          <div className={`${cartao} p-4`}><ClienteForm cliente={sub.dados} onError={onError} onSaved={escolherCliente} /></div>
        </Folha>
      )}
      {sub?.tipo === 'produtos' && (
        <Folha titulo="Adicionar produto" onVoltar={() => window.history.back()} z="z-30">
          <EscolherProduto produtos={produtos || []} onEscolher={addProduto} onNovo={(descricao) => setSub({ tipo: 'produto', dados: { descricao } })} />
        </Folha>
      )}
      {sub?.tipo === 'produto' && (
        <Folha titulo="Produto novo" onVoltar={() => window.history.back()} z="z-30">
          <div className={`${cartao} p-4`}>
            <ProdutoForm produto={sub.dados} onError={onError} onCancel={() => setSub(null)} onSaved={(p) => { carregarProdutos(); addProduto(p); toast('Produto cadastrado.', 'success'); }} />
          </div>
        </Folha>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ Nota aberta */

function NotaAberta({ id, nova, onSair, onNova, onCorrigir, onCopiar, onMais, onMudou, versao, onError, toast }) {
  const [nota, setNota] = useState(null);
  const [pdf, setPdf] = useState(null);
  const [zap, setZap] = useState(false);
  const [fone, setFone] = useState('');
  const [enviado, setEnviado] = useState(false);
  const [busy, setBusy] = useState('');

  useEffect(() => {
    let vale = true;
    nfeApi
      .nota(id)
      .then((n) => {
        if (!vale) return;
        setNota(n);
        setFone((f) => f || n.cliente_telefone || '');
      })
      .catch((e) => onError(e.message, e));
    return () => {
      vale = false;
    };
  }, [id, versao, onError]);

  const temPdf = nota && (['autorizada', 'cancelada'].includes(nota.situacao) || nota.origem === 'cnk');
  // Já deixa o PDF baixado: o celular só abre o "compartilhar" se for na hora do toque.
  useEffect(() => {
    if (!temPdf) return undefined;
    let vale = true;
    nfeApi.danfe(id).then((b) => vale && setPdf(b)).catch(() => {});
    return () => {
      vale = false;
    };
  }, [id, temPdf]);

  const run = async (nome, fn, ok) => {
    if (busy) return null;
    setBusy(nome);
    try {
      const r = await fn();
      if (ok) toast(ok, 'success');
      return r ?? true;
    } catch (err) {
      onError(err.message, err);
      return null;
    } finally {
      setBusy('');
    }
  };

  if (!nota) {
    return <Folha titulo="Nota fiscal" onVoltar={onSair}><div className="py-12 flex justify-center text-slate-400"><Girando size={28} /></div></Folha>;
  }

  const ok = nota.situacao === 'autorizada';
  const nomePdf = `NFe-${String(nota.numero).padStart(6, '0')}.pdf`;
  const icones = {
    autorizada: [CheckCircle2, 'text-brand-950', nova ? 'Nota emitida!' : 'Nota autorizada'],
    rejeitada: [AlertTriangle, 'text-flame-600', 'A SEFAZ recusou a nota'],
    pendente: [Clock, 'text-yellow-600', 'Aguardando a SEFAZ'],
    enviando: [Clock, 'text-yellow-600', 'Aguardando a SEFAZ'],
    cancelada: [Ban, 'text-slate-400', 'Nota cancelada']
  };
  const [Icone, cor, frase] = icones[nota.situacao] || [FileText, 'text-slate-500', maiuscula(nota.situacao)];

  return (
    <Folha titulo={`Nota nº ${nota.numero}`} sub={fmtData(nota.dh_emissao)} fechar={nova} onVoltar={onSair} rodape={nova && ok ? <button className={secundario} onClick={onNova}><Plus size={20} /> Tirar outra nota</button> : null}>
      <div className="text-center pt-2 pb-5">
        <Icone size={64} strokeWidth={1.6} className={`mx-auto ${cor}`} />
        <h2 className="mt-3 text-2xl font-extrabold text-brand-950">{frase}</h2>
        <p className={`mt-1 text-3xl font-extrabold text-brand-950 ${nota.situacao === 'cancelada' ? 'line-through opacity-50' : ''}`}>{brl(nota.valor_total)}</p>
        <p className="mt-1 text-base text-slate-600">{nota.cliente_nome}</p>
        {nota.ambiente === 2 && <p className="mt-2 text-sm font-bold text-yellow-700">Teste, sem valor fiscal</p>}
        {['rejeitada', 'denegada'].includes(nota.situacao) && <div className="mt-3"><Explicacao nota={nota} /></div>}
      </div>

      <div className="space-y-3">
        {['pendente', 'enviando'].includes(nota.situacao) && (
          <>
            <button className={primario} disabled={busy} onClick={() => run('cons', async () => { const r = await nfeApi.consultar(id); setNota(r.nota); onMudou(); })}>
              {busy === 'cons' ? <Girando /> : <RefreshCw size={20} />} Ver se já autorizou
            </button>
            <p className="text-sm text-center text-slate-500 px-3">Não tire outra nota antes de conferir esta.</p>
          </>
        )}
        {nota.situacao === 'rejeitada' && <button className={primario} onClick={() => onCorrigir(nota)}><PenLine size={20} /> Corrigir e reenviar</button>}
        {ok && !zap && (
          <button className={primario} onClick={() => setZap(true)}>
            {enviado ? <Check size={20} /> : <MessageCircle size={20} />} {enviado ? 'Enviada. Mandar de novo?' : 'Enviar no WhatsApp'}
          </button>
        )}
        {ok && zap && (
          <div className={`${cartao} p-4 space-y-3`}>
            <label className="block">
              <span className={rotulo}>WhatsApp do cliente</span>
              <input className={campo} type="tel" inputMode="tel" value={fone} onChange={(e) => setFone(e.target.value)} placeholder="(51) 99999-9999" />
            </label>
            <div className="flex gap-2">
              <button className={`${secundario} !w-auto`} onClick={() => setZap(false)}>Voltar</button>
              <button className={primario} disabled={busy || digits(fone).length < 10} onClick={async () => { if (await run('zap', () => nfeApi.whatsapp(id, fone), 'Nota enviada no WhatsApp.')) { setZap(false); setEnviado(true); } }}>
                {busy === 'zap' ? <Girando /> : <Send size={20} />} Enviar nota
              </button>
            </div>
          </div>
        )}
        {temPdf && (
          <button className={secundario} disabled={busy} onClick={() => run('pdf', async () => compartilhar(pdf || (await nfeApi.danfe(id)), nomePdf))}>
            {busy === 'pdf' ? <Girando /> : <Share2 size={20} />} Abrir ou compartilhar PDF
          </button>
        )}
        {['autorizada', 'cancelada'].includes(nota.situacao) && !nova && (
          <button className={secundario} disabled={busy} onClick={() => run('copia', () => onCopiar(nota))}>
            {busy === 'copia' ? <Girando /> : <RotateCcw size={20} />} Tirar outra igual
          </button>
        )}
        {(ok || nota.situacao === 'cancelada') && (
          <button className="w-full min-h-12 font-bold text-[15px] text-slate-500" onClick={onMais}>{ok ? 'Corrigir, cancelar ou baixar XML' : 'XML e histórico da nota'}</button>
        )}
      </div>
    </Folha>
  );
}

/* ------------------------------------------------------------------ Início: lista */

function Inicio({ onAbrir, onNova, temRascunho, versao, onError }) {
  const [notas, setNotas] = useState(null);
  const [resumo, setResumo] = useState(null);
  const [busca, setBusca] = useState('');
  const [limite, setLimite] = useState(40);
  const [soAtencao, setSoAtencao] = useState(false);
  const pedido = useRef(0);

  useEffect(() => {
    const meu = ++pedido.current;
    const t = setTimeout(
      () => nfeApi.notas({ q: busca, limit: limite, situacao: soAtencao ? 'atencao' : '' }).then((l) => meu === pedido.current && setNotas(l)).catch((e) => onError(e.message, e)),
      busca ? 250 : 0
    );
    return () => clearTimeout(t);
  }, [busca, limite, soAtencao, versao, onError]);
  useEffect(() => {
    nfeApi.resumo().then(setResumo).catch(() => {});
  }, [versao]);

  const ym = hoje().slice(0, 7);
  const mes = resumo?.meses?.find((m) => m.mes === ym);
  const grupos = useMemo(() => {
    const g = new Map();
    for (const n of notas || []) {
      const dia = n.dh_emissao ? new Date(new Date(n.dh_emissao).getTime() - 3 * 3600e3).toISOString().slice(0, 10) : 'sem-data';
      if (!g.has(dia)) g.set(dia, []);
      g.get(dia).push(n);
    }
    return [...g];
  }, [notas]);
  const nomeDia = (d) => {
    if (d === 'sem-data') return 'Sem data';
    if (d === hoje()) return 'Hoje';
    if (d === new Date(new Date(`${hoje()}T12:00:00Z`).getTime() - 864e5).toISOString().slice(0, 10)) return 'Ontem';
    return new Date(`${d}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  };
  const atencao = ['pendente', 'enviando', 'rejeitada'].reduce((s, k) => s + (resumo?.pendencias?.[k] || 0), 0);
  // Resolveu a última: volta sozinho para a lista completa.
  useEffect(() => {
    if (resumo && !atencao) setSoAtencao(false);
  }, [resumo, atencao]);

  return (
    <div className="space-y-4 pb-4">
      <button onClick={onNova} className="w-full rounded-[1.75rem] bg-brand-600 text-white p-5 flex items-center gap-4 text-left active:scale-[0.98] transition-transform">
        <span className="w-14 h-14 rounded-full border-2 border-current flex items-center justify-center shrink-0"><Plus size={30} /></span>
        <span>
          <span className="block text-xl font-extrabold">{temRascunho ? 'Continuar a nota' : 'Tirar uma nota'}</span>
          <span className="block text-sm opacity-75">{temRascunho ? 'Você parou no meio de uma' : 'Cliente, produto e pronto'}</span>
        </span>
      </button>

      <div className={`${cartao} px-5 py-4 flex items-baseline justify-between gap-3`}>
        <span className="text-[15px] text-slate-500">{maiuscula(nomeMes(ym))} · {mes?.qtd ?? 0} nota{mes?.qtd === 1 ? '' : 's'}</span>
        <span className="text-xl font-extrabold text-brand-950"><Rolagem texto={brl(mes?.total || 0)} /></span>
      </div>

      {atencao > 0 && (
        <button onClick={() => setSoAtencao((v) => !v)} aria-pressed={soAtencao} className="w-full min-h-12 rounded-2xl bg-sun-100 text-yellow-800 px-4 py-3 text-sm font-bold flex items-center gap-2.5 text-left">
          <AlertTriangle size={18} className="shrink-0" />
          <span className="flex-1">{atencao === 1 ? '1 nota precisa' : `${atencao} notas precisam`} da sua atenção</span>
          <span className="underline underline-offset-2">{soAtencao ? 'Ver todas' : 'Ver'}</span>
        </button>
      )}

      <BuscaGrande value={busca} onChange={setBusca} placeholder="Buscar por cliente ou número" />

      {!notas ? (
        <div className="py-10 flex justify-center text-slate-400"><Girando /></div>
      ) : !notas.length ? (
        <p className="py-10 text-center text-base text-slate-500">{busca ? 'Nenhuma nota encontrada.' : 'Suas notas vão aparecer aqui.'}</p>
      ) : (
        grupos.map(([dia, l]) => (
          <section key={dia}>
            <h2 className={rotulo}>{maiuscula(nomeDia(dia))}</h2>
            <div className={`${cartao} divide-y divide-black/5 overflow-hidden`}>
              {l.map((n) => (
                <button key={n.id} onClick={() => onAbrir(n.id)} className="w-full text-left px-4 py-3.5 flex items-center gap-3 active:bg-black/5">
                  <span className="flex-1 min-w-0">
                    <span className="block font-bold text-brand-950 truncate">{n.cliente_nome || 'Sem cliente'}</span>
                    <span className="flex items-center gap-2 text-[13px] text-slate-500 mt-0.5">
                      nº {n.numero} {n.situacao !== 'autorizada' && <Badge situacao={n.situacao} />}
                    </span>
                  </span>
                  <span className={`font-extrabold text-brand-950 shrink-0 ${n.situacao === 'cancelada' ? 'line-through opacity-40' : ''}`}>{brl(n.valor_total)}</span>
                </button>
              ))}
            </div>
          </section>
        ))
      )}
      {notas?.length === limite && <button className={secundario} onClick={() => setLimite((l) => l + 40)}>Mostrar mais</button>}
    </div>
  );
}

/* ------------------------------------------------------------------ Faturamento */

function FaturamentoCelular({ onError, toast }) {
  const atual = hoje().slice(0, 7);
  const [ym, setYm] = useState(atual);
  const [dados, setDados] = useState(null);
  const [serie, setSerie] = useState(null);
  const [zip, setZip] = useState(false);
  const pedido = useRef(0);

  useEffect(() => {
    const meu = ++pedido.current;
    setDados(null);
    (async () => {
      try {
        let r;
        do {
          r = await faturamentoApi.painel({ de: `${ym}-01`, ate: fimDoMes(ym) });
          if (meu !== pedido.current) return;
          setDados(r);
        } while (r.pendentes > 0);
      } catch (e) {
        if (meu === pedido.current) onError(e.message, e);
      }
    })();
  }, [ym, onError]);

  // Janela de 6 meses que sempre contém o mês escolhido.
  const fim = useMemo(() => {
    const [y, m] = atual.split('-').map(Number);
    const [y2, m2] = ym.split('-').map(Number);
    return somaMes(atual, -6 * Math.floor(((y - y2) * 12 + m - m2) / 6));
  }, [atual, ym]);
  useEffect(() => {
    let vale = true;
    setSerie(null);
    faturamentoApi
      .painel({ de: `${somaMes(fim, -5)}-01`, ate: fimDoMes(fim), granularidade: 'mes' })
      .then((r) => vale && setSerie(r.serie))
      .catch((e) => vale && onError(e.message, e));
    return () => {
      vale = false;
    };
  }, [fim, onError]);

  const meses = Array.from({ length: 6 }, (_, i) => somaMes(fim, i - 5));
  const totalDe = (m) => serie?.find((p) => p.chave.slice(0, 7) === m)?.total || 0;
  const max = Math.max(1, ...meses.map(totalDe));
  const curto = (v) => (v >= 1000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : Math.round(v).toLocaleString('pt-BR'));
  const r = dados?.resumo;
  const pct = r?.anterior?.total ? Math.round(((r.total - r.anterior.total) / r.anterior.total) * 100) : null;
  const Seta = pct >= 0 ? TrendingUp : TrendingDown;

  const baixar = async () => {
    setZip(true);
    try {
      await compartilhar(await nfeApi.mesZip(ym, '1'), `NFe-${ym}.zip`);
    } catch (e) {
      onError(e.message, e);
    } finally {
      setZip(false);
    }
  };

  const Lista = ({ titulo, linhas, nome, vazio }) => (
    <section>
      <h2 className={rotulo}>{titulo}</h2>
      <div className={`${cartao} divide-y divide-black/5 overflow-hidden`}>
        {linhas.length ? linhas.slice(0, 5).map((l) => (
          <div key={l.chave} className="px-4 py-3.5 flex items-center gap-3">
            <span className="flex-1 min-w-0 font-semibold text-brand-950 truncate">{nome(l)}</span>
            <span className="font-extrabold text-brand-950 shrink-0">{brl(l.total)}</span>
          </div>
        )) : <p className="px-4 py-6 text-center text-slate-500">{vazio}</p>}
      </div>
    </section>
  );

  return (
    <div className="space-y-5 pb-4">
      <section className={`${cartao} p-5`}>
        <div className="flex items-center justify-between -mx-2 -mt-2">
          <button aria-label="Mês anterior" className="w-12 h-12 flex items-center justify-center rounded-full active:bg-black/5" onClick={() => setYm(somaMes(ym, -1))}><ChevronLeft size={24} /></button>
          <span className="font-bold text-brand-950">{maiuscula(nomeMes(ym))} de {ym.slice(0, 4)}</span>
          <button aria-label="Próximo mês" disabled={ym >= atual} className="w-12 h-12 flex items-center justify-center rounded-full active:bg-black/5 disabled:opacity-20" onClick={() => setYm(somaMes(ym, 1))}><ChevronRight size={24} /></button>
        </div>
        <div className="text-center py-2 min-h-[7.5rem]">
          <p className="text-[15px] text-slate-500">Você faturou</p>
          {r ? (
            <>
              <p className="text-4xl font-extrabold tracking-tight text-brand-950 mt-1"><Rolagem texto={brl(r.total)} /></p>
              {pct != null && (
                <p className={`mt-2 text-sm font-bold flex items-center justify-center gap-1.5 ${pct >= 0 ? 'text-brand-950' : 'text-flame-600'}`}>
                  <Seta size={16} /> {Math.abs(pct)}% {pct >= 0 ? 'a mais' : 'a menos'} que {nomeMes(somaMes(ym, -1))}{r.ate_hoje ? ' até este dia' : ''}
                </p>
              )}
            </>
          ) : <div className="pt-4 flex justify-center text-slate-400"><Girando size={28} /></div>}
        </div>
        <div className="grid grid-cols-2 gap-2 border-t border-black/5 pt-4 text-center">
          <div><p className="text-xl font-extrabold text-brand-950">{r ? r.notas : '–'}</p><p className="text-[13px] text-slate-500">notas</p></div>
          <div><p className="text-xl font-extrabold text-brand-950">{r ? brl(r.ticket_medio) : '–'}</p><p className="text-[13px] text-slate-500">em média por nota</p></div>
        </div>
      </section>

      <section>
        <h2 className={rotulo}>Faturamento por mês, em reais</h2>
        <div className={`${cartao} px-3 pt-4 pb-2 flex items-end gap-0.5`}>
          {meses.map((m) => (
            <button key={m} onClick={() => setYm(m)} aria-pressed={m === ym} aria-label={`${nomeMes(m)} de ${m.slice(0, 4)}: ${brl(totalDe(m))}`} className="flex-1 min-w-0 flex flex-col items-center">
              <span className={`text-[11px] mb-1 whitespace-nowrap ${m === ym ? 'font-extrabold text-brand-950' : 'text-slate-500'}`}>{serie ? curto(totalDe(m)) : ''}</span>
              <span className="w-full h-32 flex items-end justify-center border-b border-black/10">
                <span className="w-7 rounded-t-[4px] transition-[height]" style={{ height: `${serie ? (totalDe(m) / max) * 100 : 0}%`, background: m === ym ? 'var(--viz-barra-forte)' : 'var(--viz-comparacao)' }} />
              </span>
              <span className={`py-2 text-[13px] ${m === ym ? 'font-extrabold text-brand-950' : 'text-slate-500'}`}>{nomeMes(m).slice(0, 3)}</span>
            </button>
          ))}
        </div>
      </section>

      {dados && (
        <>
          <Lista titulo="Melhores clientes do mês" linhas={dados.clientes} nome={(c) => c.nome} vazio="Nenhuma venda neste mês." />
          <Lista titulo="Mais vendidos do mês" linhas={dados.produtos} nome={(p) => p.chave} vazio="Nenhum produto neste mês." />
        </>
      )}
      <button className={secundario} onClick={baixar} disabled={zip}>{zip ? <Girando /> : <Download size={20} />} Notas de {nomeMes(ym)} para o contador</button>
    </div>
  );
}

/* ------------------------------------------------------------------ App */

const ABAS = [
  { id: 'inicio', nome: 'Notas', Icone: House },
  { id: 'faturamento', nome: 'Faturamento', Icone: TrendingUp },
  { id: 'mais', nome: 'Mais', Icone: Menu }
];
const CADASTROS = { clientes: 'Clientes', produtos: 'Produtos', config: 'Configurar' };

export default function NotasCelular({ onAuthError, onSair, textoSair = 'Voltar ao sistema' }) {
  const { gate, config, loadConfig, onError, toast } = useAcessoNotas(onAuthError);
  const [aba, setAba] = useState('inicio');
  const [tela, setTela] = useState(null); // { tipo: 'nova' | 'nota' | 'clientes' | 'produtos' | 'config', … }
  const [detalhes, setDetalhes] = useState(false);
  const [versao, setVersao] = useState(0);
  const interceptar = useRef(null);

  // O botão/gesto "voltar" do celular fecha a tela aberta em vez de sair do app.
  useEffect(() => {
    const aoVoltar = () => {
      if (interceptar.current?.()) {
        window.history.pushState({ notas: 1 }, '');
        return;
      }
      setTela(null);
      setDetalhes(false);
      setVersao((v) => v + 1);
    };
    window.addEventListener('popstate', aoVoltar);
    return () => window.removeEventListener('popstate', aoVoltar);
  }, []);
  useEffect(() => {
    document.body.classList.add('notas-cel-aberto');
    return () => document.body.classList.remove('notas-cel-aberto');
  }, []);

  const trocar = (t) => {
    interceptar.current = null;
    setDetalhes(false);
    setTela(t);
  };
  const abrir = (t) => {
    window.history.pushState({ notas: 1 }, '');
    trocar(t);
  };
  // Fecha sem passar pelo "volta um passo" da nota nova.
  const fechar = () => {
    interceptar.current = null;
    window.history.back();
  };
  const refresh = useCallback(() => {
    setVersao((v) => v + 1);
    loadConfig();
  }, [loadConfig]);

  if (gate === 'loading') return <div className="h-dvh flex items-center justify-center text-slate-400"><Girando size={28} /></div>;
  if (gate !== 'open') {
    return (
      <div className="notas-cel h-dvh relative">
        <PinScreen mode={gate} onDone={loadConfig} toast={toast} />
        {onSair && <button className="absolute bottom-[calc(1rem+env(safe-area-inset-bottom))] inset-x-0 min-h-12 font-bold text-slate-500" onClick={onSair}>{textoSair}</button>}
      </div>
    );
  }
  if (!config) return null;

  const empresa = config.emitente?.nome_fantasia || config.emitente?.razao_social || 'Notas fiscais';
  const nova = (inicial = null) => abrir({ tipo: 'nova', inicial });
  const itensMais = [
    ['clientes', 'Clientes', 'Quem compra de você', Users],
    ['produtos', 'Produtos', 'O que você vende e os preços', Package],
    ['config', 'Configurar', 'Empresa, certificado e logomarca', Settings2]
  ];

  return (
    <div className="notas-cel h-dvh flex flex-col bg-[var(--page)]">
      <header className="shrink-0 px-5 pt-[calc(0.9rem+env(safe-area-inset-top))] pb-2 flex items-center gap-3">
        <h1 className="flex-1 min-w-0 text-2xl font-extrabold tracking-tight text-brand-950 truncate">
          {aba === 'inicio' ? maiuscula(empresa.toLowerCase()) : ABAS.find((a) => a.id === aba).nome}
        </h1>
        {config.ambiente !== 1 && <span className="rounded-full bg-sun-100 text-yellow-800 px-3 py-1 text-xs font-bold">Teste</span>}
      </header>

      <main key={aba} className="flex-1 min-h-0 overflow-y-auto px-4 pt-2">
        {!config.has_cert && (
          <button onClick={() => abrir({ tipo: 'config' })} className="w-full text-left mb-4 rounded-2xl bg-sun-100 text-yellow-800 px-4 py-3 text-sm font-bold">
            Falta o certificado digital para emitir. Toque para enviar.
          </button>
        )}
        {aba === 'inicio' && <Inicio versao={versao} temRascunho={Boolean(lerRascunho())} onAbrir={(id) => abrir({ tipo: 'nota', id })} onNova={() => nova()} onError={onError} />}
        {aba === 'faturamento' && <FaturamentoCelular onError={onError} toast={toast} />}
        {aba === 'mais' && (
          <div className="space-y-4 pb-4">
            <div className={`${cartao} divide-y divide-black/5 overflow-hidden`}>
              {itensMais.map(([id, nome, dica, Icone]) => (
                <button key={id} onClick={() => abrir({ tipo: id })} className="w-full text-left px-4 py-4 flex items-center gap-4 active:bg-black/5">
                  <Icone size={22} className="shrink-0 text-slate-500" />
                  <span className="flex-1 min-w-0">
                    <span className="block font-bold text-brand-950">{nome}</span>
                    <span className="block text-sm text-slate-500">{dica}</span>
                  </span>
                  <ChevronRight size={20} className="text-slate-300" />
                </button>
              ))}
            </div>
            <div className={`${cartao} p-4 flex items-center gap-4`}>
              <Building2 size={22} className="shrink-0 text-slate-500" />
              <div className="min-w-0">
                <p className="font-bold text-brand-950 truncate">{config.emitente?.razao_social}</p>
                <p className="text-sm text-slate-500">{fmtDoc(config.emitente?.cnpj)} · próxima nota nº {config.proximo_numero}</p>
              </div>
            </div>
            {onSair && <button className={secundario} onClick={onSair}><LogOut size={20} /> {textoSair}</button>}
          </div>
        )}
      </main>

      <nav className="shrink-0 grid grid-cols-3 bg-white border-t border-black/5 pb-[env(safe-area-inset-bottom)]" aria-label="Principal">
        {ABAS.map(({ id, nome, Icone }) => (
          <button key={id} onClick={() => setAba(id)} aria-current={aba === id ? 'page' : undefined} className={`min-h-16 flex flex-col items-center justify-center gap-1 text-xs ${aba === id ? 'font-extrabold text-brand-950' : 'font-semibold text-slate-400'}`}>
            <Icone size={24} strokeWidth={aba === id ? 2.2 : 1.7} /> {nome}
          </button>
        ))}
      </nav>

      {tela?.tipo === 'nova' && (
        <NovaNota
          key={tela.inicial ? `${tela.inicial.tipo}-${tela.inicial.nota?.id}` : 'nova'}
          config={config} inicial={tela.inicial} interceptar={interceptar} onError={onError} toast={toast} onSair={fechar}
          onPronta={(n) => {
            refresh();
            trocar({ tipo: 'nota', id: n.id, nova: true });
          }}
        />
      )}
      {tela?.tipo === 'nota' && (
        <NotaAberta
          key={tela.id} id={tela.id} nova={tela.nova} versao={versao} onSair={fechar} onMudou={refresh} onError={onError} toast={toast}
          onNova={() => trocar({ tipo: 'nova', inicial: null })}
          onMais={() => setDetalhes(true)}
          onCorrigir={(n) => trocar({ tipo: 'nova', inicial: { tipo: 'corrigir', nota: n, itens: n.dados?.itens, pagamento: n.dados?.pagamento, frete: n.dados?.frete, inf_cpl: n.dados?.inf_cpl } })}
          onCopiar={async (n) => trocar({ tipo: 'nova', inicial: { tipo: 'copiar', nota: n, ...(await nfeApi.copiaNota(n.id)) } })}
        />
      )}
      {tela?.tipo === 'nota' && detalhes && (
        <NotaModal
          id={tela.id} onClose={() => setDetalhes(false)} onChanged={refresh} onError={onError} toast={toast}
          onCorrigir={() => setDetalhes(false)}
          onCopiar={async (n) => trocar({ tipo: 'nova', inicial: { tipo: 'copiar', nota: n, ...(await nfeApi.copiaNota(n.id)) } })}
        />
      )}
      {CADASTROS[tela?.tipo] && (
        <Folha titulo={CADASTROS[tela.tipo]} onVoltar={fechar}>
          {tela.tipo === 'clientes' && <Clientes onError={onError} />}
          {tela.tipo === 'produtos' && <Produtos onError={onError} />}
          {tela.tipo === 'config' && <Configurar config={config} onSaved={refresh} onError={onError} toast={toast} />}
        </Folha>
      )}
    </div>
  );
}

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive, Check, ChevronDown, CircleHelp, FileText, Folder, Inbox, Layers2, Mail, MailOpen, Paperclip, PenLine, RefreshCw, Reply, Search,
  Send, Settings2, ShieldAlert, Star, Trash2, X
} from 'lucide-react';
import { emailsApi } from '../api';
import { confirmar } from '../confirmar';
import { irPara, useRota } from '../rota';
import { Segmento, Vazio } from '../ui';
import { usePolling } from '../usePolling';
import { useTelaEstreita } from '../useCelular';
import {
  acordar, adiantar, chaveMsg, enderecoDe, esquecerPessoa, guardado, guardar, lerEndereco, marcarVisto, mudar, nomeDe, pegarReaberto, rascunho, ultimaCaixa, useCorreio
} from '../correio';
import { useToast } from './Toast';
import EmailCaixas from './EmailCaixas';
import EmailEscrever from './EmailEscrever';
import EmailLeitura, { MenuEmail, guardarNoPedido, modeloDoPedido } from './EmailLeitura';
import PedidoEmJanela from './PedidoEmJanela';

const ICONES = { entrada: Inbox, enviados: Send, rascunhos: FileText, spam: ShieldAlert, lixeira: Trash2, arquivo: Archive };
const FILTROS = [
  { id: '', label: 'Tudo' },
  { id: 'nao-lidas', label: 'Não lidos' },
  { id: 'estrela', label: 'Estrela' },
  { id: 'anexos', label: 'Anexo' }
];
const FEITO = {
  arquivo: ['Arquivado.', 'arquivados.'],
  lixeira: ['Na Lixeira.', 'na Lixeira.'],
  spam: ['Movido para o Spam.', 'movidos para o Spam.'],
  entrada: ['De volta à Entrada.', 'de volta à Entrada.']
};
const MARCA = { lida: { lida: true }, 'nao-lida': { lida: false }, estrela: { estrela: true }, 'sem-estrela': { estrela: false } };

function horaOuDia(v) {
  if (!v) return '';
  const d = new Date(v);
  const hoje = new Date();
  if (d.toDateString() === hoje.toDateString()) return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (d.getFullYear() === hoje.getFullYear()) return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '');
  return d.toLocaleDateString('pt-BR');
}

// "Hoje", "Ontem", "Esta semana" e depois o mês.
function grupoDe(ordem) {
  const d = new Date(ordem * 1000);
  const hoje = new Date();
  const dias = Math.round((new Date(hoje).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
  if (dias <= 0) return 'Hoje';
  if (dias === 1) return 'Ontem';
  if (dias < 7) return 'Últimos 7 dias';
  const mes = d.toLocaleDateString('pt-BR', { month: 'long', ...(d.getFullYear() === hoje.getFullYear() ? {} : { year: 'numeric' }) });
  return mes.charAt(0).toUpperCase() + mes.slice(1);
}

const Esqueleto = () => (
  <div role="status" aria-label="Carregando" className="p-4 space-y-6 animate-pulse">
    {[70, 45, 60, 80, 50, 65].map((w, i) => (
      <div key={i} className="flex gap-3">
        <div className="w-9 h-9 rounded-full bg-black/5 shrink-0" />
        <div className="flex-1 space-y-2 pt-1">
          <div className="h-3 rounded-full bg-black/5" style={{ width: `${w / 1.6}%` }} />
          <div className="h-3 rounded-full bg-black/5" style={{ width: `${w}%` }} />
        </div>
      </div>
    ))}
  </div>
);

// ---------- Caixas e pastas ----------

function Lugares({ contas, atual, onIr, onCaixas }) {
  const mapa = guardado('caixas')?.mapa || {};
  const soma = (campo) => contas.reduce((s, c) => s + (mapa[c.id]?.[campo] || 0), 0);
  const varias = contas.length > 1;
  const talvez = soma('talvez');
  const item = ({ caixa, pasta = 'INBOX', nome, Icone, n, ambar, recuo }) => {
    const ativo = atual.caixa === caixa && atual.pasta === pasta;
    return (
      <button key={`${caixa}~${pasta}`} onClick={() => onIr({ caixa, pasta })} aria-current={ativo ? 'page' : undefined} className={`correio-lugar ${recuo ? 'pl-3' : ''}`}>
        <Icone size={16} strokeWidth={1.7} className="shrink-0" />
        <span className="truncate">{nome}</span>
        {n > 0 && <span className={ambar ? 'selo ambar ml-auto' : 'ml-auto text-xs tabular-nums'}>{n}</span>}
      </button>
    );
  };
  return (
    <nav aria-label="Caixas e pastas" className="grid gap-0.5">
      {varias && item({ caixa: 'todas', nome: 'Todas as entradas', Icone: Layers2, n: soma('nao_lidas') })}
      {varias && item({ caixa: 'todas', pasta: 'enviados', nome: 'Todos os enviados', Icone: Send })}
      {(talvez > 0 || atual.pasta === 'talvez') && item({ caixa: 'todas', pasta: 'talvez', nome: 'Podem ser clientes', Icone: CircleHelp, n: talvez, ambar: true })}
      {varias && <p className="menu-rotulo !px-3">Caixas</p>}
      {contas.map((c) => {
        const aberta = atual.caixa === c.id;
        const pastas = guardado(`pastas|${c.id}`)?.lista;
        return (
          <React.Fragment key={c.id}>
            {varias && (
              <button onClick={() => onIr({ caixa: c.id })} title={c.endereco} aria-expanded={aberta} className={`correio-lugar ${aberta ? '!text-brand-950' : ''}`}>
                <span className="truncate">{c.id}</span>
                {!aberta && mapa[c.id]?.nao_lidas > 0 && <span className="ml-auto text-xs tabular-nums">{mapa[c.id].nao_lidas}</span>}
                <ChevronDown size={14} className={`shrink-0 transition-transform ${aberta ? 'ml-auto' : `-rotate-90 ${mapa[c.id]?.nao_lidas > 0 ? '' : 'ml-auto'}`}`} />
              </button>
            )}
            {(aberta || !varias) && (pastas || [{ caminho: 'INBOX', papel: 'entrada', nome: 'Entrada', nao_lidas: 0 }]).map((p) =>
              item({ caixa: c.id, pasta: p.caminho, nome: p.nome, Icone: ICONES[p.papel] || Folder, n: p.papel === 'entrada' || !p.papel ? p.nao_lidas : 0, recuo: varias })
            )}
          </React.Fragment>
        );
      })}
      <button onClick={onCaixas} className="correio-lugar mt-3"><Settings2 size={16} strokeWidth={1.7} className="shrink-0" /> Nome e assinatura</button>
    </nav>
  );
}

// ---------- Linha da lista ----------

const Linha = React.memo(function Linha({ m, aberta, marcada, marcando, mostraCaixa, temRascunho, onAbrir, onMarcar, onAgir, onMenu, onPassar }) {
  const enviada = m.papel === 'enviados' || m.papel === 'rascunhos';
  const quem = enviada ? `Para ${m.para.map(nomeDe).join(', ') || 'ninguém'}` : nomeDe(m.de);
  const noSpam = m.papel === 'spam' || m.papel === 'lixeira' || m.papel === 'arquivo';
  const parar = (acao) => (e) => {
    e.stopPropagation();
    onAgir([m], acao);
  };
  return (
    <li data-email={chaveMsg(m)} onContextMenu={(e) => onMenu(e, m)} onPointerEnter={() => onPassar(m)} onPointerLeave={() => onPassar(null)} className={`correio-linha group ${aberta ? 'aberta' : ''} ${marcada ? 'marcada' : ''}`}>
      <label className="correio-marcar" title="Escolher">
        <input type="checkbox" className="marca" checked={marcada} onChange={() => {}} onClick={(e) => onMarcar(m, e.shiftKey)} aria-label={`Escolher o e-mail de ${quem}`} />
        <span aria-hidden="true" className="correio-letra">{(enviada ? nomeDe(m.para[0]) : quem).charAt(0).toUpperCase()}</span>
      </label>
      <button onClick={() => (marcando ? onMarcar(m, false) : onAbrir(m))} aria-current={aberta ? 'true' : undefined} className="min-w-0 flex-1 py-3 pr-4 text-left">
        <span className="flex items-baseline gap-2">
          {!m.lida && <span className="shrink-0 self-center w-1.5 h-1.5 rounded-full bg-brand-950"><span className="sr-only">Não lido</span></span>}
          <span className={`truncate text-[13px] text-brand-950 ${m.lida ? '' : 'font-semibold'}`}>{quem}</span>
          <span className={`ml-auto shrink-0 text-xs tabular-nums ${m.lida ? 'text-slate-500' : 'text-brand-950'}`}>{horaOuDia(m.data)}</span>
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[13px]">
          <span className={`truncate ${m.lida ? 'text-slate-600' : 'font-medium text-brand-950'}`}>{m.assunto || '(sem assunto)'}</span>
          <span className="ml-auto shrink-0 flex items-center gap-1.5 text-slate-500">
            {m.estrela && <Star size={12} fill="currentColor" aria-label="Com estrela" />}
            {m.respondida && <Reply size={13} aria-label="Respondido" />}
          </span>
        </span>
        {(m.previa || mostraCaixa) && (
          <span className="mt-0.5 flex items-baseline gap-3 text-xs text-slate-500">
            <span className="truncate">{m.previa}</span>
            {mostraCaixa && <span className="ml-auto shrink-0 text-[11px]">{m.caixa}</span>}
          </span>
        )}
        {(temRascunho || m.anexos > 0) && (
          <span className="mt-1.5 flex items-center gap-1.5 overflow-hidden">
            {temRascunho && <span className="selo ambar">Rascunho</span>}
            {m.anexos > 0 && (
              <span className="selo min-w-0"><Paperclip size={11} className="shrink-0" /><span className="truncate">{m.arquivos?.[0] || 'Anexo'}</span>{m.anexos > 1 ? ` +${m.anexos - 1}` : ''}</span>
            )}
          </span>
        )}
      </button>
      <span className="correio-rapidas">
        {noSpam
          ? <button onClick={parar('entrada')} aria-label="Mover para a Entrada" title="Mover para a Entrada" className="btn-icone"><Inbox size={16} strokeWidth={1.7} /></button>
          : <button onClick={parar('arquivo')} aria-label="Arquivar" title="Arquivar" className="btn-icone"><Archive size={16} strokeWidth={1.7} /></button>}
        {m.papel !== 'lixeira' && <button onClick={parar('lixeira')} aria-label="Mover para a Lixeira" title="Mover para a Lixeira" className="btn-icone"><Trash2 size={16} strokeWidth={1.7} /></button>}
        <button onClick={parar(m.lida ? 'nao-lida' : 'lida')} aria-label={m.lida ? 'Marcar como não lido' : 'Marcar como lido'} title={m.lida ? 'Marcar como não lido' : 'Marcar como lido'} className="btn-icone">{m.lida ? <Mail size={16} strokeWidth={1.7} /> : <MailOpen size={16} strokeWidth={1.7} />}</button>
      </span>
    </li>
  );
});

// ---------- Tela ----------

export default function Emails({ onAuthError }) {
  const versao = useCorreio();
  const { sub, item } = useRota();
  const estreita = useTelaEstreita();
  const toast = useToast();
  const [filtro, setFiltro] = useState('');
  const [digitado, setDigitado] = useState('');
  const [busca, setBusca] = useState('');
  const [soAqui, setSoAqui] = useState(false);
  const [erro, setErro] = useState('');
  const [atualizando, setAtualizando] = useState(false);
  const [mais, setMais] = useState(false);
  const [escolhidas, setEscolhidas] = useState(() => new Map());
  const [compondo, setCompondo] = useState(null);
  const [pedido, setPedido] = useState(null); // props da janela do pedido
  const [verLugares, setVerLugares] = useState(false);
  const [menu, setMenu] = useState(null); // { m, ponto } | { lista: true, ponto }
  const comandos = useRef({});
  const buscaRef = useRef(null);

  const todasContas = guardado('contas')?.lista;
  const contas = useMemo(() => todasContas?.filter((c) => !c.oculta) || [], [todasContas]);
  const verCaixas = sub === '~caixas';
  const lugar = useMemo(() => {
    const e = lerEndereco(sub, item);
    const vale = e.caixa === 'todas' || contas.some((c) => c.id === e.caixa);
    return vale ? e : { caixa: contas.length > 1 ? 'todas' : contas[0]?.id || '', pasta: 'INBOX', aberta: null };
  }, [sub, item, contas]);
  const { caixa, pasta, aberta } = lugar;
  const talvez = pasta === 'talvez';
  const noInicio = pasta === 'INBOX' && !soAqui;
  const consulta = useMemo(
    () => ({ pasta: talvez ? 'INBOX' : busca && noInicio ? '*' : pasta, filtro: talvez ? 'talvez' : filtro, busca }),
    [talvez, busca, noInicio, pasta, filtro]
  );
  const chave = `lista|${caixa}|${consulta.pasta}|${consulta.filtro}|${busca}`;
  const chaveAtual = useRef(chave);
  chaveAtual.current = chave;
  const lista = guardado(chave);

  const falhou = useCallback((err) => !onAuthError(err) && toast(err.message, 'error'), [onAuthError, toast]);

  // ---- carregar ----
  const carregarContas = useCallback(async () => {
    setErro('');
    try {
      const r = await emailsApi.contas();
      guardar('contas', { lista: r.contas });
    } catch (err) {
      if (!onAuthError(err) && !guardado('contas')) setErro(err.message);
    }
  }, [onAuthError]);
  useEffect(() => {
    acordar(); // o que ficou da última vez aparece enquanto o novo não chega
    carregarContas();
  }, [carregarContas]);

  const saindo = useRef(new Map()); // mensagem → pasta de onde está saindo: a leitura seguinte não a traz de volta
  const pedidos = useRef(0);
  const carregar = useCallback(async ({ silent } = {}) => {
    if (!caixa || verCaixas) return;
    const vez = ++pedidos.current;
    if (!silent) setAtualizando(true);
    try {
      const r = await emailsApi.listar(caixa, { ...consulta, contar: 1 });
      if (vez !== pedidos.current && chaveAtual.current === chave) return; // chegou depois de uma mais nova
      const chegaram = r.mensagens.filter((m) => saindo.current.get(chaveMsg(m)) !== m.pasta);
      const novas = new Set(chegaram.map(chaveMsg));
      const menor = r.mensagens.at(-1)?.ordem ?? 0;
      // mantém as páginas antigas já abertas e, em "Não lidos", as que acabaram de ser lidas
      const antigas = (guardado(chave)?.mensagens || []).filter(
        (m) => !novas.has(chaveMsg(m)) && ((r.total > r.mensagens.length && m.ordem <= menor) || (silent && consulta.filtro === 'nao-lidas' && m.lida))
      );
      guardar(chave, { total: r.total, parcial: r.parcial, mensagens: [...chegaram, ...antigas].sort((a, b) => b.ordem - a.ordem) }, { noAparelho: !busca && !filtro });
      if (r.pastas) guardar(`pastas|${caixa}`, { lista: r.pastas });
      if (r.caixas) guardar('caixas', { mapa: r.caixas });
      if (chaveAtual.current === chave) setErro('');
      marcarVisto();
    } catch (err) {
      if (chaveAtual.current === chave && !onAuthError(err)) setErro(err.message);
    } finally {
      if (vez === pedidos.current) setAtualizando(false);
    }
  }, [caixa, consulta, chave, verCaixas, busca, filtro, onAuthError]);
  usePolling(carregar, 60000);
  const recarregar = useRef(carregar);
  recarregar.current = carregar;

  // busca em caixa ainda não lida: continua sozinha de onde parou
  useEffect(() => {
    if (!lista?.parcial) return undefined;
    const t = setTimeout(() => carregar({ silent: true }), 600);
    return () => clearTimeout(t);
  }, [lista, carregar]);

  useEffect(() => {
    const f = () => recarregar.current({ silent: true });
    window.addEventListener('classul-email-enviado', f);
    return () => window.removeEventListener('classul-email-enviado', f);
  }, []);

  const carregarMais = useCallback(async () => {
    setMais(true);
    try {
      const antes = guardado(chave);
      const r = await emailsApi.listar(caixa, { ...consulta, pular: antes.mensagens.length });
      const agora = guardado(chave);
      const tem = new Set(agora.mensagens.map(chaveMsg));
      guardar(chave, { ...agora, total: r.total, mensagens: [...agora.mensagens, ...r.mensagens.filter((m) => !tem.has(chaveMsg(m)))] }, { noAparelho: false });
    } catch (err) {
      falhou(err);
    } finally {
      setMais(false);
    }
  }, [caixa, consulta, chave, falhou]);
  const temMais = lista && !lista.parcial && lista.mensagens.length > 0 && lista.mensagens.length < lista.total;
  const fim = useRef(null);
  useEffect(() => {
    if (!temMais || mais || !fim.current) return undefined;
    const o = new IntersectionObserver(([e]) => e.isIntersecting && carregarMais(), { rootMargin: '300px' });
    o.observe(fim.current);
    return () => o.disconnect();
  }, [temMais, mais, carregarMais]);

  // deixa prontas as primeiras da lista e a que o mouse está apontando
  const primeira = lista?.mensagens[0] && chaveMsg(lista.mensagens[0]);
  useEffect(() => {
    if (!primeira) return undefined;
    const t = setTimeout(() => adiantar((guardado(chave)?.mensagens || []).slice(0, 8)), 500);
    return () => clearTimeout(t);
  }, [chave, primeira]);
  const passando = useRef();
  const onPassar = useCallback((m) => {
    clearTimeout(passando.current);
    if (m) passando.current = setTimeout(() => adiantar([m]), 90);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setBusca(digitado.trim()), 280);
    return () => clearTimeout(t);
  }, [digitado]);

  // ---- andar ----
  const ir = useCallback((novo) => {
    setFiltro('');
    setBusca('');
    setDigitado('');
    setSoAqui(false);
    setVerLugares(false);
    setErro('');
    setEscolhidas(new Map());
    irPara(enderecoDe(novo));
  }, []);
  const aqui = useRef(lugar);
  aqui.current = lugar;
  const abrir = useCallback((m) => irPara(enderecoDe(aqui.current, m), { trocar: Boolean(aqui.current.aberta) }), []);
  const fechar = useCallback(() => irPara(enderecoDe(aqui.current), { trocar: true }), []);

  const mensagens = lista?.mensagens || [];
  const indice = aberta ? mensagens.findIndex((m) => chaveMsg(m) === chaveMsg(aberta)) : -1;
  const andar = (passo) => {
    const m = mensagens[indice < 0 ? 0 : indice + passo];
    if (m) abrir(m);
  };
  useEffect(() => {
    if (indice < 0) return;
    document.querySelector(`[data-email="${CSS.escape(chaveMsg(mensagens[indice]))}"]`)?.scrollIntoView({ block: 'nearest' });
    adiantar(mensagens.slice(indice + 1, indice + 4));
  }, [aberta && chaveMsg(aberta)]);

  // ---- agir ----
  const contar = (m, d) => {
    const c = guardado('caixas');
    if (m.pasta === 'INBOX' && c?.mapa[m.caixa]) {
      const n = c.mapa[m.caixa];
      guardar('caixas', { mapa: { ...c.mapa, [m.caixa]: { ...n, nao_lidas: Math.max(0, n.nao_lidas + d) } } });
    }
    const p = guardado(`pastas|${m.caixa}`);
    if (p) guardar(`pastas|${m.caixa}`, { lista: p.lista.map((x) => (x.caminho === m.pasta ? { ...x, nao_lidas: Math.max(0, x.nao_lidas + d) } : x)) });
  };

  const agir = async (ms, acao) => {
    const grupos = Object.values(ms.reduce((g, m) => {
      const k = `${m.caixa}|${m.pasta}`;
      (g[k] ??= { caixa: m.caixa, pasta: m.pasta, uids: [] }).uids.push(m.uid);
      return g;
    }, {}));
    const chaves = ms.map(chaveMsg);
    const move = Boolean(FEITO[acao]);
    // a tela muda na hora; o servidor confirma em seguida
    if (move) {
      ms.forEach((m) => saindo.current.set(chaveMsg(m), m.pasta));
      if (aberta && chaves.includes(chaveMsg(aberta))) {
        const resta = mensagens.filter((m) => !chaves.includes(chaveMsg(m)));
        const proxima = resta[Math.min(indice, resta.length - 1)];
        if (!estreita && indice >= 0 && proxima) abrir(proxima);
        else fechar();
      }
    } else if (acao === 'nao-lida' && aberta && chaves.includes(chaveMsg(aberta))) fechar();
    ms.forEach((m) => {
      if (!m.lida && (move || acao === 'lida')) contar(m, -1);
      if (m.lida && acao === 'nao-lida') contar(m, 1);
    });
    mudar(chaves, MARCA[acao] || null);
    setEscolhidas(new Map());
    const soltar = () => chaves.forEach((k) => saindo.current.delete(k));
    try {
      const rs = await Promise.all(grupos.map((g) => emailsApi.agir(g.caixa, { pasta: g.pasta, uids: g.uids, acao })));
      if (!move) return;
      setTimeout(soltar, 3000);
      toast(ms.length === 1 ? FEITO[acao][0] : `${ms.length} e-mails ${FEITO[acao][1]}`, 'success', 8000, {
        rotulo: 'Desfazer',
        fazer: async () => {
          soltar();
          try {
            await Promise.all(grupos.map((g, i) => emailsApi.agir(g.caixa, { pasta: rs[i].destino, uids: g.uids, acao: 'mover', destino: g.pasta })));
          } catch (err) {
            falhou(err);
          }
          recarregar.current({ silent: true });
        }
      });
    } catch (err) {
      soltar();
      falhou(err);
      recarregar.current({ silent: true });
    }
  };
  const agirRef = useRef(agir);
  agirRef.current = agir;
  const onAgir = useCallback((ms, acao) => agirRef.current(ms, acao), []);

  const tudoLido = async () => {
    const quais = caixa === 'todas' ? contas.map((c) => c.id) : [caixa];
    if (!(await confirmar('Marcar todos como lidos?\n\nVale para todos os e-mails desta pasta, também os que não aparecem na tela.', { acao: 'Marcar como lidos' }))) return;
    try {
      await Promise.all(quais.map((c) => emailsApi.agir(c, { pasta, uids: '*', acao: 'lida' })));
      mudar(mensagens.map(chaveMsg), { lida: true });
      carregar({ silent: true });
    } catch (err) {
      falhou(err);
    }
  };

  const ultima = useRef(null);
  const marcar = useCallback((m, ate) => {
    const k = chaveMsg(m);
    const visiveis = guardado(chaveAtual.current)?.mensagens || [];
    const de = visiveis.findIndex((x) => chaveMsg(x) === ultima.current);
    const para = visiveis.findIndex((x) => chaveMsg(x) === k);
    ultima.current = k;
    setEscolhidas((antes) => {
      const nova = new Map(antes);
      if (ate && de >= 0) visiveis.slice(Math.min(de, para), Math.max(de, para) + 1).forEach((x) => nova.set(chaveMsg(x), x));
      else if (nova.has(k)) nova.delete(k);
      else nova.set(k, m);
      return nova;
    });
  }, []);
  const marcadas = mensagens.filter((m) => escolhidas.has(chaveMsg(m)));

  const onMenu = useCallback((e, m) => {
    if (String(window.getSelection?.() || '')) return;
    e.preventDefault();
    setMenu({ m, ponto: { x: e.clientX, y: e.clientY } });
  }, []);
  const itensDe = (m) => [
    [MailOpen, 'Abrir', () => abrir(m)],
    m.lida ? [Mail, 'Marcar como não lido', () => agir([m], 'nao-lida')] : [MailOpen, 'Marcar como lido', () => agir([m], 'lida')],
    [Star, m.estrela ? 'Tirar a estrela' : 'Pôr estrela', () => agir([m], m.estrela ? 'sem-estrela' : 'estrela')],
    m.papel === 'spam' || m.papel === 'lixeira' || m.papel === 'arquivo' ? [Inbox, 'Mover para a Entrada', () => agir([m], 'entrada')] : [Archive, 'Arquivar', () => agir([m], 'arquivo')],
    ...(m.papel === 'entrada' ? [[ShieldAlert, 'É spam', () => agir([m], 'spam')]] : []),
    ...(m.papel === 'lixeira' ? [] : [[Trash2, 'Mover para a Lixeira', () => agir([m], 'lixeira')]]),
    [Search, `Só de ${nomeDe(m.de).split(' ')[0]}`, () => {
      setDigitado(m.de.email);
      setBusca(m.de.email);
    }]
  ];

  // ---- escrever e pedido ----
  const escrever = useCallback(() => {
    setVerLugares(false);
    setCompondo({ chave: 'novo', endereco: enderecoDe(aqui.current), titulo: 'E-mail novo', conta: aqui.current.caixa === 'todas' ? ultimaCaixa() : aqui.current.caixa, para: [], cc: [], cco: [], assunto: '', texto: '', origem: null });
  }, []);
  useEffect(() => {
    const f = pegarReaberto(); // "Desfazer" do envio, ou envio que falhou
    if (f) setCompondo(f);
  }, [versao]);

  const criarPedido = (msg, quem) => {
    const email = msg.de.email;
    setPedido({
      modelo: modeloDoPedido(msg, quem),
      onCriado: async (o) => {
        // o cliente passa a ser reconhecido por este endereço
        await emailsApi.guardarPessoa(o.id, email).catch(() => {});
        esquecerPessoa(email.toLowerCase());
        if (!msg.anexos.length) return;
        toast(msg.anexos.length > 1 ? `Este e-mail tem ${msg.anexos.length} anexos.` : 'Este e-mail tem um anexo.', 'info', 15000, {
          rotulo: 'Guardar no pedido',
          fazer: () => guardarNoPedido(msg, o).then(() => toast(`Anexos no pedido ${o.order_number}.`, 'success'), falhou)
        });
      }
    });
  };

  // ---- teclado ----
  const teclas = useRef(null);
  teclas.current = (e) => {
    const alvo = aberta && (mensagens[indice] || aberta);
    const faz = {
      j: () => andar(1),
      k: () => andar(-1),
      e: () => alvo && agir([alvo], 'arquivo'),
      delete: () => alvo && agir([alvo], 'lixeira'),
      backspace: () => alvo && agir([alvo], 'lixeira'),
      '#': () => alvo && agir([alvo], 'lixeira'),
      u: () => alvo && agir([alvo], 'nao-lida'),
      s: () => alvo && agir([alvo], alvo.estrela ? 'sem-estrela' : 'estrela'),
      x: () => mensagens[indice] && marcar(mensagens[indice], false),
      r: () => alvo && comandos.current.responder('um'),
      a: () => alvo && comandos.current.responder('todos'),
      f: () => alvo && comandos.current.responder('encaminhar'),
      c: escrever,
      '/': () => buscaRef.current?.focus(),
      escape: () => (escolhidas.size ? setEscolhidas(new Map()) : aberta && fechar())
    }[e.key.toLowerCase()];
    if (!faz) return;
    e.preventDefault();
    faz();
  };
  useEffect(() => {
    const f = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target.closest?.('input:not([type="checkbox"]), textarea, select, [contenteditable]') || document.querySelector('[role="dialog"], [role="menu"], dialog[open]')) return;
      teclas.current(e);
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);

  // ---- tela ----
  if (!todasContas) {
    if (!erro) return <div className="px-3 md:px-6 pb-4 h-full"><div className="cartao h-full overflow-hidden"><Esqueleto /></div></div>;
    return (
      <div className="px-3 md:px-6 pb-4 h-full">
        <div role="alert" className="cartao h-full flex items-center justify-center">
          <Vazio titulo="Não consegui abrir os e-mails" acao={<button onClick={carregarContas} className="btn btn-tinta"><RefreshCw size={15} /> Tentar de novo</button>}>{erro}</Vazio>
        </div>
      </div>
    );
  }
  if (verCaixas || !contas.length) return <EmailCaixas contas={todasContas} onMudou={carregarContas} onFechar={() => irPara('emails')} onAuthError={onAuthError} />;

  const mapa = guardado('caixas')?.mapa || {};
  const pastaAtual = guardado(`pastas|${caixa}`)?.lista.find((p) => p.caminho === pasta);
  const papel = talvez ? 'spam' : pasta === 'INBOX' ? 'entrada' : caixa === 'todas' ? pasta : pastaAtual?.papel;
  const nomeLugar = talvez ? 'Podem ser clientes' : caixa === 'todas' ? (pasta === 'INBOX' ? 'Todas as entradas' : 'Todos os enviados') : pastaAtual?.nome || 'Entrada';
  const suspeitas = (caixa === 'todas' ? contas.map((c) => c.id) : [caixa]).reduce((s, c) => s + (mapa[c]?.talvez || 0), 0);
  const naoLidas = mensagens.some((m) => !m.lida);
  const irTalvez = () => ir({ caixa, pasta: 'talvez' });
  let grupo = '';

  return (
    <div className="h-full px-3 md:px-6 pb-3 md:pb-4 flex gap-4">
      <div className="hidden xl:flex w-52 shrink-0 flex-col overflow-y-auto [scrollbar-width:none]">
        <button onClick={escrever} title="Escrever (C)" className="btn btn-tinta w-full mb-4 shrink-0"><PenLine size={15} /> Escrever</button>
        <Lugares contas={contas} atual={lugar} onIr={ir} onCaixas={() => irPara('emails/~caixas')} />
      </div>

      <div className="cartao flex-1 min-w-0 h-full overflow-hidden lg:grid lg:grid-cols-[minmax(19rem,24rem)_minmax(0,1fr)]">
        {/* Lista */}
        <div className={`${aberta ? 'hidden lg:flex' : 'flex'} h-full min-h-0 flex-col lg:border-r border-black/5`}>
          <div className="shrink-0 px-3 pt-2.5 pb-2 border-b border-black/5">
            <div className="xl:hidden flex items-center gap-1 mb-1.5">
              <button onClick={() => setVerLugares(true)} aria-haspopup="dialog" className="min-w-0 min-h-11 flex items-center gap-1.5 px-1.5 text-[15px] font-semibold text-brand-950">
                <span className="truncate">{nomeLugar}</span>
                {caixa !== 'todas' && contas.length > 1 && <span className="shrink-0 text-xs font-normal text-slate-500">{caixa}</span>}
                <ChevronDown size={16} className="shrink-0" />
              </button>
              <button onClick={escrever} className="btn btn-tinta ml-auto"><PenLine size={15} /> Escrever</button>
            </div>
            {marcadas.length ? (
              <div className="flex items-center gap-0.5 min-h-11 pl-1.5">
                <span className="mr-auto text-[13px] text-brand-950 tabular-nums">{marcadas.length} escolhido{marcadas.length > 1 ? 's' : ''}</span>
                {papel === 'spam' || papel === 'lixeira' || papel === 'arquivo'
                  ? <button onClick={() => agir(marcadas, 'entrada')} aria-label="Mover para a Entrada" title="Mover para a Entrada" className="btn-icone"><Inbox size={17} strokeWidth={1.7} /></button>
                  : <button onClick={() => agir(marcadas, 'arquivo')} aria-label="Arquivar" title="Arquivar" className="btn-icone"><Archive size={17} strokeWidth={1.7} /></button>}
                {papel !== 'lixeira' && <button onClick={() => agir(marcadas, 'lixeira')} aria-label="Mover para a Lixeira" title="Mover para a Lixeira" className="btn-icone"><Trash2 size={17} strokeWidth={1.7} /></button>}
                {papel === 'entrada' && <button onClick={() => agir(marcadas, 'spam')} aria-label="É spam" title="É spam" className="btn-icone"><ShieldAlert size={17} strokeWidth={1.7} /></button>}
                <button onClick={() => agir(marcadas, marcadas.some((m) => !m.lida) ? 'lida' : 'nao-lida')} aria-label={marcadas.some((m) => !m.lida) ? 'Marcar como lidos' : 'Marcar como não lidos'} title={marcadas.some((m) => !m.lida) ? 'Marcar como lidos' : 'Marcar como não lidos'} className="btn-icone">{marcadas.some((m) => !m.lida) ? <MailOpen size={17} strokeWidth={1.7} /> : <Mail size={17} strokeWidth={1.7} />}</button>
                {marcadas.length < mensagens.length && <button onClick={() => setEscolhidas(new Map(mensagens.map((m) => [chaveMsg(m), m])))} aria-label="Escolher todos da lista" title="Escolher todos da lista" className="btn-icone"><Check size={17} strokeWidth={1.7} /></button>}
                <button onClick={() => setEscolhidas(new Map())} aria-label="Largar a escolha" title="Largar a escolha (Esc)" className="btn-icone"><X size={17} strokeWidth={1.7} /></button>
              </div>
            ) : (
              <div className="flex items-center gap-1">
                <label className="flex-1 min-w-0 flex items-center gap-2.5 rounded-full bg-black/[0.04] px-4">
                  <Search size={15} className="text-slate-500 shrink-0" />
                  <input
                    ref={buscaRef}
                    value={digitado}
                    onChange={(e) => setDigitado(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== 'Escape') return;
                      setDigitado('');
                      setBusca('');
                      e.currentTarget.blur();
                    }}
                    type="search"
                    enterKeyHint="search"
                    placeholder="Buscar nome, assunto, texto ou anexo"
                    aria-label="Buscar e-mails"
                    className="w-full min-w-0 min-h-10 !bg-transparent text-[13px] text-brand-950 !outline-none !shadow-none"
                  />
                </label>
                <button onClick={() => carregar()} disabled={atualizando} aria-label="Atualizar" title="Atualizar" className="btn-icone"><RefreshCw size={16} strokeWidth={1.7} className={atualizando ? 'animate-spin' : ''} /></button>
              </div>
            )}
            {!talvez && (
              <div className="mt-2 -mx-3 px-3 flex gap-1 overflow-x-auto [scrollbar-width:none]" role="group" aria-label="Filtrar">
                {busca && pasta === 'INBOX' ? (
                  <Segmento rotulo="Onde buscar" valor={soAqui ? 'aqui' : 'tudo'} onTrocar={(v) => setSoAqui(v === 'aqui')} opcoes={[{ id: 'tudo', label: 'Todas as pastas' }, { id: 'aqui', label: 'Só na Entrada' }]} />
                ) : FILTROS.map((x) => (
                  <button key={x.id} aria-pressed={filtro === x.id} onClick={() => setFiltro(x.id)} className={`btn btn-p shrink-0 ${filtro === x.id ? 'bg-brand-100 text-brand-950' : 'btn-nu'}`}>{x.label}</button>
                ))}
                {!busca && naoLidas && pasta !== 'enviados' && papel !== 'enviados' && (
                  <button onClick={tudoLido} title="Marcar todos como lidos" aria-label="Marcar todos como lidos" className="btn btn-nu btn-p shrink-0 ml-auto"><MailOpen size={14} /></button>
                )}
              </div>
            )}
          </div>

          <div key={chave} className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
            {erro && (
              <p role="alert" className="flex items-center gap-3 px-5 py-3 border-b border-black/5 text-[13px] text-flame-600">
                <span className="mr-auto">{erro}{lista ? ' Mostrando o que já estava aqui.' : ''}</span>
                <button onClick={() => carregar()} className="btn btn-claro btn-p">Tentar de novo</button>
              </p>
            )}
            {talvez && (
              <p className="px-5 py-3 border-b border-black/5 text-[13px] leading-relaxed text-slate-500">
                Estes e-mails caíram no Spam, mas falam de placa, troféu ou homenagem. O que for de cliente, mova para a Entrada.
              </p>
            )}
            {papel === 'entrada' && !busca && !filtro && suspeitas > 0 && (
              <button onClick={irTalvez} className="w-full flex items-center gap-3 px-5 py-3 border-b border-black/5 text-left text-[13px] text-slate-600 hover:bg-black/[0.03] transition-colors">
                <span className="selo ambar">{suspeitas}</span>
                <span className="mr-auto">{suspeitas > 1 ? 'no Spam podem ser de clientes' : 'no Spam pode ser de cliente'}</span>
                <span className="text-brand-950 underline underline-offset-4 decoration-slate-300">Ver</span>
              </button>
            )}
            {!lista && !erro && <Esqueleto />}
            {lista?.parcial && <p role="status" className="px-5 py-3 text-[13px] text-slate-500">Procurando nos e-mails mais antigos…</p>}
            {lista && !mensagens.length && !lista.parcial && (
              busca ? (
                <Vazio titulo="Nada encontrado" acao={<button onClick={() => { setDigitado(''); setBusca(''); }} className="btn btn-claro">Limpar a busca</button>}>Nenhum e-mail com “{busca}”{pasta === 'INBOX' && !soAqui ? ' em nenhuma pasta' : ''}.</Vazio>
              ) : (
                <Vazio titulo={filtro ? 'Nenhum e-mail assim' : talvez ? 'Nada para conferir' : papel === 'entrada' ? 'Entrada vazia' : 'Pasta vazia'} acao={filtro && <button onClick={() => setFiltro('')} className="btn btn-claro">Ver tudo</button>}>
                  {filtro ? 'O filtro não achou nada nesta pasta.' : talvez ? 'Nenhum e-mail do Spam parece ser de cliente.' : 'O que chegar aparece aqui sozinho.'}
                </Vazio>
              )
            )}
            {mensagens.length > 0 && (
              <ul aria-label="E-mails">
                {mensagens.map((m) => {
                  const k = chaveMsg(m);
                  const g = grupoDe(m.ordem);
                  const titulo = g !== grupo && g;
                  grupo = g;
                  return (
                    <React.Fragment key={k}>
                      {titulo && <li className="correio-dia">{titulo}</li>}
                      <Linha m={m} aberta={Boolean(aberta) && k === chaveMsg(aberta)} marcada={escolhidas.has(k)} marcando={escolhidas.size > 0} mostraCaixa={caixa === 'todas' && contas.length > 1} temRascunho={Boolean(rascunho(k))} onAbrir={abrir} onMarcar={marcar} onAgir={onAgir} onMenu={onMenu} onPassar={onPassar} />
                    </React.Fragment>
                  );
                })}
              </ul>
            )}
            {temMais && <button ref={fim} onClick={carregarMais} disabled={mais} className="w-full py-5 text-[13px] text-slate-500 hover:text-brand-950">{mais ? 'Carregando…' : `Mais antigos (${lista.total - mensagens.length})`}</button>}
          </div>
        </div>

        {/* Leitura */}
        <section aria-label="Mensagem" className={`${aberta ? 'flex' : 'hidden lg:flex'} h-full min-h-0 min-w-0 flex-col`}>
          {aberta ? (
            <EmailLeitura
              key={chaveMsg(aberta)}
              alvo={aberta}
              linha={mensagens[indice]}
              lugar={lugar}
              contas={contas}
              estreita={estreita}
              comandos={comandos}
              onAgir={onAgir}
              onAndar={andar}
              onFechar={fechar}
              onLida={(m) => {
                if (mensagens[indice]?.lida === false) contar(m, -1);
                mudar([chaveMsg(m)], { lida: true });
              }}
              onPedido={criarPedido}
              onAbrirPedido={(p) => setPedido({ pedido: { id: p.id } })}
              onAuthError={onAuthError}
            />
          ) : (
            <div className="flex-1 flex items-center justify-center">
              <Vazio titulo="Escolha um e-mail">
                Com o teclado: <kbd className="tecla">J</kbd> e <kbd className="tecla">K</kbd> andam na lista, <kbd className="tecla">R</kbd> responde e <kbd className="tecla">E</kbd> arquiva.
              </Vazio>
            </div>
          )}
        </section>
      </div>

      {verLugares && (
        <div className="xl:hidden fixed inset-0 z-[45] flex items-end lg:items-start lg:p-6 lg:pl-28 bg-brand-950/60" onClick={(e) => e.target === e.currentTarget && setVerLugares(false)}>
          <div role="dialog" aria-modal="true" aria-label="Caixas e pastas" tabIndex={-1} ref={(el) => el?.focus({ preventScroll: true })} onKeyDown={(e) => e.key === 'Escape' && setVerLugares(false)} className="menu folha lg:!w-80 lg:!rounded-[1.75rem]">
            <Lugares contas={contas} atual={lugar} onIr={ir} onCaixas={() => { setVerLugares(false); irPara('emails/~caixas'); }} />
          </div>
        </div>
      )}
      {menu && <MenuEmail titulo={`Ações do e-mail de ${nomeDe(menu.m.de)}`} itens={itensDe(menu.m)} ponto={menu.ponto} onFechar={() => setMenu(null)} />}
      {compondo && <EmailEscrever inicio={compondo} contas={contas} onFechar={() => setCompondo(null)} onAuthError={onAuthError} />}
      {pedido && <PedidoEmJanela {...pedido} onFechar={() => setPedido(null)} onAuthError={onAuthError} />}
    </div>
  );
}

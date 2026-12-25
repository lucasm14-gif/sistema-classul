import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PluggyConnect } from 'react-pluggy-connect';
import {
  Lock,
  ShieldCheck,
  Wallet,
  Landmark,
  CreditCard,
  TrendingDown,
  TrendingUp,
  Plus,
  RefreshCw,
  LockKeyhole,
  Trash2,
  Pencil,
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  ExternalLink
} from 'lucide-react';
import { api, FinanceLockError, getFinanceToken, setFinanceToken } from '../api';
import { confirmar, perguntar } from '../confirmar';
import { Segmento } from '../ui';
import { BarraPartes, Barras, Linhas, Secao } from './graficos';
import { Mostrador, Rolagem, seguirLuz, useReordenar } from './interativos';
import { useToast } from './Toast';

const fmtBRL = (n) =>
  (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function dayShort(iso) {
  const [, m, d] = String(iso).split('-');
  return d && m ? `${d}/${m}` : iso;
}

function dateBR(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' });
}

/* ------------------------------ Trava por PIN ------------------------------ */

function PinScreen({ mode, onDone, toast }) {
  const creating = mode === 'create';
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (pin.length < 4) return toast('O PIN precisa ter pelo menos 4 dígitos.', 'error');
    if (creating && pin !== confirm) return toast('Os PINs não conferem.', 'error');
    setBusy(true);
    try {
      const res = creating ? await api.financeSetPin(pin) : await api.financeUnlock(pin);
      setFinanceToken(res.token);
      onDone();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full flex items-center justify-center p-6 animate-fade-up">
      <form
        onSubmit={submit}
        className="bg-white rounded-3xl border border-black/5 shadow-sm p-8 w-full max-w-sm text-center"
      >
        <span className="w-14 h-14 rounded-2xl bg-brand-100 text-brand-700 flex items-center justify-center mx-auto mb-4">
          {creating ? <ShieldCheck size={26} /> : <Lock size={26} />}
        </span>
        <h2 className="text-xl font-extrabold tracking-tight text-brand-950">
          {creating ? 'Criar senha das finanças' : 'Finanças bloqueadas'}
        </h2>
        <p className="text-[13px] text-slate-500 mt-1 mb-6">
          {creating
            ? 'Defina um PIN para proteger esta aba. Será pedido sempre que abrir.'
            : 'Digite o PIN para ver seus saldos e gráficos.'}
        </p>
        <input
          type="password"
          inputMode="numeric"
          autoFocus
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 12))}
          placeholder="PIN"
          className="w-full text-center tracking-[0.4em] text-lg font-bold rounded-2xl border border-black/10 px-4 py-3 outline-none focus:border-brand-500 mb-3"
        />
        {creating && (
          <input
            type="password"
            inputMode="numeric"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value.replace(/\D/g, '').slice(0, 12))}
            placeholder="Repita o PIN"
            className="w-full text-center tracking-[0.4em] text-lg font-bold rounded-2xl border border-black/10 px-4 py-3 outline-none focus:border-brand-500 mb-3"
          />
        )}
        <button
          type="submit"
          disabled={busy}
          className="w-full mt-2 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white font-bold py-3 transition-colors disabled:opacity-50"
        >
          {busy ? 'Aguarde…' : creating ? 'Criar e entrar' : 'Desbloquear'}
        </button>
      </form>
    </div>
  );
}

/* --------------------------- Configuração Pluggy --------------------------- */

function CredentialsForm({ onSaved, toast }) {
  const [clientId, setClientId] = useState('');
  const [secret, setSecret] = useState('');
  const [hasSecret, setHasSecret] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .financeConfig()
      .then((c) => {
        setClientId(c.client_id || '');
        setHasSecret(Boolean(c.has_secret));
      })
      .catch(() => {});
  }, []);

  const save = async (e) => {
    e.preventDefault();
    if (!clientId.trim()) return toast('Informe o Client ID.', 'error');
    if (!hasSecret && !secret.trim()) return toast('Informe o Client Secret.', 'error');
    setBusy(true);
    try {
      await api.financeSaveConfig({ client_id: clientId.trim(), client_secret: secret.trim() });
      toast('Credenciais salvas!', 'success');
      onSaved();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto animate-fade-up">
      <div className="bg-white rounded-3xl border border-black/5 shadow-sm p-7">
        <h2 className="text-lg font-extrabold tracking-tight text-brand-950 mb-1">Conectar ao Open Finance</h2>
        <p className="text-[13px] text-slate-500 mb-5">
          Use o <b>Meu Pluggy</b> (gratuito para uso pessoal). Crie sua conta, gere as credenciais e cole abaixo.
        </p>
        <ol className="text-sm text-slate-600 space-y-2 mb-6 list-decimal list-inside">
          <li>
            Acesse{' '}
            <a
              href="https://meu.pluggy.ai"
              target="_blank"
              rel="noreferrer"
              className="font-bold text-brand-700 inline-flex items-center gap-1"
            >
              meu.pluggy.ai <ExternalLink size={12} />
            </a>{' '}
            e crie sua conta.
          </li>
          <li>No painel, gere o <b>Client ID</b> e o <b>Client Secret</b> da API.</li>
          <li>Cole os dois aqui embaixo e salve.</li>
        </ol>
        <form onSubmit={save} className="space-y-3">
          <div>
            <label className="text-xs text-slate-500">Client ID</label>
            <input
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="00000000-0000-0000-0000-000000000000"
              className="w-full mt-1 rounded-2xl border border-black/10 px-4 py-2.5 outline-none focus:border-brand-500 font-mono text-sm"
            />
          </div>
          <div>
            <label className="text-xs text-slate-500">Client Secret</label>
            <input
              type="password"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder={hasSecret ? '•••••••• (já salvo — deixe em branco para manter)' : 'seu client secret'}
              className="w-full mt-1 rounded-2xl border border-black/10 px-4 py-2.5 outline-none focus:border-brand-500 font-mono text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-2xl bg-brand-600 hover:bg-brand-700 text-white font-bold py-3 transition-colors disabled:opacity-50"
          >
            {busy ? 'Salvando…' : 'Salvar credenciais'}
          </button>
        </form>
      </div>
    </div>
  );
}

/* ------------------------------- Dashboard -------------------------------- */

// Ícones próprios dos bancos (em web/public/banks). Têm prioridade sobre a
// imagem da Pluggy, que no plano gratuito é sempre o logo do agregador.
const LOCAL_BANK_ICONS = {
  inter: '/banks/inter.jpg',
  nubank: '/banks/nubank.png',
  'mercado pago': '/banks/mercado-pago.png'
};

function localBankIcon(name) {
  const key = String(name || '')
    .trim()
    .toLowerCase();
  return LOCAL_BANK_ICONS[key] || null;
}

// Mostra, em cascata, o ícone local do banco → a imagem da Pluggy → as iniciais.
function BankLogo({ src, name, size = 'w-9 h-9' }) {
  const candidates = [localBankIcon(name), src].filter(Boolean);
  const [idx, setIdx] = useState(0);
  const url = candidates[idx];
  if (url) {
    return (
      <img
        src={url}
        alt=""
        onError={() => setIdx((i) => i + 1)}
        className={`${size} rounded-xl object-contain bg-white border border-black/5 shrink-0`}
      />
    );
  }
  return (
    <span
      className={`${size} rounded-xl bg-brand-100 text-brand-700 text-[10px] font-extrabold flex items-center justify-center shrink-0`}
    >
      {(name || '?').slice(0, 2).toUpperCase()}
    </span>
  );
}

function ShareBar({ pct, tone = 'brand', className = '' }) {
  const c = tone === 'flame' ? 'bg-flame-500' : tone === 'sun' ? 'bg-sun-400' : 'bg-brand-500';
  return (
    <span className={`block h-1.5 rounded-full bg-black/[0.06] overflow-hidden ${className}`}>
      <span className={`cresce block h-full ${c} rounded-full`} style={{ transform: `scaleX(${Math.min(1, Math.max(0.02, pct))})` }} />
    </span>
  );
}

function StatTile({ icon: Icon, label, value, sub }) {
  return (
    <Secao className="cartao luz p-5 flex flex-col">
      <p className="flex items-center gap-2 text-xs font-bold text-slate-500 truncate"><Icon size={15} strokeWidth={1.8} className="shrink-0 text-slate-400" /> {label}</p>
      <p className="mt-2 text-[1.45rem] font-extrabold tracking-tight text-brand-950 leading-none whitespace-nowrap"><Rolagem texto={value} /></p>
      {sub && <p className="mt-auto pt-3 text-xs text-slate-500">{sub}</p>}
    </Secao>
  );
}

const DIAS_PEDIDOS = 90; // dias pedidos ao servidor: cobre o mês passado inteiro
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeMes = (ym) => MESES[Number(ym.slice(5, 7)) - 1];
const brl0 = (n) => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const eixo = (n) => (Math.abs(n) >= 1e3 ? `R$ ${(n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : `R$ ${Math.round(n)}`);
// Vencimento e lançamento são DIAS (meia-noite UTC): passar pelo fuso mostrava o dia anterior.
const diaBR = (iso) => dayShort(String(iso || '').slice(0, 10));
const faltamDias = (iso) => {
  const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  return Math.round((Date.parse(String(iso).slice(0, 10)) - Date.parse(hoje)) / 864e5);
};
const quandoVence = (iso) => {
  const n = faltamDias(iso);
  if (n === 0) return 'vence hoje';
  if (n === 1) return 'vence amanhã';
  return n > 1 ? `vence em ${n} dias` : `venceu há ${-n} dia${n === -1 ? '' : 's'}`;
};

// Quanto já saiu no mês, dia a dia, contra o mês passado até o mesmo dia.
function GastoDoMes({ view, data, chave }) {
  const [lido, setLido] = useState(null);
  const { valores, passado, dias } = useMemo(() => {
    const porDia = new Map((view.series || []).map((s) => [s.day, s.expense]));
    const hoje = view.series?.at(-1)?.day || '';
    const tamanho = (ym) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate();
    const n = Math.max(tamanho(data.month), tamanho(data.prev_month));
    const acumular = (ym) => {
      let soma = 0;
      return Array.from({ length: n }, (_, i) => {
        const dia = `${ym}-${String(i + 1).padStart(2, '0')}`;
        if (dia > hoje || i + 1 > tamanho(ym)) return null;
        soma += porDia.get(dia) || 0;
        return Math.round(soma * 100) / 100;
      });
    };
    return { valores: acumular(data.month), passado: acumular(data.prev_month), dias: Array.from({ length: n }, (_, i) => i + 1) };
  }, [view.series, data.month, data.prev_month]);
  useEffect(() => setLido(null), [chave]);

  const ultimo = Math.max(0, valores.findLastIndex((v) => v != null));
  const i = lido ?? ultimo;
  const base = passado[i] ?? passado.findLast((v) => v != null) ?? 0;
  const valor = lido == null ? view.month_expense : valores[i] || 0;
  const pct = base > 0 ? ((valor - base) / base) * 100 : null;
  const Seta = pct > 0 ? TrendingUp : TrendingDown;
  const mes = nomeMes(data.month);
  const passadoNome = nomeMes(data.prev_month);
  return (
    <Secao className="ink border rounded-3xl flex flex-col min-w-0">
      <div className="p-6 pb-3">
        <p className="text-xs font-bold text-slate-500">{lido == null ? `Saiu em ${mes}` : `Saiu até ${dias[i]} de ${mes}`}</p>
        <p className="mt-2 text-[clamp(2rem,1.4rem+1.9vw,2.9rem)] tracking-[-0.04em] leading-none text-brand-950 whitespace-nowrap">
          <Rolagem texto={brl0(valor)} rapido={lido != null} />
        </p>
        <p className="mt-3 flex flex-wrap items-center gap-1.5 text-[13px]">
          {pct == null ? (
            <span className="text-slate-500">sem gastos em {passadoNome} até este dia para comparar</span>
          ) : (
            <>
              <Seta size={14} className={pct > 0 ? 'text-flame-600' : 'text-verde-600'} />
              <b className={pct > 0 ? 'text-flame-600' : 'text-verde-600'}>{Math.abs(pct) < 1000 ? Math.abs(pct).toFixed(0) : '999+'}% {pct > 0 ? 'a mais' : 'a menos'}</b>
              <span className="text-slate-500">que em {passadoNome} até o mesmo dia ({brl0(base)})</span>
            </>
          )}
        </p>
      </div>
      <div className="mt-auto px-2 sm:px-3 pb-3 min-w-0">
        <div className="flex flex-wrap gap-x-4 px-4 pb-1 text-[11px] font-bold text-slate-500">
          <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-[3px]" style={{ background: 'var(--viz-barra)' }} />{mes}</span>
          <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-[3px]" style={{ background: 'var(--viz-comparacao)' }} />{passadoNome}</span>
        </div>
        <Linhas
          titulo={`Gasto acumulado em ${mes}, comparado com ${passadoNome}`}
          altura={190}
          desenho={chave}
          series={[
            { chave: 'b', cor: 'var(--viz-comparacao)', valores: passado },
            { chave: 'a', cor: 'var(--viz-barra)', valores, grosso: true, area: true }
          ]}
          rotulos={dias}
          fmtEixo={eixo}
          fmtValor={brl0}
          onLer={(k) => setLido(k == null ? null : Math.min(k, ultimo))}
        />
      </div>
    </Secao>
  );
}

function Patrimonio({ view, scope }) {
  const linhas = [
    ['Em conta', view.bank_total, 'var(--viz-barra)'],
    ['Investido', view.invest_total, 'var(--viz-1)'],
    ['Fatura dos cartões', -view.credit_owed, 'var(--color-flame-500)']
  ];
  return (
    <Secao className="cartao p-6 flex flex-col min-w-0">
      <p className="text-xs font-bold text-slate-500">Patrimônio líquido{scope ? ` · ${scope.name}` : ''}</p>
      <p className="mt-2 text-[clamp(1.9rem,1.3rem+1.9vw,2.8rem)] tracking-[-0.04em] leading-none text-brand-950 whitespace-nowrap">
        <Rolagem texto={fmtBRL(view.net_worth)} />
      </p>
      {(view.bank_total > 0 || view.invest_total > 0) && (
        <div className="mt-6 mb-5">
          <BarraPartes
            titulo="Em conta e investido"
            partes={[
              { chave: 'Em conta', valor: Math.max(0, view.bank_total), detalhe: fmtBRL(view.bank_total), cor: 'var(--viz-barra)', texto: 'var(--viz-superficie)' },
              { chave: 'Investido', valor: Math.max(0, view.invest_total), detalhe: fmtBRL(view.invest_total), cor: 'var(--viz-1)', texto: '#fff' }
            ]}
          />
        </div>
      )}
      <dl className="mt-auto pt-3 divide-y divide-black/5 text-sm">
        {linhas.map(([nome, valor, cor]) => (
          <div key={nome} className="flex items-center gap-2.5 py-2.5">
            <i className="w-2.5 h-2.5 rounded-[3px]" style={{ background: cor }} />
            <dt className="mr-auto text-slate-500">{nome}</dt>
            <dd className="font-bold text-brand-950 tabular-nums">{valor < 0 ? '−' : ''}{fmtBRL(Math.abs(valor))}</dd>
          </div>
        ))}
      </dl>
    </Secao>
  );
}

function PorDia({ series }) {
  const [dias, setDias] = useState(30);
  const [ver, setVer] = useState('expense');
  const pontos = series.slice(-dias);
  const total = pontos.reduce((s, p) => s + p[ver], 0);
  const media = total / Math.max(1, pontos.length);
  const nome = ver === 'expense' ? 'Saídas' : 'Entradas';
  return (
    <Secao className="cartao min-w-0">
      <div className="px-5 sm:px-6 pt-5 pb-2 flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h3 className="text-[15px] font-bold text-brand-950">{nome} por dia</h3>
          <p className="mt-0.5 text-xs text-slate-500">Contas e cartões · <b className="text-brand-950 tabular-nums">{fmtBRL(total)}</b> em {dias} dias, média de {fmtBRL(media)} por dia</p>
        </div>
        <Segmento rotulo="O que mostrar" valor={ver} onTrocar={setVer} opcoes={[{ id: 'expense', label: 'Saídas' }, { id: 'income', label: 'Entradas' }]} />
        <Segmento rotulo="Quantos dias" valor={dias} onTrocar={setDias} opcoes={[30, 60, 90].map((n) => ({ id: n, label: `${n} dias` }))} />
      </div>
      <div className="px-2 sm:px-4 pb-4">
        <Barras
          titulo={`${nome} por dia`}
          altura={220}
          fmtEixo={eixo}
          agora={pontos.at(-1)?.day}
          referencia={{ valor: media }}
          dados={pontos.map((p) => ({ chave: p.day, rotulo: dayShort(p.day), segs: [{ chave: 'v', valor: p[ver], cor: 'var(--viz-barra)' }], p }))}
          dica={({ p }) => (
            <>
              <p className="font-extrabold text-brand-950 mb-1">{dayShort(p.day)}</p>
              <p className="text-slate-500">Saiu <b className="text-brand-950">{fmtBRL(p.expense)}</b></p>
              <p className="text-slate-500">Entrou <b className="text-brand-950">{fmtBRL(p.income)}</b></p>
            </>
          )}
        />
      </div>
    </Secao>
  );
}

function Categorias({ view, mes }) {
  const ref = useRef(null);
  useReordenar(ref, view.categories);
  const max = Math.max(1, ...(view.categories || []).map((c) => c.total));
  return (
    <Secao className="cartao overflow-hidden">
      <div className="px-5 sm:px-6 pt-5 pb-3 flex items-baseline justify-between gap-3">
        <h3 className="text-[15px] font-bold text-brand-950">Para onde foi em {mes}</h3>
        <span className="text-xs text-slate-500 tabular-nums">{fmtBRL(view.month_expense)}</span>
      </div>
      {!view.categories?.length ? (
        <p className="px-6 py-8 text-sm text-slate-500 text-center">Sem gastos no mês ainda.</p>
      ) : (
        <div ref={ref} className="relative divide-y divide-black/5 border-t border-black/5">
          {view.categories.map((c, i) => (
            <div key={c.name} data-linha={c.name} className="px-5 sm:px-6 py-2.5 text-sm">
              <span className="flex items-baseline gap-3">
                <span className="flex-1 min-w-0 truncate font-bold text-brand-950 capitalize">{c.name}</span>
                <span className="font-bold text-brand-950 text-[13px] tabular-nums">{fmtBRL(c.total)}</span>
                <span className="w-8 text-right text-[11px] text-slate-500 tabular-nums">{(c.share * 100).toFixed(0)}%</span>
              </span>
              <span className="block mt-1.5 h-1.5 rounded-full bg-black/[0.05] overflow-hidden">
                <span className="cresce block h-full rounded-full" style={{ transform: `scaleX(${c.total / max})`, background: 'var(--viz-barra)', animationDelay: `${i * 35}ms` }} />
              </span>
            </div>
          ))}
        </div>
      )}
    </Secao>
  );
}

function Lancamentos({ lista, scope }) {
  const [ver, setVer] = useState('todos');
  const [busca, setBusca] = useState('');
  const limpo = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const visiveis = (lista || []).filter(
    (t) => (ver === 'todos' || t.direction === ver) && limpo(`${t.description} ${t.connector} ${t.account} ${t.category}`).includes(limpo(busca.trim()))
  );
  return (
    <section className="cartao overflow-hidden">
      <div className="px-5 sm:px-6 py-4 border-b border-black/5 flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h3 className="text-[15px] font-bold text-brand-950">Últimos lançamentos{scope ? ` · ${scope.name}` : ''}</h3>
          <p className="mt-0.5 text-xs text-slate-500">Os {(lista || []).length} mais recentes</p>
        </div>
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Filtrar lançamentos" aria-label="Filtrar lançamentos" className="campo !w-52 !min-h-10 !py-1.5" />
        <Segmento rotulo="Tipo de lançamento" valor={ver} onTrocar={setVer} opcoes={[{ id: 'todos', label: 'Todos' }, { id: 'out', label: 'Saídas' }, { id: 'in', label: 'Entradas' }]} />
      </div>
      {!visiveis.length ? (
        <p className="px-6 py-8 text-sm text-slate-500 text-center">{lista?.length ? 'Nenhum lançamento com esse filtro.' : 'Sem lançamentos no período.'}</p>
      ) : (
        <div className="divide-y divide-black/5">
          {visiveis.map((t) => (
            <div key={t.id} className="px-5 sm:px-6 py-3 flex items-center gap-3 text-sm">
              {t.direction === 'in' ? <ArrowDownRight size={16} className="text-verde-600 shrink-0" /> : <ArrowUpRight size={16} className="text-slate-400 shrink-0" />}
              <div className="flex-1 min-w-0">
                <p className="font-bold text-brand-950 truncate">{t.description}</p>
                <p className="text-xs text-slate-500 truncate">{[t.connector, t.account, t.category].filter(Boolean).join(' · ')}</p>
              </div>
              <span className="text-xs text-slate-500 shrink-0 tabular-nums">{diaBR(t.date)}</span>
              <span className={`font-bold text-[13px] min-w-24 text-right shrink-0 tabular-nums ${t.direction === 'in' ? 'text-verde-700' : 'text-brand-950'}`}>
                {t.direction === 'in' ? '+' : t.direction === 'out' ? '−' : ''}{fmtBRL(t.value)}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function accountIcon(type) {
  return type === 'CREDIT' ? CreditCard : Landmark;
}

function Dashboard({ status, onLock, onReload, toast }) {
  const [data, setData] = useState(null);
  const [connectToken, setConnectToken] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [bank, setBank] = useState('all');
  const [invView, setInvView] = useState('class');

  const handleErr = useCallback(
    (err) => {
      if (err instanceof FinanceLockError) {
        setFinanceToken('');
        onLock();
        return true;
      }
      toast(err.message, 'error');
      return false;
    },
    [onLock, toast]
  );

  const load = useCallback(
    async ({ silent } = {}) => {
      try {
        setData(await api.financeSummary(DIAS_PEDIDOS));
      } catch (err) {
        if (!silent) handleErr(err);
      }
    },
    [handleErr]
  );

  useEffect(() => {
    if (status.has_credentials && status.item_count > 0) load();
  }, [status.has_credentials, status.item_count, load]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const openConnect = async (itemId) => {
    try {
      const { token } = await api.financeConnectToken(itemId);
      setConnectToken(token);
    } catch (err) {
      handleErr(err);
    }
  };

  const onWidgetSuccess = async ({ item }) => {
    setConnectToken(null);
    try {
      await api.financeAddItem(item.id);
      toast('Banco conectado! Sincronizando…', 'success');
      await onReload();
      await load();
    } catch (err) {
      handleErr(err);
    }
  };

  const removeItem = async (itemId) => {
    if (!(await confirmar('Remover esta conexão?\n\nOs dados dela somem do painel.', { acao: 'Remover', perigo: true }))) return;
    try {
      await api.financeRemoveItem(itemId);
      setBank('all');
      await onReload();
      await load();
    } catch (err) {
      handleErr(err);
    }
  };

  const renameItem = async (c) => {
    const label = await perguntar('Nome deste banco', { valor: c.label || c.name });
    if (label === null) return;
    try {
      await api.financeRenameItem(c.item_id, label.trim());
      await load();
    } catch (err) {
      handleErr(err);
    }
  };

  // Widget de conexão renderizado num portal no body: escapa de ancestrais com
  // `transform` (animate-fade-up) e `overflow`, que senão prendem o modal fixed
  // e deixam só o fundo escuro aparecendo.
  const connectModal =
    connectToken &&
    createPortal(
      <PluggyConnect
        connectToken={connectToken}
        onSuccess={onWidgetSuccess}
        onClose={() => setConnectToken(null)}
        onError={(err) => {
          setConnectToken(null);
          toast(err?.message || 'Não foi possível conectar.', 'error');
        }}
      />,
      document.body
    );

  // Sem credenciais ainda
  if (!status.has_credentials) {
    return (
      <div className="p-4 sm:p-6 h-full overflow-y-auto">
        <LockHeader onLock={onLock} />
        <CredentialsForm onSaved={onReload} toast={toast} />
      </div>
    );
  }

  // Sem bancos conectados
  if (status.item_count === 0 || (data && !data.connectors?.length)) {
    return (
      <div className="p-4 sm:p-6 h-full overflow-y-auto">
        <LockHeader onLock={onLock} />
        <div className="max-w-lg mx-auto text-center bg-white rounded-3xl border border-black/5 shadow-sm p-10 animate-fade-up">
          <span className="w-14 h-14 rounded-2xl bg-brand-100 text-brand-700 flex items-center justify-center mx-auto mb-4">
            <Landmark size={26} />
          </span>
          <h2 className="text-lg font-extrabold tracking-tight text-brand-950">Conecte seu primeiro banco</h2>
          <p className="text-sm text-slate-500 mt-1 mb-6">
            Abra o Open Finance, escolha seu banco e autorize. Depois puxamos saldos, cartões e gastos aqui.
          </p>
          <button
            onClick={() => openConnect(null)}
            className="inline-flex items-center gap-2 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white font-bold px-6 py-3 transition-colors"
          >
            <Plus size={18} /> Conectar banco
          </button>
        </div>
        {connectModal}
      </div>
    );
  }

  if (!data) return <p className="p-6 text-sm text-slate-500">Carregando finanças…</p>;

  // Recorte ativo: consolidado ou de uma instituição. Todo o painel abaixo lê daqui.
  const view = (bank !== 'all' && data.by_connector?.[bank]) || data.total;
  const scope = bank === 'all' ? null : data.connectors.find((c) => c.item_id === bank);
  const invRows = invView === 'class' ? view.investments : view.investments_by_institution;
  // A fatura vencida há muito tempo já foi substituída por outra: a próxima vem primeiro.
  const faturas = view.upcoming || [];
  const proxima = faturas.find((u) => u.due_date && faltamDias(u.due_date) >= 0) || faturas[0];

  return (
    <div className="px-3 md:px-6 pb-8 space-y-4">
      {/* Cabeçalho + ações */}
      <div className="flex items-center gap-2 flex-wrap">
        <div>
          <p className="text-[13px] text-slate-500">
            {scope ? `Filtrando por ${scope.name}` : 'Consolidado via Open Finance (Pluggy)'}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={refresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-full bg-black/[0.04] hover:bg-black/[0.07] text-slate-600 font-bold text-xs px-3 py-2 transition-colors"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} /> Atualizar
          </button>
          <button
            onClick={() => openConnect(null)}
            className="btn btn-tinta btn-p"
          >
            <Plus size={14} /> Banco
          </button>
          <button
            onClick={onLock}
            title="Bloquear"
            className="p-2 rounded-full text-slate-400 hover:text-brand-800 hover:bg-black/[0.04] transition-colors"
          >
            <LockKeyhole size={16} />
          </button>
        </div>
      </div>

      {/* Filtro por instituição — recalcula o painel inteiro */}
      <div className="flex items-center gap-2 overflow-x-auto [scrollbar-width:none] pb-1 -mx-1 px-1">
        <button
          onClick={() => setBank('all')}
          className={`shrink-0 inline-flex items-center gap-2 rounded-2xl border px-3.5 py-2.5 transition-colors ${
            bank === 'all'
              ? 'bg-brand-600 border-brand-600 text-white'
              : 'bg-white border-black/5 text-slate-600 hover:border-brand-300'
          }`}
        >
          <Wallet size={16} className="shrink-0" />
          <span className="text-left leading-tight">
            <span className="block text-xs font-extrabold">Todos</span>
            <span className={`block text-[11px] font-bold ${bank === 'all' ? 'opacity-70' : 'text-slate-500'}`}>
              {fmtBRL(data.total.net_worth)}
            </span>
          </span>
        </button>
        {data.connectors.map((c) => {
          const on = bank === c.item_id;
          return (
            <button
              key={c.item_id}
              onClick={() => setBank(on ? 'all' : c.item_id)}
              className={`shrink-0 inline-flex items-center gap-2 rounded-2xl border px-3.5 py-2.5 transition-colors ${
                on ? 'bg-brand-600 border-brand-600 text-white' : 'bg-white border-black/5 text-slate-600 hover:border-brand-300'
              }`}
            >
              <BankLogo src={c.image} name={c.name} size="w-6 h-6" />
              <span className="text-left leading-tight">
                <span className="block text-xs font-extrabold whitespace-nowrap">{c.name}</span>
                <span className={`block text-[11px] font-bold ${on ? 'opacity-70' : 'text-slate-500'}`}>
                  {fmtBRL(c.net_worth)}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Patrimonio view={view} scope={scope} />
        <GastoDoMes view={view} data={data} chave={bank} />
      </div>

      <div onPointerMove={seguirLuz} className={`grid gap-4 sm:grid-cols-2 ${view.credit_limit > 0 ? 'xl:grid-cols-[1.6fr_1fr_1fr_1fr]' : 'xl:grid-cols-3'}`}>
        {view.credit_limit > 0 && (
          <Secao className="cartao luz p-5 flex items-center gap-5">
            <Mostrador fracao={view.credit_usage} rotulo={`${Math.round(view.credit_usage * 100)}% do limite dos cartões em uso`} />
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-xs font-bold text-slate-500"><CreditCard size={15} strokeWidth={1.8} className="shrink-0 text-slate-400" /> Limite em uso</p>
              <p className="mt-2 text-lg leading-tight tracking-tight text-brand-950 tabular-nums">{fmtBRL(view.credit_owed)}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">de {fmtBRL(view.credit_limit)}. Livre: {fmtBRL(view.credit_available)}.</p>
            </div>
          </Secao>
        )}
        <StatTile
          icon={CalendarClock}
          label="Próxima fatura"
          value={proxima ? fmtBRL(proxima.amount) : fmtBRL(0)}
          sub={proxima ? `${proxima.connector}${proxima.due_date ? ` · ${quandoVence(proxima.due_date)}` : ''}` : 'nenhuma em aberto'}
        />
        <StatTile icon={CreditCard} label="No cartão, este mês" value={fmtBRL(view.card_month)} sub="compras lançadas" />
        <StatTile icon={Landmark} label="Da conta, este mês" value={fmtBRL(view.bank_out_month)} sub="saídas da conta" />
      </div>

      <PorDia series={view.series || []} />

      {/* Composição: contas, cartões e ativos */}
      <div className="grid gap-4 lg:grid-cols-3 items-start">
        <section className="cartao p-6">
          <div className="flex items-center gap-2 mb-4">
            <p className="text-[13px] text-slate-500">Contas bancárias</p>
          </div>
          <p className="text-2xl font-extrabold tracking-tight text-brand-700 leading-none mb-5">
            {fmtBRL(view.bank_total)}
          </p>
          <div className="space-y-4">
            {bank === 'all'
              ? (view.banks || []).map((b) => (
                  <button
                    key={b.name}
                    onClick={() => setBank(b.item_id)}
                    className="w-full text-left rounded-2xl hover:bg-black/[0.02] p-2 -m-2 transition-colors"
                  >
                    <div className="flex items-center gap-3 mb-1.5">
                      <BankLogo src={b.image} name={b.name} />
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-brand-950 text-sm truncate">{b.name}</p>
                        <p className="text-xs text-slate-500">
                          {b.count} conta{b.count !== 1 ? 's' : ''} · {(b.share * 100).toFixed(1)}%
                        </p>
                      </div>
                      <span className="font-extrabold text-brand-700 text-sm">{fmtBRL(b.total)}</span>
                    </div>
                    <ShareBar pct={b.share} />
                  </button>
                ))
              : (view.accounts || [])
                  .filter((a) => a.type !== 'CREDIT')
                  .map((a) => (
                    <div key={a.id}>
                      <div className="flex items-center gap-3 mb-1.5">
                        <span className="w-9 h-9 rounded-xl bg-black/[0.04] text-slate-500 flex items-center justify-center shrink-0">
                          <Landmark size={15} />
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="font-bold text-brand-950 text-sm truncate">{a.name}</p>
                          {a.number && <p className="text-xs text-slate-500">{a.number}</p>}
                        </div>
                        <span className="font-extrabold text-brand-700 text-sm">{fmtBRL(a.balance)}</span>
                      </div>
                      <ShareBar pct={view.bank_total > 0 ? a.balance / view.bank_total : 0} />
                    </div>
                  ))}
            {(bank === 'all' ? view.banks : view.accounts.filter((a) => a.type !== 'CREDIT')).length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">Nenhuma conta.</p>
            )}
          </div>
        </section>

        <section className="cartao p-6">
          <div className="flex items-center gap-2 mb-4">
            <span className="w-8 h-8 rounded-xl bg-flame-50 text-flame-700 flex items-center justify-center">
              <CreditCard size={15} />
            </span>
            <p className="text-[13px] text-slate-500">Cartões de crédito</p>
          </div>
          <p className="text-2xl font-extrabold tracking-tight text-flame-700 leading-none mb-3">
            {fmtBRL(view.credit_owed)}
          </p>
          {view.credit_limit > 0 && (
            <>
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 mb-1.5">
                <span>{Math.round(view.credit_usage * 100)}% utilizado</span>
                <span>Limite: {fmtBRL(view.credit_limit)}</span>
              </div>
              <ShareBar pct={view.credit_usage} tone="flame" />
            </>
          )}
          <div className="space-y-3 mt-5">
            {(view.cards || []).map((c) => (
              <div key={c.id} className="flex items-center gap-3">
                <BankLogo src={c.image} name={c.connector} size="w-8 h-8" />
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-brand-950 text-sm truncate">{c.name}</p>
                  <p className="text-xs text-slate-500 truncate">
                    {c.number || c.connector}
                    {c.due_date && ` · vence ${diaBR(c.due_date)}`}
                  </p>
                </div>
                <span className="font-extrabold text-flame-700 text-sm shrink-0">{fmtBRL(c.balance)}</span>
              </div>
            ))}
            {(view.cards || []).length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">Nenhum cartão.</p>
            )}
          </div>
        </section>

        <section className="cartao p-6">
          <div className="flex items-center gap-2 mb-4">
            <p className="text-[13px] text-slate-500">Investimentos</p>
            <div className="ml-auto flex rounded-full bg-black/[0.04] p-0.5 text-[11px] font-extrabold">
              <button
                onClick={() => setInvView('class')}
                className={`px-2 py-1 rounded-full transition-colors ${
                  invView === 'class' ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-400'
                }`}
              >
                Classes
              </button>
              <button
                onClick={() => setInvView('inst')}
                className={`px-2 py-1 rounded-full transition-colors ${
                  invView === 'inst' ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-400'
                }`}
              >
                Bancos
              </button>
            </div>
          </div>
          <p className="text-2xl font-extrabold tracking-tight text-brand-700 leading-none mb-5">
            {fmtBRL(view.invest_total)}
          </p>
          <div className="space-y-4">
            {(invRows || []).map((iv) => (
              <div key={iv.name}>
                <div className="flex items-center gap-2 mb-1.5">
                  {invView === 'inst' && <BankLogo src={iv.image} name={iv.name} size="w-6 h-6" />}
                  <span className="flex-1 min-w-0 font-bold text-brand-950 text-sm truncate">
                    {iv.name} <span className="text-slate-400 font-medium">({iv.count})</span>
                  </span>
                  <span className="text-[11px] font-bold text-slate-400 shrink-0">{(iv.share * 100).toFixed(1)}%</span>
                  <span className="font-extrabold text-brand-700 text-sm shrink-0">{fmtBRL(iv.total)}</span>
                </div>
                <ShareBar pct={iv.share} tone="sun" />
              </div>
            ))}
            {(invRows || []).length === 0 && (
              <p className="text-sm text-slate-500 text-center py-4">Sem investimentos.</p>
            )}
          </div>
        </section>
      </div>

      {/* Categorias e faturas */}
      <div className="grid gap-4 lg:grid-cols-2 items-start">
        <Categorias view={view} mes={nomeMes(data.month)} />

        <div className="grid gap-4">
        <section className="cartao overflow-hidden">
          <div className="px-6 py-4 border-b border-black/5">
            <h3 className="text-[15px] font-bold text-brand-950">Contas a pagar (cartões)</h3>
          </div>
          {(view.upcoming || []).length === 0 ? (
            <p className="px-6 py-8 text-sm text-slate-500 text-center">Nenhuma fatura em aberto.</p>
          ) : (
            <div className="divide-y divide-black/5">
              {view.upcoming.map((u, i) => (
                <div key={i} className="px-6 py-3 flex items-center gap-3 text-sm">
                  <CalendarClock size={15} className="text-flame-600 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-brand-950 truncate">{u.connector}</p>
                    <p className="text-xs text-slate-500 truncate">{u.name}</p>
                  </div>
                  {u.due_date && (
                    <span className="text-[11px] font-bold text-slate-400 shrink-0">{diaBR(u.due_date)} · {quandoVence(u.due_date)}</span>
                  )}
                  <span className="font-extrabold text-flame-700 text-xs w-20 text-right shrink-0">{fmtBRL(u.amount)}</span>
                </div>
              ))}
            </div>
          )}
        </section>

      <section className="cartao overflow-hidden">
        <div className="px-6 py-4 border-b border-black/5 flex items-center justify-between">
          <h3 className="text-[15px] font-bold text-brand-950">Contas e cartões</h3>
          <span className="text-[11px] font-bold text-slate-400">{(view.accounts || []).length} no total</span>
        </div>
        <div className="divide-y divide-black/5">
          {(view.accounts || []).map((a) => {
            const Icon = accountIcon(a.type);
            return (
              <div key={a.id} className="px-6 py-3 flex items-center gap-3 text-sm">
                <BankLogo src={a.connector_image} name={a.connector} size="w-8 h-8" />
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-brand-950 truncate">{a.name}</p>
                  <p className="text-xs text-slate-500 truncate flex items-center gap-1">
                    <Icon size={11} /> {a.connector}
                    {a.number ? ` · ${a.number}` : ''}
                  </p>
                </div>
                <span className={`font-extrabold text-sm ${a.type === 'CREDIT' ? 'text-flame-700' : 'text-brand-700'}`}>
                  {fmtBRL(a.balance)}
                </span>
              </div>
            );
          })}
        </div>
      </section>
        </div>
      </div>

      <Lancamentos lista={view.recent} scope={scope} />

      {/* Conexões */}
      <section className="cartao overflow-hidden">
        <div className="px-6 py-4 border-b border-black/5">
          <h3 className="text-[15px] font-bold text-brand-950">Conexões</h3>
        </div>
        <div className="divide-y divide-black/5">
          {data.connectors.map((c) => (
            <div key={c.item_id} className="px-6 py-3 flex items-center gap-3 text-sm">
              <BankLogo src={c.image} name={c.name} size="w-8 h-8" />
              <div className="flex-1 min-w-0">
                <p className="font-bold text-brand-950 truncate">{c.name}</p>
                <p className="text-xs text-slate-500 truncate">
                  {c.account_count} conta{c.account_count !== 1 ? 's' : ''}
                  {c.last_update ? ` · atualizado ${dateBR(c.last_update)}` : ''}
                </p>
              </div>
              {c.generic && (
                <span
                  title="Nome não identificado pela Pluggy — clique no lápis para corrigir"
                  className="text-[10px] font-extrabold text-brand-800 bg-sun-100 px-2 py-0.5 rounded-full shrink-0"
                >
                  renomear
                </span>
              )}
              {c.error && (
                <span className="text-[10px] font-extrabold text-flame-700 bg-flame-50 px-2 py-0.5 rounded-full shrink-0">
                  erro
                </span>
              )}
              <button
                onClick={() => renameItem(c)}
                title="Renomear banco"
                className="p-1.5 rounded-lg text-slate-400 hover:text-brand-700 hover:bg-black/[0.04]"
              >
                <Pencil size={14} />
              </button>
              <button
                onClick={() => openConnect(c.item_id)}
                title="Reconectar / atualizar"
                className="p-1.5 rounded-lg text-slate-400 hover:text-brand-700 hover:bg-black/[0.04]"
              >
                <RefreshCw size={14} />
              </button>
              <button
                onClick={() => removeItem(c.item_id)}
                title="Remover"
                className="p-1.5 rounded-lg text-slate-400 hover:text-flame-600 hover:bg-flame-50"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      </section>

      <p className="text-center text-xs text-slate-500 pt-1">
        Dados atualizados em {new Date(data.generated_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.
      </p>

      {connectModal}
    </div>
  );
}

function LockHeader({ onLock }) {
  return (
    <div className="max-w-lg mx-auto flex justify-end mb-3">
      <button
        onClick={onLock}
        className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-400 hover:text-brand-800 transition-colors"
      >
        <LockKeyhole size={14} /> Bloquear
      </button>
    </div>
  );
}


/* --------------------------------- Raiz ---------------------------------- */

export default function Finance({ onAuthError }) {
  const [status, setStatus] = useState(null);
  const [unlocked, setUnlocked] = useState(() => Boolean(getFinanceToken()));
  const toast = useToast();

  const loadStatus = useCallback(async () => {
    try {
      const s = await api.financeStatus();
      setStatus(s);
      return s;
    } catch (err) {
      if (!onAuthError(err)) toast(err.message, 'error');
      return null;
    }
  }, [onAuthError, toast]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const lock = useCallback(() => {
    setFinanceToken('');
    setUnlocked(false);
  }, []);

  if (!status) return <p className="p-6 text-sm text-slate-500">Carregando…</p>;

  // Primeira vez: criar o PIN.
  if (!status.has_pin) {
    return (
      <PinScreen
        mode="create"
        toast={toast}
        onDone={async () => {
          setUnlocked(true);
          await loadStatus();
        }}
      />
    );
  }

  // Tem PIN, mas a aba está bloqueada nesta sessão.
  if (!unlocked) {
    return (
      <PinScreen
        mode="unlock"
        toast={toast}
        onDone={async () => {
          setUnlocked(true);
          await loadStatus();
        }}
      />
    );
  }

  return <Dashboard status={status} onLock={lock} onReload={loadStatus} toast={toast} />;
}

import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { FileText, Layers, KanbanSquare, Settings as SettingsIcon, LogOut, Users, ChartColumn, MousePointerClick, MessagesSquare, Wallet, Sun, Moon, Puzzle, ReceiptText, Mail, Search, Menu, X, Printer, SunMedium } from 'lucide-react';
import Hoje from './components/Hoje';
import Login from './components/Login';
import { IdealMark } from './ideal/mark';
import UserPicker from './components/UserPicker';
import PilulaMenu from './components/PilulaMenu';
import { ToastProvider } from './components/Toast';
import { getToken, getUser, clearToken, sairDoSistema, AuthError } from './api';
import { PainelProvider, usePainel } from './painel';
import { useNovosEmails, useVigiaDeEmails } from './correio';
import { irPara, useRota } from './rota';
import { isDark, toggleTheme } from './theme';
import { useCelular } from './useCelular';

// O que se usa o dia inteiro vem primeiro e sem título; o resto, pelo assunto.
const GRUPOS = [
  {
    nome: '',
    itens: [
      { id: 'hoje', label: 'Hoje', icon: SunMedium },
      { id: 'atendimento', label: 'Atendimento', icon: MessagesSquare },
      { id: 'board', label: 'Pedidos', icon: KanbanSquare },
      { id: 'clients', label: 'Clientes', icon: Users }
    ]
  },
  {
    nome: 'Vendas',
    itens: [
      { id: 'quotes', label: 'Orçamento', icon: FileText },
      { id: 'notas', label: 'Notas fiscais', icon: ReceiptText },
      { id: 'emails', label: 'E-mails', icon: Mail }
    ]
  },
  {
    nome: 'Produção',
    itens: [
      { id: 'mimaki', label: 'Mimaki', icon: Printer },
      { id: 'site-plates', label: 'Placas do site', icon: Layers }
    ]
  },
  {
    nome: 'Gestão',
    itens: [
      { id: 'dashboard', label: 'Faturamento', icon: ChartColumn },
      { id: 'finance', label: 'Finanças', icon: Wallet },
      { id: 'leads', label: 'Leads do site', icon: MousePointerClick }
    ]
  }
];
// Mexidas de vez em quando: ficam no rodapé do menu, só com o ícone.
const SISTEMA = [
  { id: 'settings', label: 'Configurações', icon: SettingsIcon },
  { id: 'extension', label: 'Extensão do WhatsApp', icon: Puzzle }
];
const TABS = [...GRUPOS.flatMap((g) => g.itens), ...SISTEMA];
const NO_RODAPE = ['hoje', 'atendimento', 'board', 'notas'].map((id) => TABS.find((t) => t.id === id));

// Só a tela inicial vem no pacote principal. As outras são baixadas à parte: quem abre
// o sistema não espera por Notas, Finanças etc.
const LOADERS = {
  board: () => import('./components/Board'),
  atendimento: () => import('./components/Atendimento'),
  mimaki: () => import('./components/Mimaki'),
  clients: () => import('./components/Clients'),
  dashboard: () => import('./components/Faturamento'),
  quotes: () => import('./components/Quotes'),
  notas: () => import('./components/Notas'),
  leads: () => import('./components/Leads'),
  emails: () => import('./components/Emails'),
  'site-plates': () => import('./components/SitePlates'),
  extension: () => import('./components/Extension'),
  finance: () => import('./components/Finance'),
  settings: () => import('./components/Settings'),
  ideal: () => import('./ideal/Ideal')
};
const PAGES = { hoje: Hoje, ...Object.fromEntries(Object.entries(LOADERS).map(([id, load]) => [id, lazy(load)])) };
const Ideal = PAGES.ideal;
const NotasCelular = lazy(() => import('./components/NotasCelular'));

const BuscaGeral = lazy(() => import('./components/BuscaGeral'));
const Atalhos = lazy(() => import('./components/Atalhos'));
const atalhoBusca = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K';

// Adianta o download de uma aba (ao passar o mouse no menu, ou com o navegador ocioso).
// Falha de rede aqui não importa: a aba tenta de novo quando for aberta.
const preload = (id) => LOADERS[id]?.().catch(() => {});

// Hora e data de hoje, no topo.
function Relogio() {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setAgora(new Date()), 20000);
    return () => clearInterval(t);
  }, []);
  const dia = agora.toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '');
  return (
    <p className="hidden lg:flex items-baseline gap-2.5 px-2 text-[13px] text-slate-500 whitespace-nowrap" title={agora.toLocaleDateString('pt-BR', { dateStyle: 'full' })}>
      {dia}
      <span className="font-mono text-brand-950">{agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
    </p>
  );
}

// Quantos itens esperam alguém naquela tela. Em Pedidos, só os atrasados.
function useAvisos() {
  const { painel } = usePainel();
  const emails = { n: useNovosEmails(), texto: 'novos' };
  if (!painel) return { emails };
  return {
    emails,
    atendimento: { n: painel.fila.length, texto: 'esperando resposta', urgente: painel.fila.some((i) => i.tipo === 'pergunta') },
    board: { n: painel.pedidos.atrasados, texto: 'atrasados' }
  };
}

function Aviso({ id, ponto = false }) {
  const aviso = useAvisos()[id];
  if (!aviso?.n) return null;
  const titulo = `${aviso.n} ${aviso.texto}`;
  if (ponto) return <span title={titulo} className={`absolute top-1 right-1.5 w-2 h-2 rounded-full ring-2 ring-white ${aviso.urgente ? 'bg-flame-600' : 'bg-slate-400'}`} />;
  return (
    <span title={titulo} aria-label={titulo} className={`nav-aviso ${aviso.urgente ? 'urgente' : ''}`}>
      {aviso.n > 99 ? '99+' : aviso.n}
    </span>
  );
}

function saudacao() {
  const h = new Date().getHours();
  const nome = getUser().split(' ')[0];
  return `${h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}${nome ? `, ${nome}` : ''}`;
}

// Aparece só se a aba demorar a chegar (rede lenta); em geral ela já está em cache.
function PageLoading() {
  return (
    <div className="h-full flex items-center justify-center text-xs font-medium text-slate-400" role="status">
      Carregando…
    </div>
  );
}

export default function App() {
  const [authed, setAuthed] = useState(() => Boolean(getToken()));
  const { aba } = useRota();
  const tab = TABS.some((t) => t.id === aba) ? aba : 'hoje';
  const setTab = useCallback((id) => {
    irPara(id);
    setMenu(false);
  }, []);
  const [, setQuem] = useState(getUser); // a saudação acompanha a troca de usuário
  const [menu, setMenu] = useState(false); // celular: "Mais"
  const [busca, setBusca] = useState(false);
  const [buscaUsada, setBuscaUsada] = useState(false); // só baixa a busca no primeiro uso
  const fecharBusca = useCallback(() => setBusca(false), []);
  const [atalhos, setAtalhos] = useState(false);
  const abrirAtalhos = useCallback(() => setAtalhos(true), []);
  const fecharAtalhos = useCallback(() => setAtalhos(false), []);
  const abrirBusca = useCallback(() => {
    setBuscaUsada(true);
    setBusca(true);
    setMenu(false);
  }, []);
  // Ideal (app do iPhone): não é uma aba — abre pelo sinal discreto do rodapé e cobre a tela.
  const [idealOpen, setIdealOpen] = useState(false);
  const celular = useCelular();
  const [dark, setDark] = useState(() => isDark());
  useVigiaDeEmails(authed && tab !== 'emails');

  const handleAuthError = useCallback((err) => {
    if (err instanceof AuthError) {
      clearToken();
      setAuthed(false);
      return true;
    }
    return false;
  }, []);

  useEffect(() => {
    const f = () => setQuem(getUser());
    window.addEventListener('classul-user-changed', f);
    return () => window.removeEventListener('classul-user-changed', f);
  }, []);

  useEffect(() => {
    const f = () => setDark(isDark());
    window.addEventListener('classul-theme-changed', f);
    return () => window.removeEventListener('classul-theme-changed', f);
  }, []);

  useEffect(() => {
    document.title = `${TABS.find((t) => t.id === tab)?.label} · Classul`;
  }, [tab]);

  useEffect(() => {
    if (!authed || idealOpen) return undefined;
    const f = (e) => {
      if (e.key === '?' && !e.target.closest?.('input, textarea, select, [contenteditable]') && !document.querySelector('[role="dialog"], [role="menu"]')) {
        e.preventDefault();
        abrirAtalhos();
        return;
      }
      if (e.key.toLowerCase() !== 'k' || !(e.metaKey || e.ctrlKey)) return;
      e.preventDefault();
      // com um pedido ou cliente aberto, a busca não pode cobrir o que está sendo digitado
      if (busca) fecharBusca();
      else if (!document.querySelector('[role="dialog"]')) abrirBusca();
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [authed, idealOpen, busca, abrirBusca, fecharBusca, abrirAtalhos]);

  // Com a tela inicial pronta e o navegador parado, busca as outras abas uma a uma:
  // a troca de aba fica instantânea sem atrasar a abertura.
  useEffect(() => {
    // no plano de dados do celular, cada aba é baixada só quando for aberta
    if (!authed || celular || navigator.connection?.saveData) return undefined;
    let cancelled = false;
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1200));
    const fila = Object.keys(LOADERS).filter((id) => id !== 'ideal');
    const proxima = () => {
      if (cancelled || !fila.length) return;
      Promise.resolve(preload(fila.shift())).then(() => idle(proxima));
    };
    idle(proxima);
    return () => {
      cancelled = true;
    };
  }, [authed, celular]);

  useEffect(() => {
    if (!authed) {
      setTab('hoje');
      setIdealOpen(false);
      setBusca(false);
    }
  }, [authed, setTab]);

  if (!authed) {
    return <Login onSuccess={() => setAuthed(true)} />;
  }

  if (celular && tab === 'notas') {
    return (
      <ToastProvider>
        <Suspense fallback={<PageLoading />}>
          <NotasCelular onAuthError={handleAuthError} onSair={() => setTab('hoje')} />
        </Suspense>
      </ToastProvider>
    );
  }

  const sair = () => {
    sairDoSistema();
    setAuthed(false);
  };
  const trocarTema = () => toggleTheme();
  const Page = PAGES[tab];
  const titulo = tab === 'hoje' ? saudacao() : TABS.find((t) => t.id === tab).label;

  return (
    <ToastProvider>
      <PainelProvider onAuthError={handleAuthError}>
      <div className="backdrop" aria-hidden="true" />
      {/* Moldura de vidro: barra lateral em bloco branco + área de conteúdo. */}
      <div className="relative h-dvh p-0 md:p-3">
        {/* O vidro é uma camada irmã, não um pai: backdrop-filter num ancestral
            viraria âncora de position:fixed e deslocaria o cartão arrastado. */}
        <div className="frame hidden md:block absolute inset-3 rounded-[2.5rem]" aria-hidden="true" />
        <div className="relative z-[1] h-full md:p-3 flex flex-col md:flex-row md:gap-3">
          <aside className="rail-in z-30 shrink-0 w-[68px] xl:w-[214px] rounded-[1.9rem] bg-white border border-black/5 shadow-sm hidden md:flex flex-col py-4 xl:py-5">
            <div className="flex items-center justify-center xl:justify-start gap-2.5 px-3 xl:px-5 shrink-0">
              <img src="/logo.png" alt="Classul" title="Classul · Gestão de Pedidos" className="w-10 h-10 object-contain shrink-0" />
              <div className="hidden xl:block leading-none">
                <p className="text-[15px] font-extrabold tracking-tight text-brand-950">Classul</p>
                <p className="mt-1 text-[10px] font-medium text-slate-400">Gestão de pedidos</p>
              </div>
            </div>

            <nav aria-label="Menu" className="relative mt-4 flex-1 min-h-0 overflow-y-auto flex flex-col px-3 [scrollbar-width:none]">
              <PilulaMenu aba={tab} />
              {GRUPOS.map((g, i) => (
                <div key={g.nome} role="group" aria-label={g.nome || 'Dia a dia'} className={i ? 'mt-2 pt-2 border-t border-black/5 xl:mt-0 xl:pt-0 xl:border-0' : ''}>
                  {g.nome && <p className="hidden xl:block px-4 pt-3.5 pb-1 text-[11px] font-medium text-slate-400">{g.nome}</p>}
                  {g.itens.map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      onClick={() => setTab(id)}
                      onMouseEnter={() => preload(id)}
                      onFocus={() => preload(id)}
                      title={label}
                      aria-label={label}
                      aria-current={tab === id ? 'page' : undefined}
                      className={`nav-item w-full shrink-0 justify-center xl:justify-start xl:pl-4 xl:pr-2 ${tab === id ? 'is-active' : ''}`}
                    >
                      <Icon size={17} strokeWidth={1.6} className="shrink-0" />
                      <span className="hidden xl:inline">{label}</span>
                      <span className="hidden xl:contents"><Aviso id={id} /></span>
                      <span className="xl:hidden"><Aviso id={id} ponto /></span>
                    </button>
                  ))}
                </div>
              ))}
            </nav>

            <div className="mt-3 pt-3 mx-3 border-t border-black/5 flex flex-col items-center xl:items-stretch gap-2 shrink-0">
              <UserPicker onAuthError={handleAuthError} rail />
              <div className="flex flex-col xl:flex-row items-center justify-between gap-1">
                {SISTEMA.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    onClick={() => setTab(id)}
                    onMouseEnter={() => preload(id)}
                    title={label}
                    aria-label={label}
                    aria-current={tab === id ? 'page' : undefined}
                    className={`w-9 h-9 flex items-center justify-center rounded-full transition-colors ${tab === id ? 'bg-brand-600 text-white' : 'text-slate-500 hover:text-brand-950 hover:bg-black/[0.05]'}`}
                  >
                    <Icon size={16} strokeWidth={1.6} />
                  </button>
                ))}
                <button
                  onClick={sair}
                  title="Sair"
                  aria-label="Sair"
                  className="w-9 h-9 flex items-center justify-center rounded-full text-slate-400 hover:text-flame-600 hover:bg-flame-50 transition-colors"
                >
                  <LogOut size={16} strokeWidth={1.6} />
                </button>
                {/* Entrada discreta para a área pessoal. */}
                <button
                  onClick={() => setIdealOpen(true)}
                  onMouseEnter={() => preload('ideal')}
                  aria-label="Área pessoal"
                  className="group p-1.5 text-slate-400 hover:text-brand-900 transition-colors"
                >
                  <IdealMark
                    columns={22}
                    className="w-7 opacity-40 group-hover:opacity-100 group-hover:scale-110 transition-all duration-500"
                    style={{ fill: 'currentColor' }}
                  />
                </button>
              </div>
            </div>
          </aside>

          <div className="flex-1 min-w-0 min-h-0 flex flex-col">
            {/* Topo: o título da tela, a busca geral, a hora e o tema. */}
            <header className="shrink-0 flex items-center gap-2 md:gap-3 px-4 md:px-6 pt-3 md:pt-1.5 pb-2.5">
              <h1 className="titulo-tela truncate mr-auto">{titulo}</h1>
              <Relogio />
              <button onClick={abrirBusca} className="pill hidden md:inline-flex w-60 xl:w-72 gap-3 px-4 text-[13px] text-slate-500 hover:text-brand-950 transition-colors">
                <Search size={16} strokeWidth={1.7} className="shrink-0" />
                <span className="truncate">Buscar em tudo</span>
                <kbd className="ml-auto font-mono text-[11px] text-slate-400 whitespace-nowrap">{atalhoBusca}</kbd>
              </button>
              <button onClick={abrirBusca} aria-label="Buscar em tudo" className="md:hidden orb orb-ghost">
                <Search size={17} strokeWidth={1.7} />
              </button>
              <button onClick={trocarTema} title={dark ? 'Modo claro' : 'Modo escuro'} aria-label={dark ? 'Modo claro' : 'Modo escuro'} className="orb hidden md:inline-flex">
                {dark ? <Sun size={16} strokeWidth={1.6} /> : <Moon size={16} strokeWidth={1.6} />}
              </button>
            </header>

            <main key={tab} className="flex-1 min-h-0 overflow-y-auto md:rounded-[1.5rem]">
              <Suspense fallback={<PageLoading />}>
                <Page onAuthError={handleAuthError} />
              </Suspense>
            </main>
          </div>

          {/* Celular: as telas mais usadas ao alcance do polegar; o resto em "Mais". */}
          <nav aria-label="Menu" className="barra-celular md:hidden shrink-0 grid grid-cols-5 bg-white border-t border-black/5 px-1">
            {NO_RODAPE.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                aria-current={tab === id && !menu ? 'page' : undefined}
                className={`relative min-h-15 flex flex-col items-center justify-center gap-1 text-[11px] ${tab === id && !menu ? 'font-extrabold text-brand-950' : 'font-medium text-slate-500'}`}
              >
                <Icon size={21} strokeWidth={tab === id && !menu ? 2.1 : 1.6} />
                {id === 'notas' ? 'Notas' : label}
                <Aviso id={id} ponto />
              </button>
            ))}
            <button
              onClick={() => setMenu((m) => !m)}
              aria-expanded={menu}
              className={`min-h-15 flex flex-col items-center justify-center gap-1 text-[11px] ${menu || !NO_RODAPE.some((t) => t.id === tab) ? 'font-extrabold text-brand-950' : 'font-medium text-slate-500'}`}
            >
              {menu ? <X size={21} strokeWidth={2} /> : <Menu size={21} strokeWidth={1.6} />}
              Mais
            </button>
          </nav>

          {menu && (
            <div className="md:hidden absolute inset-x-0 top-0 bottom-15 z-30 bg-brand-950/60 flex flex-col justify-end" onClick={(e) => e.target === e.currentTarget && setMenu(false)}>
              <div className="bg-white rounded-t-3xl p-4 max-h-[85%] overflow-y-auto">
                <div className="flex items-center justify-between mb-3">
                  <button onClick={trocarTema} className="min-h-11 flex items-center gap-2 text-sm font-bold text-slate-600">
                    {dark ? <Sun size={17} /> : <Moon size={17} />} {dark ? 'Modo claro' : 'Modo escuro'}
                  </button>
                  <UserPicker onAuthError={handleAuthError} />
                </div>
                {[...GRUPOS, { nome: 'Sistema', itens: SISTEMA }].map((g) => (
                  <div key={g.nome} className="mb-3">
                    {g.nome && <p className="text-xs font-medium text-slate-500 mb-1.5">{g.nome}</p>}
                    <div className="grid grid-cols-2 gap-1.5">
                      {g.itens.map(({ id, label, icon: Icon }) => (
                        <button
                          key={id}
                          onClick={() => setTab(id)}
                          aria-current={tab === id ? 'page' : undefined}
                          className={`min-h-12 flex items-center gap-2.5 rounded-2xl px-3.5 text-left text-[13px] font-bold ${tab === id ? 'bg-brand-600 text-white' : 'bg-brand-50 text-brand-950'}`}
                        >
                          <Icon size={17} strokeWidth={1.7} className="shrink-0" /> {label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
                <div className="flex items-center justify-between pt-1">
                  <button onClick={sair} className="min-h-11 flex items-center gap-2 text-sm font-bold text-flame-600">
                    <LogOut size={16} /> Sair
                  </button>
                  <button
                    onClick={() => {
                      setMenu(false);
                      setIdealOpen(true);
                    }}
                    aria-label="Área pessoal"
                    className="p-3 text-slate-400"
                  >
                    <IdealMark columns={22} className="w-7 opacity-40" style={{ fill: 'currentColor' }} />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {buscaUsada && (
        <Suspense fallback={null}>
          <BuscaGeral aberta={busca} onFechar={fecharBusca} telas={TABS} onIr={setTab} onAtalhos={abrirAtalhos} onAuthError={handleAuthError} />
        </Suspense>
      )}
      {atalhos && (
        <Suspense fallback={null}>
          <Atalhos onFechar={fecharAtalhos} />
        </Suspense>
      )}

      {idealOpen && (
        <Suspense fallback={null}>
          <Ideal onAuthError={handleAuthError} onExit={() => setIdealOpen(false)} />
        </Suspense>
      )}
      </PainelProvider>
    </ToastProvider>
  );
}

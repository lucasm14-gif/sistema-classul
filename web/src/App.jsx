import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { FileText, Layers, KanbanSquare, Settings as SettingsIcon, LogOut, Archive, Users, ChartColumn, MousePointerClick, MessagesSquare, Wallet, Sun, Moon, Puzzle, Inbox as InboxIcon, ReceiptText, Clock3, Mail, Sparkles, Search, Menu, X, Printer } from 'lucide-react';
import Board from './components/Board';
import Login from './components/Login';
import { IdealMark } from './ideal/mark';
import UserPicker from './components/UserPicker';
import PilulaMenu from './components/PilulaMenu';
import { ToastProvider } from './components/Toast';
import { getToken, clearToken, sairDoSistema, AuthError } from './api';
import { isDark, toggleTheme } from './theme';
import { useCelular } from './useCelular';

// O menu segue o caminho do pedido: produzir, vender, atender, administrar.
const GRUPOS = [
  {
    nome: 'Produção',
    itens: [
      { id: 'board', label: 'Pedidos', icon: KanbanSquare },
      { id: 'mimaki', label: 'Mimaki', icon: Printer },
      { id: 'clients', label: 'Clientes', icon: Users },
      { id: 'archived', label: 'Arquivados', icon: Archive }
    ]
  },
  {
    nome: 'Vendas',
    itens: [
      { id: 'quotes', label: 'Orçamento', icon: FileText },
      { id: 'notas', label: 'Notas fiscais', icon: ReceiptText },
      { id: 'dashboard', label: 'Faturamento', icon: ChartColumn },
      { id: 'finance', label: 'Finanças', icon: Wallet }
    ]
  },
  {
    nome: 'Atendimento',
    itens: [
      { id: 'emails', label: 'E-mails', icon: Mail },
      { id: 'inbox', label: 'Recebidos', icon: InboxIcon },
      { id: 'site-plates', label: 'Placas do site', icon: Layers },
      { id: 'leads', label: 'Leads', icon: MousePointerClick },
      { id: 'agentes', label: 'Agentes', icon: Sparkles },
      { id: 'testes', label: 'Testar atendente', icon: MessagesSquare }
    ]
  },
  {
    nome: 'Sistema',
    itens: [
      { id: 'extension', label: 'Extensão', icon: Puzzle },
      { id: 'settings', label: 'Configurações', icon: SettingsIcon }
    ]
  }
];
const TABS = GRUPOS.flatMap((g) => g.itens);
const NO_RODAPE = ['board', 'clients', 'quotes', 'notas'].map((id) => TABS.find((t) => t.id === id));

// A aba fica no endereço (#clients): recarregar mantém a tela e o botão voltar funciona.
const abaDoEndereco = () => {
  const id = window.location.hash.slice(1);
  return TABS.some((t) => t.id === id) ? id : 'board';
};

// Só o quadro de pedidos (a tela inicial) vem no pacote principal. As outras abas
// são baixadas à parte: quem abre o sistema não espera por Notas, Finanças etc.
const LOADERS = {
  agentes: () => import('./components/Agentes'),
  testes: () => import('./components/TestarAtendente'),
  mimaki: () => import('./components/Mimaki'),
  clients: () => import('./components/Clients'),
  dashboard: () => import('./components/Faturamento'),
  quotes: () => import('./components/Quotes'),
  notas: () => import('./components/Notas'),
  leads: () => import('./components/Leads'),
  emails: () => import('./components/Emails'),
  inbox: () => import('./components/Inbox'),
  'site-plates': () => import('./components/SitePlates'),
  extension: () => import('./components/Extension'),
  finance: () => import('./components/Finance'),
  archived: () => import('./components/Archived'),
  settings: () => import('./components/Settings'),
  ideal: () => import('./ideal/Ideal')
};
const PAGES = Object.fromEntries(Object.entries(LOADERS).map(([id, load]) => [id, lazy(load)]));
const Ideal = PAGES.ideal;
const NotasCelular = lazy(() => import('./components/NotasCelular'));

const BuscaGeral = lazy(() => import('./components/BuscaGeral'));
const atalhoBusca = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K';

// Adianta o download de uma aba (ao passar o mouse no menu, ou com o navegador ocioso).
// Falha de rede aqui não importa: a aba tenta de novo quando for aberta.
const preload = (id) => LOADERS[id]?.().catch(() => {});

// Pílula do topo: círculo preto com relógio + hora e data de hoje.
function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 20000);
    return () => clearInterval(t);
  }, []);
  const hora = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const dia = now.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' }).replace(/\./g, '');
  return (
    <div className="pill hidden sm:inline-flex pr-5" title={now.toLocaleDateString('pt-BR', { dateStyle: 'full' })}>
      <span className="orb -ml-px">
        <Clock3 size={16} strokeWidth={1.6} />
      </span>
      <span className="ml-3 font-mono text-[13px] text-brand-950">{hora}</span>
      <span className="hidden lg:inline ml-2.5 text-xs font-medium text-slate-400 capitalize whitespace-nowrap">{dia}</span>
    </div>
  );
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
  const [tab, setTabAtual] = useState(abaDoEndereco);
  const setTab = useCallback((id) => {
    if (abaDoEndereco() !== id) window.location.hash = id;
    setTabAtual(id);
    setMenu(false);
  }, []);
  const [menu, setMenu] = useState(false); // celular: "Mais"
  const [busca, setBusca] = useState(false);
  const [buscaUsada, setBuscaUsada] = useState(false); // só baixa a busca no primeiro uso
  const fecharBusca = useCallback(() => setBusca(false), []);
  const abrirBusca = useCallback(() => {
    setBuscaUsada(true);
    setBusca(true);
    setMenu(false);
  }, []);
  // Ideal (app do iPhone): não é uma aba — abre pelo sinal discreto do rodapé e cobre a tela.
  const [idealOpen, setIdealOpen] = useState(false);
  const celular = useCelular();
  const [dark, setDark] = useState(() => isDark());

  const handleAuthError = useCallback((err) => {
    if (err instanceof AuthError) {
      clearToken();
      setAuthed(false);
      return true;
    }
    return false;
  }, []);

  useEffect(() => {
    const f = () => setTabAtual(abaDoEndereco());
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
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
      if (e.key.toLowerCase() !== 'k' || !(e.metaKey || e.ctrlKey)) return;
      e.preventDefault();
      // com um pedido ou cliente aberto, a busca não pode cobrir o que está sendo digitado
      if (busca) fecharBusca();
      else if (!document.querySelector('[role="dialog"]')) abrirBusca();
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [authed, idealOpen, busca, abrirBusca, fecharBusca]);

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
      setTab('board');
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
          <NotasCelular onAuthError={handleAuthError} onSair={() => setTab('board')} />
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

  return (
    <ToastProvider>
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
                <div key={g.nome} role="group" aria-label={g.nome} className={i ? 'mt-2 pt-2 border-t border-black/5 xl:mt-0 xl:pt-0 xl:border-0' : ''}>
                  <p className="hidden xl:block px-4 pt-3 pb-1 text-[11px] font-medium text-slate-400">{g.nome}</p>
                  {g.itens.map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      onClick={() => setTab(id)}
                      onMouseEnter={() => preload(id)}
                      onFocus={() => preload(id)}
                      title={label}
                      aria-label={label}
                      aria-current={tab === id ? 'page' : undefined}
                      className={`nav-item w-full shrink-0 justify-center xl:justify-start xl:px-4 ${tab === id ? 'is-active' : ''}`}
                    >
                      <Icon size={17} strokeWidth={1.6} className="shrink-0" />
                      <span className="hidden xl:inline">{label}</span>
                    </button>
                  ))}
                </div>
              ))}
            </nav>

            <div className="mt-3 pt-3 mx-3 border-t border-black/5 flex flex-col items-center xl:items-stretch gap-2 shrink-0">
              <UserPicker onAuthError={handleAuthError} rail />
              <div className="flex flex-col xl:flex-row items-center justify-between gap-1">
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
            {/* Topo: busca geral + pílulas (hora, tema). */}
            <header className="shrink-0 flex items-center gap-3 px-4 md:px-6 pt-3 md:pt-1 pb-2">
              <img src="/logo.png" alt="Classul" className="md:hidden h-9 w-12 object-contain" />
              <button onClick={abrirBusca} className="pill hidden md:inline-flex w-full max-w-sm gap-3 px-5 text-[13px] font-medium text-slate-500 hover:text-brand-950 transition-colors">
                <Search size={16} strokeWidth={1.7} className="shrink-0" />
                <span className="truncate">Buscar pedido, cliente ou tela</span>
                <kbd className="ml-auto font-mono text-[11px] text-slate-400 whitespace-nowrap">{atalhoBusca}</kbd>
              </button>
              <button onClick={abrirBusca} aria-label="Buscar em tudo" className="md:hidden orb orb-ghost ml-auto">
                <Search size={17} strokeWidth={1.7} />
              </button>
              <div className="ml-auto hidden md:flex items-center gap-2">
                <Clock />
                <button
                  onClick={trocarTema}
                  title={dark ? 'Modo claro' : 'Modo escuro'}
                  aria-label={dark ? 'Modo claro' : 'Modo escuro'}
                  className="orb"
                >
                  {dark ? <Sun size={16} strokeWidth={1.6} /> : <Moon size={16} strokeWidth={1.6} />}
                </button>
              </div>
            </header>

            <main key={tab} className="flex-1 min-h-0 overflow-y-auto md:rounded-[1.5rem]">
              {tab === 'board' ? (
                <Board onAuthError={handleAuthError} />
              ) : (
                <Suspense fallback={<PageLoading />}>
                  <Page onAuthError={handleAuthError} />
                </Suspense>
              )}
            </main>
          </div>

          {/* Celular: as telas mais usadas ao alcance do polegar; o resto em "Mais". */}
          <nav aria-label="Menu" className="barra-celular md:hidden shrink-0 grid grid-cols-5 bg-white border-t border-black/5 px-1">
            {NO_RODAPE.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                aria-current={tab === id && !menu ? 'page' : undefined}
                className={`min-h-15 flex flex-col items-center justify-center gap-1 text-[11px] ${tab === id && !menu ? 'font-extrabold text-brand-950' : 'font-medium text-slate-500'}`}
              >
                <Icon size={21} strokeWidth={tab === id && !menu ? 2.1 : 1.6} />
                {id === 'notas' ? 'Notas' : label}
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
                {GRUPOS.map((g) => (
                  <div key={g.nome} className="mb-3">
                    <p className="text-xs font-medium text-slate-400 mb-1.5">{g.nome}</p>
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
          <BuscaGeral aberta={busca} onFechar={fecharBusca} telas={TABS} onIr={setTab} onAuthError={handleAuthError} />
        </Suspense>
      )}

      {idealOpen && (
        <Suspense fallback={null}>
          <Ideal onAuthError={handleAuthError} onExit={() => setIdealOpen(false)} />
        </Suspense>
      )}
    </ToastProvider>
  );
}

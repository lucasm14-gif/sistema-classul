import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Brain, ChartNoAxesColumn, GraduationCap, House, Moon, PenLine, Sun, Volume2, VolumeX } from 'lucide-react';
import { study, Teclas, useCall } from './kit';
import { Rede, somLigado } from './base';
import Hoje from './Hoje';
import Chines from './Chines';
import Enem from './Enem';
import Redacao from './Redacao';
import Memoria from './Memoria';
import Progresso from './Progresso';
import { Atividade, Resumo } from './Sessao';
import { Preparando } from './Exercicios';
import './estudos.css';

// App de estudos do Ideal. Seis páginas para escolher e um palco em tela cheia para
// estudar. Tudo é salvo no sistema: o iPhone vê o mesmo progresso.

const Zhong = ({ size = 22 }) => <span className="est-kai" style={{ fontSize: size, lineHeight: 1 }} aria-hidden="true">中</span>;
const PAGINAS = [
  ['hoje', 'Hoje', House],
  ['chines', 'Chinês', Zhong],
  ['enem', 'ENEM', GraduationCap],
  ['redacao', 'Redação', PenLine],
  ['memoria', 'Memória', Brain],
  ['progresso', 'Progresso', ChartNoAxesColumn]
];
const FONTES = 'https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..800&family=LXGW+WenKai+TC&family=Source+Serif+4:opsz,wght@8..60,400..600&display=swap';
const ler = (k, d) => {
  try {
    return localStorage.getItem(k) || d;
  } catch {
    return d;
  }
};
const guardar = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* sem armazenamento */
  }
};

export default function StudyApp({ onLocked, onVoltar }) {
  const [s, setS] = useState(null);
  // No mesmo dia volta para onde estava; num dia novo, abre em Hoje.
  const [pag, setPag] = useState(() => {
    const [dia, id] = String(ler('idl-est-pag', '')).split(' ');
    return dia === new Date().toDateString().replace(/ /g, '-') && PAGINAS.some(([x]) => x === id) ? id : 'hoje';
  });
  const [ativ, setAtiv] = useState(null);
  const [fim, setFim] = useState(null);
  const [tema, setTema] = useState(() => ler('idl-est-tema', 'noite'));
  const [som, setSom] = useState(somLigado);
  const { error, run } = useCall(onLocked);
  const recarregar = useCallback(() => run(async () => setS(await study('/state'))), [run]);
  useEffect(() => {
    recarregar();
    if (!document.getElementById('est-fontes')) {
      const l = document.createElement('link');
      Object.assign(l, { id: 'est-fontes', rel: 'stylesheet', href: FONTES });
      document.head.append(l);
    }
  }, [recarregar]);
  // Voltou para a aba depois de um tempo: o que venceu nesse meio aparece.
  useEffect(() => {
    let saiu = 0;
    const f = () => {
      if (document.hidden) saiu = Date.now();
      else if (saiu && Date.now() - saiu > 5 * 60000 && !ativ) recarregar();
    };
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [recarregar, ativ]);

  const ir = (p) => {
    setPag(p);
    guardar('idl-est-pag', `${new Date().toDateString().replace(/ /g, '-')} ${p}`);
    document.querySelector('.est-corpo')?.scrollTo?.(0, 0);
  };
  const abrir = useCallback((a) => {
    setFim(null);
    if (a.tipo === 'pagina') {
      setAtiv(null);
      return ir(a.pagina);
    }
    return setAtiv({ ...a, k: Date.now() });
  }, []);
  const fechar = () => {
    setAtiv(null);
    setFim(null);
    recarregar();
  };
  const terminou = (r) => {
    if (r.tipo === 'aula') return fechar(); // a aula já tem a tela de fim dela
    run(async () => setS(await study('/state')));
    setAtiv(null);
    return setFim(r);
  };
  const devidas = { memoria: s ? s.due.filter((c) => c.reps > 0 || c.kind !== 'vocab').length : 0 };
  const props = { s, abrir, onLocked, recarregar };
  const palco = Boolean(s && (ativ || fim));
  const Pagina = { hoje: Hoje, chines: Chines, enem: Enem, redacao: Redacao, memoria: Memoria, progresso: Progresso }[pag];

  return (
    <div className={`est tema-${tema}`}>
      <nav className="est-nav" aria-label="Estudos" inert={palco}>
        <button className="est-voltar" onClick={onVoltar} title="Voltar ao Ideal"><ArrowLeft size={18} /><span>Ideal</span></button>
        <div className="est-nav-pags">
          {PAGINAS.map(([id, nome, Icone]) => (
            <button key={id} aria-current={pag === id ? 'page' : undefined} onClick={() => ir(id)}>
              <Icone size={22} />
              <span>{nome}</span>
              {devidas[id] > 0 && <i aria-label={`${devidas[id]} para rever`}>{devidas[id]}</i>}
            </button>
          ))}
        </div>
        <div className="est-nav-pe">
          <button className="est-icone" onClick={() => (guardar('idl-som', som ? '0' : '1'), setSom(!som))} title={som ? 'Desligar os sons' : 'Ligar os sons'} aria-label={som ? 'Desligar os sons' : 'Ligar os sons'}>{som ? <Volume2 size={19} /> : <VolumeX size={19} />}</button>
          <button className="est-icone" onClick={() => { const t = tema === 'noite' ? 'dia' : 'noite'; setTema(t); guardar('idl-est-tema', t); }} title={tema === 'noite' ? 'Tema claro' : 'Tema escuro'} aria-label={tema === 'noite' ? 'Tema claro' : 'Tema escuro'}>{tema === 'noite' ? <Sun size={19} /> : <Moon size={19} />}</button>
        </div>
      </nav>
      <main className="est-corpo" inert={palco}>
        {error && <p className="est-aviso" role="alert">{error} <button className="est-link" onClick={recarregar}>Tentar de novo</button></p>}
        {s ? <Teclas.Provider value={!palco}><Pagina key={pag} {...props} /></Teclas.Provider> : !error && <Preparando>Abrindo seus estudos…</Preparando>}
      </main>
      {s && ativ && <Rede key={ativ.k} onVoltar={fechar}><Atividade a={ativ} s={s} onLocked={onLocked} onSair={fechar} onFim={terminou} trocar={abrir} /></Rede>}
      {s && fim && <Rede onVoltar={fechar}><Resumo r={fim} s={s} fechar={fechar} abrir={abrir} /></Rede>}
    </div>
  );
}

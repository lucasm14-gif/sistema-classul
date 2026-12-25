import React, { useMemo } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { useKeys } from './kit';
import { Anel, corDe, Hanzi } from './base';
import { etapasDe, minutosDe, nomeDaTrilha } from './Sessao';
import { palavras } from './dados/hsk1';
import { simuladoAberto } from './Enem';

// Hoje: dois cartazes (chinês e a matéria do dia) e um botão em cada. O resto da tela só
// responde "quanto falta" e "o que vem amanhã".

const horas = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}` : `${m} min`);
const chaveDia = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d);

const MARCAS = [1, 3, 0, 4, 2, 2, 0, 3, 1, 4];
const lerGuardado = (k) => {
  try {
    return JSON.parse(localStorage.getItem(k));
  } catch {
    return null;
  }
};

function Cartaz({ trilha, s, abrir, principal }) {
  const L = etapasDe(s, trilha);
  const falta = minutosDe(L);
  const feitas = L.filter((e) => e.feito).length;
  const ch = trilha === 'chines';
  const nome = nomeDaTrilha(trilha, s);
  // Um caractere por dia, entre os que já apareceram ou estão perto de aparecer.
  const hz = palavras[!s.cards.vocab.total ? 0 : (Math.floor(Date.now() / 86400000) * 7) % Math.max(12, Math.min(palavras.length, s.cards.vocab.total + 6))];
  // Gabarito deitado: dez questões, cinco letras. Cada questão feita no dia marca uma coluna.
  const redacao = !ch && !s.plan.enem.weekend && s.plan.enem.area === 'Redação';
  const respondidas = Math.min(10, Math.round((s.plan.enem.questionsDone / Math.max(1, s.plan.enem.questionsGoal || 1)) * 10));
  const tema = redacao && (lerGuardado('idl-essay-tema') || s.curriculum.essayThemes?.[0]?.tema);
  return (
    <section className={`est-poster cad-${ch ? 'cinabrio' : corDe(s.plan.enem.weekend ? '' : s.plan.enem.area)} ${falta ? '' : 'pronto'}`}>
      <header>
        <h2>{nome}</h2>
        <span>{falta ? `${falta} min` : <><Check size={18} /> feito</>}</span>
      </header>
      <div className="est-poster-arte">
        {ch ? (
          <>
            <Hanzi char={[...hz.hanzi][0]} size={208} />
            <p lang="zh-Hans">{hz.hanzi.length > 1 && <b>{hz.hanzi}</b>}<i>{hz.pinyin}</i><span lang="pt-BR">{hz.pt}</span></p>
          </>
        ) : redacao ? (
          <p className="est-pauta"><span>{tema}</span></p>
        ) : (
          <span className="est-gabarito" aria-hidden="true">
            {Array.from({ length: 50 }, (_, k) => <i key={k} className={k % 10 < respondidas && MARCAS[k % 10] === Math.floor(k / 10) ? 'm' : ''}>{'ABCDE'[Math.floor(k / 10)]}</i>)}
          </span>
        )}
      </div>
      <ol>
        {L.map((e) => <li key={e.id} className={e.feito ? 'feita' : ''}><i>{e.feito && <Check size={13} strokeWidth={3} />}</i><b>{e.nome}</b><span>{e.feito ? '' : e.qtd ? `${e.qtd} ${e.un}` : e.un}</span></li>)}
      </ol>
      <button className="est-poster-bt" onClick={() => abrir(falta ? { tipo: 'sessao', trilha } : ch ? { tipo: 'pagina', pagina: 'chines' } : { tipo: 'pagina', pagina: 'enem' })}>
        {falta ? (feitas ? 'Continuar' : 'Começar') : 'Praticar mais'} <ArrowRight size={22} />{principal && <kbd>enter</kbd>}
      </button>
    </section>
  );
}

export default function Hoje({ s, abrir }) {
  const meta = s.prefs.metaMin;
  const feito = s.stats.todayMinutes;
  const pend = ['chines', 'enem'].filter((t) => minutosDe(etapasDe(s, t)));
  useKeys({ Enter: () => pend[0] && abrir({ tipo: 'sessao', trilha: pend[0] }) }, [s]);
  const semana = useMemo(() => {
    const m = Object.fromEntries((s.stats.days || []).map((d) => [d.day, d.ms / 60000]));
    return Array.from({ length: 7 }, (_, k) => {
      const d = new Date(Date.now() - (6 - k) * 86400000);
      return { k: chaveDia(d), nome: d.toLocaleDateString('pt-BR', { weekday: 'short', timeZone: 'America/Sao_Paulo' }).slice(0, 3), min: Math.round(m[chaveDia(d)] || 0) };
    });
  }, [s]);
  const teto = Math.max(meta, ...semana.map((d) => d.min));
  const amanha = s.memoria?.previsao?.[1];
  const dias = Math.max(0, Math.ceil((new Date(`${s.curriculum.enemDate}T12:00:00-03:00`) - Date.now()) / 86400000));
  const sim = simuladoAberto();
  const partes = [amanha?.vocab && `${amanha.vocab} ${amanha.vocab === 1 ? 'palavra' : 'palavras'}`, amanha?.conceito && `${amanha.conceito} ${amanha.conceito === 1 ? 'carta' : 'cartas'}`, amanha?.erro && `${amanha.erro} ${amanha.erro === 1 ? 'erro' : 'erros'}`].filter(Boolean);
  return (
    <div className="est-pagina est-hoje">
      <header className="est-hoje-topo">
        <div>
          <p>{new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Sao_Paulo' })}</p>
          <h1>{!pend.length ? 'Tudo feito por hoje' : feito >= meta ? 'Meta batida. Quer mais?' : feito ? `Faltam ${horas(meta - feito)} para a meta` : 'O que vamos aprender hoje?'}</h1>
        </div>
        <Anel fracao={feito / meta} size={84} rotulo={`${feito} de ${meta} minutos hoje`}>{feito}<small>min</small></Anel>
      </header>
      {sim && <button className="est-retomar" onClick={() => abrir({ tipo: 'simulado', continuar: true })}><b>Você tem um simulado em aberto</b><small>{Object.values(sim.resp || {}).filter(Boolean).length} de {sim.refs.length} respondidas. O relógio está parado.</small></button>}
      <div className="est-posteres">
        <Cartaz trilha="chines" s={s} abrir={abrir} principal={pend[0] === 'chines'} />
        <Cartaz trilha="enem" s={s} abrir={abrir} principal={pend[0] === 'enem'} />
      </div>
      <div className="est-tira">
        <section>
          <h3>Sua semana</h3>
          <ul className="est-semana">
            {semana.map((d, i) => <li key={d.k} className={i === 6 ? 'hoje' : ''} title={`${d.min} min`}><span><i style={{ height: `${(d.min / teto) * 100}%` }} className={d.min >= meta ? 'cheio' : ''} /></span><small>{d.nome}</small></li>)}
          </ul>
        </section>
        <section>
          <h3>Sequência</h3>
          <p className="est-num">{s.stats.streak}<small>{s.stats.streak === 1 ? 'dia' : 'dias'}</small></p>
          <p className="est-nota">{feito ? 'O dia de hoje já conta.' : s.stats.streak ? 'Estude hoje para não perder.' : 'Começa com a sessão de hoje.'}</p>
        </section>
        <section>
          <h3>Amanhã</h3>
          <p className="est-num">{(amanha?.vocab || 0) + (amanha?.conceito || 0) + (amanha?.erro || 0)}<small>para revisar</small></p>
          <p className="est-nota">{partes.join(', ') || 'Nada marcado ainda.'}</p>
        </section>
        <section>
          <h3>Até o ENEM</h3>
          <p className="est-num">{dias}<small>dias</small></p>
          <p className="est-nota">São {Math.floor(dias / 7)} semanas.</p>
        </section>
      </div>
    </div>
  );
}

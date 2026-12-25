import React, { useMemo, useState } from 'react';
import { study, useCall, mmss } from './kit';
import { Bolhas, corDe, CurvaTom, NIVEIS } from './base';
import { TONE_NAMES } from './kit';
import { MOTIVOS } from './Enem';

// Progresso: números que mudam o que você faz amanhã (onde está fraco, se a certeza é
// certeza mesmo, se o ritmo dá para terminar a tempo), as metas e por que o app é assim.

const AREAS = ['Matemática', 'Natureza', 'Humanas', 'Linguagens', 'Redação'];
const pct = (n) => `${Math.round(n * 100)}%`;

function Calor({ days }) {
  const m = Object.fromEntries((days || []).map((d) => [d.day, d.ms / 60000]));
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' });
  const hoje = new Date();
  const recuo = 77 + new Date(`${fmt.format(hoje)}T12:00:00`).getDay();
  const cel = Array.from({ length: recuo + 1 }, (_, i) => {
    const k = fmt.format(new Date(hoje.getTime() - (recuo - i) * 86400000));
    const min = Math.round(m[k] || 0);
    return <i key={k} className={`l${!min ? 0 : min < 15 ? 1 : min < 45 ? 2 : min < 90 ? 3 : 4}`} title={`${k.split('-').reverse().slice(0, 2).join('/')}: ${min} min`} />;
  });
  return <div className="est-calor" role="img" aria-label="Minutos por dia nas últimas 12 semanas">{cel}</div>;
}

export default function Progresso({ s, abrir, onLocked, recarregar }) {
  const m = s.memoria || {};
  const temas = s.curriculum.topics.filter((t) => t.track === 'enem');
  const feitos = temas.filter((t) => s.dominio?.[t.id] >= 1).length;
  const total = (s.stats.days || []).reduce((n, d) => n + d.ms, 0);
  // Ritmo: aulas do ENEM concluídas nos últimos 28 dias contra o que falta até a prova.
  const ritmo = useMemo(() => {
    const dias = Math.max(1, Math.ceil((new Date(`${s.curriculum.enemDate}T12:00:00-03:00`) - Date.now()) / 86400000));
    const rec = s.lessons.filter((l) => l.completed_at && l.track === 'enem' && Date.now() - new Date(l.completed_at) < 28 * 86400000).length;
    const faltam = temas.length - feitos;
    const precisa = faltam / Math.max(1, (dias - 45) / 7); // as últimas 6 semanas ficam para simulados
    return { faltam, porSemana: rec / 4, precisa };
  }, [s]); // eslint-disable-line react-hooks/exhaustive-deps
  const areas = Object.fromEntries((s.stats.byArea || []).map((a) => [a.area, a]));
  const motivos = Object.entries(m.motivos || {}).sort((a, b) => b[1] - a[1]);
  const maxMot = motivos[0]?.[1] || 1;
  const cert = m.certeza || {};
  const tons = [1, 2, 3, 4, 5].filter((t) => m.tons?.[t]?.n);
  return (
    <div className="est-pagina cad-cinza">
      <header className="est-topo"><h1>Progresso</h1><p>{total ? `${Math.round(total / 3600000)} horas de estudo nas últimas semanas.` : 'Os números aparecem conforme você estuda.'}</p></header>
      <div className="est-colunas">
        <section>
          <h2>Constância</h2>
          <Calor days={s.stats.days} />
          <p className="est-nota">{s.stats.streak ? `${s.stats.streak} ${s.stats.streak === 1 ? 'dia seguido' : 'dias seguidos'}. ` : ''}Pouco todo dia vale mais que muito num dia só.</p>
        </section>
        <section>
          <h2>Quanto você lembra</h2>
          {m.retencao != null ? (
            <>
              <p className="est-num">{pct(m.retencao)}<small>das {m.revisoes} revisões do mês</small></p>
              <p className="est-nota">{m.retencao >= 0.95 ? 'Acima de 95%: dá para aumentar as palavras novas por dia.' : m.retencao >= 0.82 ? 'Na faixa ideal, entre 85% e 95%: difícil o bastante para fixar.' : 'Abaixo de 82%: vale diminuir as novidades por alguns dias e deixar assentar.'}</p>
            </>
          ) : <p className="est-nota">Depois das primeiras revisões, aqui aparece quanto fica na memória.</p>}
        </section>
      </div>

      <section>
        <h2>Mapa do ENEM</h2>
        <p className="est-nota">{feitos} de {temas.length} temas. {ritmo.faltam === 0 ? 'Roteiro completo: agora é simulado e revisão.' : ritmo.porSemana >= ritmo.precisa ? `Você faz ${ritmo.porSemana.toFixed(1).replace('.', ',')} aulas por semana e precisa de ${ritmo.precisa.toFixed(1).replace('.', ',')}: dá para terminar antes das últimas 6 semanas.` : `Para terminar 6 semanas antes da prova, faça ${ritmo.precisa.toFixed(1).replace('.', ',')} aulas por semana.${ritmo.porSemana ? ` Hoje são ${ritmo.porSemana.toFixed(1).replace('.', ',')}.` : ''}`}</p>
        <div className="est-mapa">
          {AREAS.map((a) => (
            <div key={a} className={`cad-${corDe(a)}`}>
              <h3>{a}{areas[a]?.answered >= 5 && <small>{pct(areas[a].correct / areas[a].answered)} de acerto</small>}</h3>
              <div>{temas.filter((t) => t.area === a).map((t) => <button key={t.id} className={`n${s.dominio?.[t.id] || 0}`} title={`${t.title}: ${NIVEIS[s.dominio?.[t.id] || 0]}`} aria-label={`${t.title}: ${NIVEIS[s.dominio?.[t.id] || 0]}`} onClick={() => abrir({ tipo: 'aula', topicId: t.id })} />)}</div>
            </div>
          ))}
        </div>
        <p className="est-legenda-mapa">{NIVEIS.map((n, i) => <span key={n}><i className={`n${i}`} />{n}</span>)}</p>
      </section>

      <div className="est-colunas tres">
        <section>
          <h2>Por que você erra</h2>
          {motivos.length ? <ul className="est-barras">{motivos.map(([k, n]) => <li key={k}><span>{MOTIVOS[k]}</span><i><b style={{ width: `${(n / maxMot) * 100}%` }} /></i><em>{n}</em></li>)}</ul> : <p className="est-nota">Ao errar uma questão, marque o motivo. Conteúdo se resolve com aula; leitura e pressa, com treino.</p>}
        </section>
        <section>
          <h2>Certeza de verdade</h2>
          {Object.keys(cert).length ? (
            <ul className="est-barras">{[['certeza', 'Tinha certeza'], ['duvida', 'Em dúvida'], ['chute', 'Chutou']].filter(([k]) => cert[k]).map(([k, r]) => <li key={k}><span>{r}</span><i><b style={{ width: pct(cert[k].ok / cert[k].n) }} /></i><em>{pct(cert[k].ok / cert[k].n)} de {cert[k].n}</em></li>)}</ul>
          ) : <p className="est-nota">Quanto você acerta quando diz que tem certeza. Se for bem menos que 90%, há algo aprendido errado.</p>}
        </section>
        <section>
          <h2>Tons</h2>
          {tons.length ? <ul className="est-tons-stat">{tons.map((t) => <li key={t}><CurvaTom tons={[t]} w={90} h={58} /><b>{pct(m.tons[t].ok / m.tons[t].n)}</b><small>{TONE_NAMES[t]}</small></li>)}</ul> : <p className="est-nota">Depois do primeiro treino, aqui fica o acerto em cada tom.</p>}
        </section>
      </div>
      {s.simulados?.length > 0 && (
        <section>
          <h2>Simulados</h2>
          <ul className="est-lista fina">{[...s.simulados].reverse().map((x) => <li key={x.id}><span>{new Date(x.created_at).toLocaleDateString('pt-BR')}</span><span>{Object.entries(x.areas).map(([a, v]) => `${a} ${v.ok}/${v.n}`).join(', ')}</span><span className="est-mini">{mmss(x.ms / x.n)} por questão</span><b>{x.ok}/{x.n}</b></li>)}</ul>
        </section>
      )}
      <Metas s={s} onLocked={onLocked} recarregar={recarregar} />
      <Metodo />
    </div>
  );
}

function Metas({ s, onLocked, recarregar }) {
  const [p, setP] = useState(s.prefs);
  const { error, run } = useCall(onLocked);
  const mudar = (x) => {
    const n = { ...p, ...x };
    setP(n);
    run(async () => {
      await study('/prefs', n);
      recarregar();
    });
  };
  const Escolha = ({ campo, ops, rot }) => <div className="est-seg claro meio">{ops.map((v) => <button key={v} aria-pressed={p[campo] === v} onClick={() => mudar({ [campo]: v })}>{rot(v)}</button>)}</div>;
  return (
    <section>
      <h2>Metas</h2>
      <div className="est-colunas">
        <div><h3>Tempo por dia</h3><Escolha campo="metaMin" ops={[20, 40, 60, 90, 120]} rot={(v) => (v < 60 ? `${v} min` : v === 90 ? '1h30' : `${v / 60}h`)} /></div>
        <div><h3>Palavras novas de chinês por dia</h3><Escolha campo="novasPorDia" ops={[0, 3, 6, 10, 15]} rot={(v) => v || 'nenhuma'} /></div>
      </div>
      {error && <p className="est-aviso">{error}</p>}
      <p className="est-nota">{p.novasPorDia ? `Nesse ritmo, as palavras do HSK 1 terminam em cerca de ${Math.max(1, Math.ceil(Math.max(0, 154 - s.cards.vocab.total) / p.novasPorDia / 7))} semanas.` : 'Sem palavras novas, a sessão fica só com revisão, aula e tons.'}</p>
    </section>
  );
}

function Metodo() {
  const itens = [
    ['Rever pouco antes de esquecer', 'Palavras, cartas e erros usam o FSRS, o algoritmo atual do Anki, mirando 90% de lembrança. Cada acerto aumenta o intervalo.', 'Cepeda e colegas, 2006: revisão de 317 experimentos'],
    ['Lembrar em vez de reler', 'Tudo aqui pergunta antes de mostrar. O esforço de puxar da memória é o que grava.', 'Roediger e Karpicke, 2006'],
    ['Errar antes de aprender', 'As aulas começam com um chute. Tentar antes, mesmo errando, prepara para a explicação.', 'Richland, Kornell e Kao, 2009'],
    ['Dizer o quanto confia', 'Marcar a certeza separa o que você sabe do que acertou por sorte, e mostra os erros mais teimosos.', 'Butterfield e Metcalfe, 2001'],
    ['Misturar assuntos', 'As questões vêm intercaladas entre matérias e provas. Parece mais difícil e rende mais no dia.', 'Rohrer e Taylor, 2007'],
    ['Exemplo resolvido, depois você', 'Primeiro ver o caminho inteiro, depois completar, depois sozinho.', 'Sweller; Renkl, 2002'],
    ['Ouvir, falar, ler e escrever', 'A mesma palavra volta por caminhos diferentes. Nos tons, você vê a própria voz em cima do modelo.', 'Paivio, dupla codificação; Chun, 1998, curva de entonação'],
    ['Textos que quase dá para entender', 'As histórias usam as palavras do HSK 1, para a língua assentar sem dicionário a cada linha.', 'Nation, leitura extensiva']
  ];
  return (
    <section>
      <h2>Por que é assim</h2>
      <dl className="est-metodo">{itens.map(([t, d, f]) => <div key={t}><dt>{t}</dt><dd>{d}<small>{f}</small></dd></div>)}</dl>
    </section>
  );
}

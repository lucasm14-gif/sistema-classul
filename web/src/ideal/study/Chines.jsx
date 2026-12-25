import React, { useMemo, useState } from 'react';
import { ArrowRight, AudioLines, Check, PenLine } from 'lucide-react';
import { study, useDados, useCall, Say } from './kit';
import { Bolhas, Hanzi, NIVEIS } from './base';
import { palavras, pacotes, pecasDe, frasesCom } from './dados/hsk1';
import { historias, cenas } from './dados/historias';
import { Frase } from './Exercicios';
import { Figura } from './Figuras';

// Figura que resume cada pacote de palavras e cada conversa.
const CAPAS = ['你好', '朋友', '中国', '五', '家', '书', '米饭', '钱', '点', '在', '写', '飞机'];
const CENA = { cafe: '咖啡', taxi: '出租车', colega: '同学', loja: '衣服', familia: '家', livre: '说' };
const HISTORIA = { encontro: '你好', familia: '猫', restaurante: '米饭', roupa: '钱', cinema: '电影', perdido: '医院', telefone: '打电话', chuva: '下雨', professora: '老师', meudia: '上午' };

// Página do chinês: a rota das aulas, as 154 palavras do HSK 1 com a força da memória de
// cada uma, e as quatro práticas (tons, histórias, conversa e escrita).

/** Palavras que ainda não estão no baralho, na ordem do curso. */
export const palavrasNovas = (vocab) => {
  const tem = new Set((vocab || []).map((c) => c.data.hanzi));
  return palavras.filter((p) => !tem.has(p.hanzi));
};
export const comoCartao = ({ hanzi, pinyin, pt }) => ({ kind: 'vocab', hanzi, pinyin, pt });

export function Rota({ s, track, area, abrir }) {
  const temas = s.curriculum.topics.filter((t) => t.track === track && (!area || t.area === area));
  const info = Object.fromEntries(s.lessons.map((l) => [l.topic_id, l]));
  // No chinês a ordem é uma só (fundamentos antes do HSK 1): só a aula do plano fica em destaque.
  const prox = track === 'chines' ? s.plan.chines.lesson?.id : temas.find((t) => !info[t.id]?.completed_at)?.id;
  return (
    <ol className="est-rota">
      {temas.map((t, i) => {
        const n = s.dominio?.[t.id] || 0;
        const l = info[t.id];
        return (
          <li key={t.id} className={`${l?.completed_at ? 'feita' : ''} ${t.id === prox ? 'proxima' : ''}`}>
            <button onClick={() => abrir({ tipo: 'aula', topicId: t.id })}>
              <span className="n">{l?.completed_at ? <Check size={15} /> : i + 1}</span>
              <span className="t">{t.title}</span>
              {t.id === prox ? <span className="est-mini">próxima <ArrowRight size={13} /></span> : l?.completed_at ? <Bolhas itens={[1, 2, 3, 4].map((k) => (k <= n ? 1 : ''))} rotulo={`Domínio: ${NIVEIS[n]}`} /> : null}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export default function Chines({ s, abrir, onLocked, recarregar }) {
  const { dados: vocab, recarregar: denovo } = useDados('/vocab', onLocked);
  const [aberto, setAberto] = useState(null);
  const { busy, error, run } = useCall(onLocked);
  const cartas = useMemo(() => new Map((vocab || []).map((c) => [c.data.hanzi, c])), [vocab]);
  const novas = palavrasNovas(vocab);
  const vez = novas[0] || palavras.at(-1);
  const sabidas = (vocab || []).filter((c) => c.reps > 0);
  const p = s.plan.chines;
  const escrever = sabidas.filter((c) => c.reps > 1).sort((a, b) => a.forca - b.forca).slice(0, 8);

  const aprender = (lista) => run(async () => {
    const cards = await study('/cards', { cards: lista.map(comoCartao) });
    denovo();
    abrir({ tipo: 'novas', cards });
  });
  return (
    <div className="est-pagina cad-cinabrio">
      <section className="est-cartaz">
        <div className="est-cartaz-txt">
          <h1>Chinês</h1>
          <p className="est-cartaz-num"><b>{sabidas.length}</b> de {palavras.length} palavras do HSK 1 na memória</p>
          <div className="est-linha">
            <button className="est-bt" onClick={() => abrir({ tipo: 'sessao', trilha: 'chines' })}>Começar a sessão <ArrowRight size={17} /></button>
            {p.reviewsDue > 0 && <button className="est-bt liso" onClick={() => abrir({ tipo: 'revisar', kind: 'vocab' })}>Só revisar ({p.reviewsDue})</button>}
          </div>
        </div>
        <figure>
          <div className="est-escrever">{[...vez.hanzi].slice(0, 3).map((c, i) => <Hanzi key={vez.hanzi + i} char={c} size={vez.hanzi.length > 1 ? 150 : 210} repetir={i === 0 && vez.hanzi.length === 1} />)}</div>
          <figcaption>{novas.length ? 'A próxima palavra' : 'A última da lista'}: <span className="est-pinyin">{vez.pinyin}</span>, {vez.pt}</figcaption>
        </figure>
      </section>
      {error && <p className="est-aviso" role="alert">{error}</p>}

      <div className="est-colunas">
        <div>
          <section>
            <h2>Palavras</h2>
            <p className="est-nota">Cada quadradinho é uma palavra: quanto mais cheio, mais forte está na memória.</p>
            <ul className="est-pacotes">
              {pacotes.map((pc) => {
                const faltam = pc.palavras.filter((w) => !cartas.has(w.hanzi));
                const abertoAqui = aberto === pc.i;
                return (
                  <li key={pc.i} className={abertoAqui ? 'aberto' : ''}>
                    <button className="est-pacote" aria-expanded={abertoAqui} onClick={() => setAberto(abertoAqui ? null : pc.i)}>
                      <Figura palavra={CAPAS[pc.i]} className="capa" />
                      <b>{pc.nome}</b>
                      <span className="est-forcas">{pc.palavras.map((w) => <i key={w.hanzi} style={{ '--f': cartas.get(w.hanzi)?.reps ? Math.max(0.25, Math.min(1, cartas.get(w.hanzi).stability / 21)) : 0 }} />)}</span>
                      <span className="est-mini">{pc.palavras.length - faltam.length}/{pc.palavras.length}</span>
                    </button>
                    {abertoAqui && (
                      <div className="est-pacote-dentro">
                        <ul className="est-palavras">{pc.palavras.map((w) => <Palavra key={w.hanzi} w={w} card={cartas.get(w.hanzi)} />)}</ul>
                        {faltam.length > 0 && <button className="est-bt p" disabled={busy} onClick={() => aprender(faltam.slice(0, 8))}>Aprender {faltam.length > 8 ? 'as 8 próximas' : faltam.length === 1 ? 'a que falta' : `as ${faltam.length} que faltam`}</button>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
          <section>
            <h2>Conversar com o Hermes</h2>
            <div className="est-cenas">{cenas.map((c) => <button key={c.id} onClick={() => abrir({ tipo: 'conversa', cena: c })}><Figura palavra={CENA[c.id]} className="capa" /><span><b>{c.titulo}</b><small>{c.objetivo}</small></span></button>)}</div>
          </section>
        </div>

        <div>
          <section>
            <h2>Praticar</h2>
            <div className="est-praticas">
              <Pratica Icone={AudioLines} nome="Tons" sub="Ouvir, comparar e falar com a curva da sua voz">
                <button onClick={() => abrir({ tipo: 'tons', modo: 'ouvir' })}>Ouvir</button>
                <button onClick={() => abrir({ tipo: 'tons', modo: 'pares' })}>Pares</button>
                <button onClick={() => abrir({ tipo: 'tons', modo: 'falar' })}>Falar</button>
              </Pratica>
              <Pratica Icone={PenLine} nome="Escrita" sub={escrever.length ? 'Os caracteres que estão mais fracos' : 'Aprenda algumas palavras primeiro'}>
                <button disabled={!escrever.length} onClick={() => abrir({ tipo: 'escrever', cards: escrever })}>Escrever {escrever.length || ''}</button>
              </Pratica>
            </div>
          </section>
          <section>
            <h2>Histórias</h2>
            <ul className="est-lista">
              {historias.map((h) => {
                const conhece = Math.round((h.linhas.flatMap((l) => l.tokens).filter((t) => cartas.get(t)?.reps).length / Math.max(1, h.linhas.flatMap((l) => l.tokens).filter((t) => /\p{Script=Han}/u.test(t)).length)) * 100);
                return (
                  <li key={h.id}><button onClick={() => abrir({ tipo: 'historia', id: h.id })}><Figura palavra={HISTORIA[h.id]} className="capa" /><span className="cresce"><b>{h.titulo}</b><small>{h.sub}</small></span><span className="est-mini">{conhece ? `${conhece}% você já viu` : ''}</span></button></li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>

      <section>
        <h2>Aulas</h2>
        <div className="est-colunas">
          <div><h3>Fundamentos</h3><Rota s={s} track="chines" area="Fundamentos" abrir={abrir} /></div>
          <div><h3>HSK 1</h3><Rota s={s} track="chines" area="HSK 1" abrir={abrir} /></div>
        </div>
      </section>
    </div>
  );
}

const Pratica = ({ Icone, nome, sub, children }) => (
  <div className="est-pratica">
    <Icone size={24} />
    <div><b>{nome}</b><small>{sub}</small></div>
    <div className="est-seg">{children}</div>
  </div>
);

function Palavra({ w, card }) {
  const [ver, setVer] = useState(false);
  const partes = ver ? pecasDe(w.hanzi) : [];
  const f = ver ? frasesCom(w.hanzi)[0] : null;
  return (
    <li>
      <button className="est-palavra" aria-expanded={ver} onClick={() => setVer(!ver)}>
        <span className="fig"><Figura palavra={w.hanzi} /></span>
        <span className="est-kai">{w.hanzi}</span>
        <span className="est-pinyin">{w.pinyin}</span>
        <span className="pt">{w.pt}</span>
        <span className="est-mini">{card?.reps ? `${Math.round((card.forca || 0) * 100)}%` : ''}</span>
      </button>
      <Say text={w.hanzi} size={16} />
      {ver && (
        <div className="est-palavra-dentro">
          {partes.map((p) => <p key={p.c} className="est-nota"><span className="est-kai">{p.c}</span> {p.partes}. {p.gancho}</p>)}
          {f && <Frase f={f} destaque={w.hanzi} />}
        </div>
      )}
    </li>
  );
}

import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, LoaderCircle, Search } from 'lucide-react';
import { study, useCall, useDados, Rich, dm, Say } from './kit';
import { corDe } from './base';
import { baralhos } from './dados/baralhos';
import { MOTIVOS } from './Enem';

// Memória: tudo o que o app não deixa você esquecer, quando cada coisa volta, e os
// baralhos prontos do ENEM (fórmulas, datas, peças da redação).

const nomeDia = (day, i) => (i === 0 ? 'hoje' : i === 1 ? 'amanhã' : new Date(`${day}T12:00:00-03:00`).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }));

function Previsao({ dias }) {
  const [foco, setFoco] = useState(null);
  const tot = dias.map((d) => d.vocab + d.conceito + d.erro);
  const max = Math.max(4, ...tot);
  const f = foco == null ? 0 : foco;
  const d = dias[f];
  return (
    <div className="est-previsao">
      <p className="est-previsao-txt"><b>{tot[f]}</b> {nomeDia(d.day, f)}: {d.vocab} {d.vocab === 1 ? 'palavra' : 'palavras'}, {d.conceito} {d.conceito === 1 ? 'carta' : 'cartas'} e {d.erro} {d.erro === 1 ? 'erro' : 'erros'}</p>
      <ul onMouseLeave={() => setFoco(null)}>
        {dias.map((x, i) => (
          <li key={x.day}><button className={i === f ? 'on' : ''} onMouseEnter={() => setFoco(i)} onFocus={() => setFoco(i)} onClick={() => setFoco(i)} aria-label={`${nomeDia(x.day, i)}: ${tot[i]} revisões`}><span><i style={{ height: `${(tot[i] / max) * 100}%` }} /></span><small>{x.day.slice(8)}</small></button></li>
        ))}
      </ul>
    </div>
  );
}

export default function Memoria({ s, abrir, onLocked, recarregar }) {
  const vocab = useDados('/vocab', onLocked);
  const erros = useDados('/errors', onLocked);
  const [aba, setAba] = useState('palavras');
  const [busca, setBusca] = useState('');
  const [pondo, setPondo] = useState('');
  const { error, run } = useCall(onLocked);
  const hoje = { vocab: s.due.filter((c) => c.kind === 'vocab' && c.reps > 0).length, conceito: s.cards.conceito.due, erro: s.cards.erro.due };
  const guardadas = s.cards.vocab.total + s.cards.conceito.total + s.cards.erro.total;
  const firmes = s.cards.vocab.mature + s.cards.conceito.mature;
  const nada = !hoje.vocab && !hoje.conceito && !hoje.erro;

  const estudar = (b) => {
    setPondo(b.id);
    run(async () => {
      const cards = await study('/cards', { cards: b.cartas.map((c) => ({ kind: 'conceito', ref: c.ref, area: b.area, tema: b.nome, frente: c.frente, verso: c.verso, nota: c.nota })) });
      recarregar();
      // começa pelas novas e pelas que vencem hoje, no máximo 12 por vez
      const vez = cards.filter((c) => c.vence).slice(0, 12);
      if (vez.length) abrir({ tipo: 'revisar', kind: 'conceito', cards: vez });
    }).finally(() => setPondo(''));
  };
  const q = busca.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const bate = (...t) => !q || t.some((x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(q));
  const palavras = useMemo(() => (vocab.dados || []).filter((c) => c.reps > 0).sort((a, b) => a.forca - b.forca), [vocab.dados]);
  const vistas = palavras.filter((c) => bate(c.data.hanzi, c.data.pinyin, c.data.pt));
  const listaErros = (erros.dados || []).filter((c) => bate(c.data.area, c.data.enunciado, c.data.ano, c.data.tema));
  return (
    <div className="est-pagina cad-cinza">
      <header className="est-topo">
        <h1>Memória</h1>
        <p>{guardadas ? `${guardadas} coisas guardadas, ${firmes} já firmes por mais de três semanas.` : 'Aqui fica tudo o que você aprender, com o dia certo de rever.'}</p>
      </header>
      <div className="est-colunas">
        <section>
          <h2>Para rever agora</h2>
          {nada && <p className="est-nota">Nada vencido. Revisar antes da hora rende pouco; aproveite para aprender algo novo.</p>}
          <ul className="est-lista">
            {hoje.vocab > 0 && <li className="cad-cinabrio"><button onClick={() => abrir({ tipo: 'revisar', kind: 'vocab' })}><span><b>{hoje.vocab} {hoje.vocab === 1 ? 'palavra' : 'palavras'}</b><small>de chinês</small></span><ArrowRight size={18} /></button></li>}
            {hoje.conceito > 0 && <li className="cad-azul"><button onClick={() => abrir({ tipo: 'revisar', kind: 'conceito' })}><span><b>{hoje.conceito} {hoje.conceito === 1 ? 'carta' : 'cartas'}</b><small>de aulas e baralhos do ENEM</small></span><ArrowRight size={18} /></button></li>}
            {hoje.erro > 0 && <li className="cad-rosa"><button onClick={() => abrir({ tipo: 'erros' })}><span><b>{hoje.erro} {hoje.erro === 1 ? 'erro' : 'erros'}</b><small>para refazer</small></span><ArrowRight size={18} /></button></li>}
          </ul>
        </section>
        <section>
          <h2>Próximas duas semanas</h2>
          {s.memoria && <Previsao dias={s.memoria.previsao} />}
        </section>
      </div>
      {error && <p className="est-aviso" role="alert">{error}</p>}
      <section>
        <h2>Baralhos do ENEM</h2>
        <p className="est-nota">O que precisa estar na ponta da língua no dia da prova. Doze cartas novas por vez.</p>
        <ul className="est-baralhos">
          {baralhos.map((b) => {
            const tem = s.cards.conceito.baralhos.includes(b.id);
            const vencidas = s.due.filter((c) => c.ref?.startsWith(`b:${b.id}:`)).length;
            return (
              <li key={b.id} className={`cad-${corDe(b.area)}`}>
                <button disabled={Boolean(pondo) || (tem && !vencidas)} onClick={() => estudar(b)}>
                  <b>{b.nome}</b>
                  <span>{b.cartas.length} cartas</span>
                  <em>{pondo === b.id ? <LoaderCircle size={16} className="est-gira" /> : tem ? (vencidas ? `${vencidas} agora` : <><Check size={15} /> em dia</>) : 'Começar'}</em>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <section>
        <div className="est-abas">
          <div role="tablist"><button role="tab" aria-selected={aba === 'palavras'} onClick={() => setAba('palavras')}>Palavras {palavras.length || ''}</button><button role="tab" aria-selected={aba === 'erros'} onClick={() => setAba('erros')}>Caderno de erros {erros.dados?.length || ''}</button></div>
          <label className="est-busca"><Search size={16} /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar" aria-label="Buscar na memória" /></label>
        </div>
        {(vocab.error || erros.error) && <p className="est-aviso">{vocab.error || erros.error}</p>}
        {aba === 'palavras' ? (
          palavras.length ? (
            <ul className="est-memo">
              {vistas.map((c) => (
                <li key={c.id} title={`Volta ${dm(c.due)}`}>
                  <span className="est-kai">{c.data.hanzi}</span><span className="est-pinyin">{c.data.pinyin}</span><span className="pt">{c.data.pt}</span>
                  <span className="est-medidor" role="img" aria-label={`${Math.round(c.forca * 100)}% de chance de lembrar`}><i style={{ width: `${c.forca * 100}%` }} /></span>
                  <Say text={c.data.hanzi} size={15} />
                </li>
              ))}
            </ul>
          ) : <p className="est-nota">As palavras aparecem aqui depois da primeira sessão de chinês, das mais fracas às mais fortes.</p>
        ) : listaErros.length ? (
          <ul className="est-caderno">
            {listaErros.map((c) => (
              <li key={c.id} className={`cad-${corDe(c.data.area)}`}>
                <b>{c.data.fonte === 'enem' ? `ENEM ${c.data.ano}, questão ${c.data.indice}` : <Rich text={String(c.data.enunciado || '').slice(0, 110)} />}</b>
                <span>{c.data.area}{c.data.motivo ? `. ${MOTIVOS[c.data.motivo]}` : ''}</span>
                <small>{c.vence ? 'refazer hoje' : `volta ${dm(c.due)}`}</small>
              </li>
            ))}
          </ul>
        ) : <p className="est-nota">{q ? 'Nada encontrado.' : 'Nenhum erro guardado. Toda questão errada vem para cá e volta até você acertar com segurança.'}</p>}
      </section>
    </div>
  );
}

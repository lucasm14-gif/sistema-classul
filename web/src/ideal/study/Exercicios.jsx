import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Lightbulb, Volume2 } from 'lucide-react';
import { study, speak, useKeys, Say, hasChineseVoice, Rich } from './kit';
import { silabas, conferirPinyin } from './pinyin';
import { AvisoFalhas, CurvaTom, Escrever, Hanzi, ladoGrade, Palco, Retorno, tocar, useSalvar } from './base';
import { palavras, dicionario, frasesCom, pecasDe, ehPonto } from './dados/hsk1';
import { erradasDe } from './dados/figuras';
import { Figura, FiguraCarta, temFigura } from './Figuras';

// Exercícios de chinês. Cada palavra volta de um jeito diferente (ler, ouvir, achar a
// figura, digitar o som, montar a frase, escrever à mão) conforme a memória dela amadurece. Quem dá a nota
// é o acerto, não um botão: errou, volta na mesma sessão e o intervalo encolhe.

const mexer = (a) => {
  const o = [...a];
  for (let i = o.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [o[i], o[j]] = [o[j], o[i]];
  }
  return o;
};
const palavraDe = (card) => dicionario.get(card.data.hanzi) || { ...card.data, pacote: -1 };

/** Três opções erradas parecidas: mesmo assunto e mesmo tamanho primeiro. */
function opcoesPara(w, campo) {
  const vistos = new Set([w[campo]]);
  const perto = mexer(palavras).sort((a, b) => (b.pacote === w.pacote) - (a.pacote === w.pacote) || Math.abs(a.hanzi.length - w.hanzi.length) - Math.abs(b.hanzi.length - w.hanzi.length));
  const outras = [];
  for (const p of perto) {
    if (p.hanzi === w.hanzi || vistos.has(p[campo])) continue;
    vistos.add(p[campo]);
    outras.push(p);
    if (outras.length === 3) break;
  }
  return mexer([w, ...outras]);
}
export const fraseBoa = (w) => mexer(frasesCom(w.hanzi).filter((f) => f.tokens.filter((t) => !ehPonto(t)).length <= 8))[0];

/** Que exercício pedir para um cartão, conforme a memória dele. */
export function exercicioDe(card) {
  if (card.kind === 'conceito') return { tipo: 'lembrar', card };
  const w = palavraDe(card);
  const f = fraseBoa(w);
  const s = card.stability || 0;
  const voz = hasChineseVoice();
  const nivel = card.reps < 2 || s < 2 ? ['figura', 'ouvir', 'ler'] : s < 8 ? ['ouvir', 'digitar', 'nomear', 'montar', 'ler'] : s < 21 ? ['digitar', 'lacuna', 'escrever', 'montar'] : ['escrever', 'montar', 'digitar', 'lacuna'];
  let tipo = nivel[card.reps % nivel.length];
  if (['figura', 'nomear'].includes(tipo) && !temFigura(w.hanzi)) tipo = 'ler';
  if (tipo === 'ouvir' && !voz) tipo = 'ler';
  if ((tipo === 'montar' || tipo === 'lacuna') && !(f && f.tokens.filter((t) => !ehPonto(t)).length >= 3)) tipo = 'digitar';
  return { tipo, card, w, f };
}

/** Errou: a palavra volta por um caminho mais fácil, para sair da sessão lembrada. */
function maisFacil(ex) {
  if (ex.livre || !ex.w) return ex;
  const tipo = { montar: 'lacuna', lacuna: 'ler', digitar: 'ler', escrever: hasChineseVoice() ? 'ouvir' : 'ler', ouvir: 'ler', nomear: 'figura' }[ex.tipo] || ex.tipo;
  return { ...ex, tipo };
}

/** Palavras novas: conhece, reconhece pelo som, e no fim lembra sozinho. */
export function exerciciosNovos(cards) {
  const out = [];
  const voz = hasChineseVoice();
  cards.forEach((card, i) => {
    const w = palavraDe(card);
    out.push({ tipo: 'apresentar', card, w, f: fraseBoa(w) });
    const ant = i > 0 && palavraDe(cards[i - 1]);
    if (ant) out.push({ tipo: voz ? 'ouvir' : 'ler', card: cards[i - 1], w: ant, treino: true });
  });
  const ult = cards.at(-1);
  if (ult) out.push({ tipo: voz ? 'ouvir' : 'ler', card: ult, w: palavraDe(ult), treino: true });
  // A segunda volta liga a palavra à coisa; sem desenho, liga ao português.
  for (const card of mexer(cards)) out.push({ tipo: temFigura(palavraDe(card).hanzi) ? 'figura' : 'ler', card, w: palavraDe(card), treino: true });
  for (const card of mexer(cards)) out.push({ tipo: 'digitar', card, w: palavraDe(card) });
  return out;
}

/* ------------------------------------------------ peças dos exercícios */

function Alternativas({ itens, certa, escolha, onEscolher, hanzi }) {
  useKeys(Object.fromEntries(itens.map((_, k) => [String(k + 1), () => escolha == null && onEscolher(k)])), [escolha, itens]);
  return (
    <div className={`est-opcoes ${hanzi ? 'hz' : ''}`}>
      {itens.map((o, k) => {
        const cls = escolha == null ? '' : k === certa ? 'certa' : k === escolha ? 'errada' : 'fora';
        return (
          <button key={k} className={cls} disabled={escolha != null} onClick={() => onEscolher(k)}>
            <kbd>{k + 1}</kbd>
            <span className={hanzi ? 'est-kai' : ''}>{o}</span>
          </button>
        );
      })}
    </div>
  );
}

function Ouvir({ texto, grande }) {
  useKeys({ r: () => speak(texto) }, [texto]);
  return (
    <div className="est-ouvir">
      <button className={`est-play ${grande ? 'g' : ''}`} onClick={() => speak(texto)} aria-label="Ouvir de novo">
        <Volume2 size={grande ? 42 : 24} />
      </button>
      <button className="est-link" onClick={() => speak(texto, true)}>devagar</button>
    </div>
  );
}

export function Apresentar({ ex }) {
  const { w, f } = ex;
  const chars = [...w.hanzi];
  const partes = pecasDe(w.hanzi);
  useEffect(() => {
    const t = setTimeout(() => speak(w.hanzi), 500);
    return () => clearTimeout(t);
  }, [w.hanzi]);
  return (
    <div className="est-apresentar">
      <p className="est-pede">Palavra nova</p>
      <div className="est-apresentar-topo">
        <Figura palavra={w.hanzi} className="g" />
        <div className="est-escrever">{chars.map((c, i) => <Hanzi key={i} char={c} size={ladoGrade(chars.length, chars.length > 2 ? 130 : chars.length > 1 ? 160 : 200)} />)}</div>
      </div>
      <div className="est-apresentar-som">
        <span className="est-pinyin g">{w.pinyin}</span>
        <CurvaTom tons={silabas(w.pinyin).map((s) => s.tone)} w={70 * silabas(w.pinyin).length + 30} h={64} />
        <Ouvir texto={w.hanzi} />
      </div>
      <h2>{w.pt}</h2>
      {partes.length > 0 && (
        <ul className="est-pecas">
          {partes.map((p) => (
            <li key={p.c}>
              <span className="est-kai">{p.c}</span>
              <span>
                <b>{p.partes}</b>
                {p.gancho}
              </span>
            </li>
          ))}
        </ul>
      )}
      {f && <Frase f={f} destaque={w.hanzi} />}
    </div>
  );
}

/** Frase com cada palavra tocável (som e tradução). */
export function Frase({ f, destaque, pinyin = true, traducao = true, marcas }) {
  const [aberta, setAberta] = useState(null);
  let n = -1;
  return (
    <div className="est-frase">
      <p className="est-kai zh">
        {f.tokens.map((t, i) => {
          if (ehPonto(t)) return <span key={i}>{t}</span>;
          const d = dicionario.get(t);
          const chars = [...t].map((c) => ((n += 1), marcas ? <i key={n} className={marcas[n] ? 'dito' : 'faltou'}>{c}</i> : c));
          return (
            <button key={i} type="button" className={`${t === destaque ? 'alvo' : ''} ${aberta === i ? 'aberta' : ''}`} onClick={() => (setAberta(aberta === i ? null : i), speak(t))}>
              {chars}
              {aberta === i && d && (
                <span className="est-balao">
                  <b>{d.pinyin}</b>
                  {d.pt}
                </span>
              )}
            </button>
          );
        })}
        <Say text={f.zh} rotulo="Ouvir a frase" />
      </p>
      {pinyin && <p className="est-pinyin">{f.pinyin}</p>}
      {traducao && <p className="pt">{f.pt}</p>}
    </div>
  );
}

function Ler({ ex, travado, responder }) {
  const itens = useMemo(() => opcoesPara(ex.w, 'pt'), [ex]);
  const [esc, setEsc] = useState(null);
  const [dica, setDica] = useState(false);
  const certa = itens.indexOf(ex.w);
  return (
    <>
      <p className="est-pede">O que significa?</p>
      <div className="est-alvo est-kai">{ex.w.hanzi}</div>
      <div className="est-dica">
        {dica || travado ? <span className="est-pinyin">{ex.w.pinyin}</span> : (
          <button className="est-link" onClick={() => setDica(true)}>
            <Lightbulb size={14} /> ver o pinyin
          </button>
        )}
      </div>
      <Alternativas itens={itens.map((o) => o.pt)} certa={certa} escolha={esc} onEscolher={(k) => (setEsc(k), responder({ ok: k === certa, dificil: dica }))} />
    </>
  );
}

function OuvirEscolher({ ex, responder }) {
  const itens = useMemo(() => opcoesPara(ex.w, 'hanzi'), [ex]);
  const [esc, setEsc] = useState(null);
  const certa = itens.indexOf(ex.w);
  useEffect(() => {
    const t = setTimeout(() => speak(ex.w.hanzi), 350);
    return () => clearTimeout(t);
  }, [ex]);
  return (
    <>
      <p className="est-pede">Qual palavra você ouviu?</p>
      <Ouvir texto={ex.w.hanzi} grande />
      <Alternativas hanzi itens={itens.map((o) => o.hanzi)} certa={certa} escolha={esc} onEscolher={(k) => (setEsc(k), responder({ ok: k === certa }))} />
    </>
  );
}

function Figuras({ itens, certa, escolha, onEscolher }) {
  useKeys(Object.fromEntries(itens.map((_, k) => [String(k + 1), () => escolha == null && onEscolher(k)])), [escolha, itens]);
  return (
    <div className="est-opcoes est-op-fig">
      {itens.map((o, k) => (
        <button key={o.hanzi} className={escolha == null ? '' : k === certa ? 'certa' : k === escolha ? 'errada' : 'fora'} disabled={escolha != null} onClick={() => onEscolher(k)} aria-label={o.pt}>
          <kbd>{k + 1}</kbd>
          <Figura palavra={o.hanzi} />
          {escolha != null && <span><b className="est-kai">{o.hanzi}</b> {o.pt}</span>}
        </button>
      ))}
    </div>
  );
}

/** Ouve e lê a palavra, e acha a coisa: liga o caractere ao sentido sem passar pelo português. */
function AcharFigura({ ex, responder }) {
  const itens = useMemo(() => mexer([ex.w, ...erradasDe(ex.w, mexer)]), [ex]);
  const [esc, setEsc] = useState(null);
  const certa = itens.indexOf(ex.w);
  useEffect(() => {
    const t = setTimeout(() => speak(ex.w.hanzi), 350);
    return () => clearTimeout(t);
  }, [ex]);
  return (
    <>
      <p className="est-pede">Qual é a figura?</p>
      <div className="est-linha est-alvo-linha">
        <span className="est-alvo est-kai">{ex.w.hanzi}</span>
        <Ouvir texto={ex.w.hanzi} />
      </div>
      <Figuras itens={itens} certa={certa} escolha={esc} onEscolher={(k) => (setEsc(k), responder({ ok: k === certa }))} />
    </>
  );
}

/** Vê a coisa e lembra a palavra. */
function Nomear({ ex, responder }) {
  const itens = useMemo(() => mexer([ex.w, ...erradasDe(ex.w, mexer)]), [ex]);
  const [esc, setEsc] = useState(null);
  const certa = itens.indexOf(ex.w);
  return (
    <>
      <p className="est-pede">Como se diz isto em chinês?</p>
      <Figura palavra={ex.w.hanzi} className="g" rotulo={ex.w.pt} />
      <Alternativas hanzi itens={itens.map((o) => o.hanzi)} certa={certa} escolha={esc} onEscolher={(k) => (setEsc(k), responder({ ok: k === certa }))} />
    </>
  );
}

function Digitar({ ex, travado, responder }) {
  const [v, setV] = useState('');
  const campo = useRef(null);
  useEffect(() => campo.current?.focus({ preventScroll: true }), []);
  const conferir = () => {
    if (!v.trim() || travado) return;
    campo.current?.blur();
    const r = conferirPinyin(v, ex.w.pinyin);
    responder({ ok: r === 'certo' ? true : r === 'tom' ? undefined : false, titulo: r === 'tom' ? 'O som está certo. Falta o tom.' : undefined });
  };
  return (
    <>
      <p className="est-pede">Escreva o som em pinyin, com os tons</p>
      <div className="est-linha est-alvo-linha">
        <Figura palavra={ex.w.hanzi} className="m" />
        <span className="est-alvo est-kai">{ex.w.hanzi}</span>
      </div>
      <p className="est-sub">{ex.w.pt}</p>
      <form className="est-digitar" onSubmit={(e) => (e.preventDefault(), conferir())}>
        <input ref={campo} value={v} disabled={travado} onChange={(e) => setV(e.target.value)} placeholder="ni3 hao3" aria-label="Pinyin com tons" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <button className="est-bt" disabled={!v.trim() || travado}>Conferir</button>
      </form>
      <p className="est-nota">O número do tom vem depois da sílaba: 1 alto, 2 sobe, 3 desce e sobe, 4 cai.</p>
      {!travado && <button className="est-link" onClick={() => responder({ ok: false, titulo: 'Agora olhe com calma' })}>Não lembro</button>}
    </>
  );
}

function Montar({ ex, travado, responder }) {
  const { f, w } = ex;
  const certos = useMemo(() => f.tokens.filter((t) => !ehPonto(t)), [f]);
  const pecas = useMemo(() => {
    const extra = mexer(palavras.filter((p) => !certos.includes(p.hanzi) && p.hanzi.length <= 2)).slice(0, certos.length > 5 ? 1 : 2).map((p) => p.hanzi);
    return mexer([...certos, ...extra]).map((t, i) => ({ t, i }));
  }, [certos]);
  const [usadas, setUsadas] = useState([]);
  const por = (i) => !travado && (setUsadas((u) => [...u, i]), speak(pecas[i].t));
  const conferir = () => {
    if (!usadas.length || travado) return;
    responder({ ok: usadas.map((i) => pecas[i].t).join('') === certos.join('') });
  };
  useKeys({ Enter: () => !travado && conferir(), Backspace: () => !travado && setUsadas((u) => u.slice(0, -1)) }, [usadas, travado]);
  return (
    <>
      <p className="est-pede">Monte a frase em chinês</p>
      <h2 className="est-frase-pt">{f.pt}</h2>
      <div className="est-montagem" aria-label="Sua frase">
        {usadas.map((i) => (
          <button key={i} className="est-peca est-kai" disabled={travado} onClick={() => setUsadas((u) => u.filter((x) => x !== i))}>{pecas[i].t}</button>
        ))}
      </div>
      <div className="est-pecas-livres">
        {pecas.map(({ t, i }) => (
          <button key={i} className={`est-peca est-kai ${usadas.includes(i) ? 'usada' : ''}`} disabled={travado || usadas.includes(i)} onClick={() => por(i)}>{t}</button>
        ))}
      </div>
      {!travado && (
        <div className="est-linha">
          <button className="est-bt" disabled={!usadas.length} onClick={conferir}>Conferir <kbd>enter</kbd></button>
          <button className="est-link" onClick={() => responder({ ok: false, titulo: 'Era assim' })}>Não sei</button>
        </div>
      )}
      <span className="est-some">{w?.pt}</span>
    </>
  );
}

function Lacuna({ ex, travado, responder }) {
  const itens = useMemo(() => opcoesPara(ex.w, 'hanzi'), [ex]);
  const [esc, setEsc] = useState(null);
  const certa = itens.indexOf(ex.w);
  return (
    <>
      <p className="est-pede">Que palavra falta?</p>
      <p className="est-kai est-lacuna">
        {ex.f.tokens.map((t, i) => (t === ex.w.hanzi ? <span key={i} className={travado ? 'cheia' : 'vazia'}>{travado ? t : ' '}</span> : <span key={i}>{t}</span>))}
      </p>
      <p className="est-sub">{ex.f.pt}</p>
      <Alternativas hanzi itens={itens.map((o) => o.hanzi)} certa={certa} escolha={esc} onEscolher={(k) => (setEsc(k), responder({ ok: k === certa }))} />
    </>
  );
}

function EscreverAMao({ ex, travado, responder }) {
  const n = [...ex.w.hanzi].length;
  const [desistiu, setDesistiu] = useState(false);
  return (
    <>
      <p className="est-pede">Escreva de memória</p>
      <div className="est-linha est-alvo-linha">
        <Figura palavra={ex.w.hanzi} className="p" />
        <h2>{ex.w.pt}</h2>
        <span className="est-pinyin g">{ex.w.pinyin}</span>
        <Say text={ex.w.hanzi} />
      </div>
      {desistiu ? (
        <div className="est-escrever">{[...ex.w.hanzi].map((c, i) => <Hanzi key={i} char={c} size={ladoGrade(n)} repetir={n === 1} />)}</div>
      ) : (
        <Escrever palavra={ex.w.hanzi} size={ladoGrade(n)} onFeito={(m) => responder({ ok: m <= n * 2 ? true : undefined, titulo: m > n * 2 ? 'Saiu, mas com esforço' : m ? 'Certo' : 'Perfeito, sem nenhum erro' })} />
      )}
      {!travado && <button className="est-link" onClick={() => (setDesistiu(true), responder({ ok: false, titulo: 'Veja os traços e siga' }))}>Não lembro</button>}
    </>
  );
}

/** Pergunta e resposta de memória: aqui a nota é da própria pessoa. */
function Lembrar({ ex, dar }) {
  const [virada, setVirada] = useState(false);
  const d = ex.card.data;
  const notas = [[1, 'Errei'], [2, 'Difícil'], [3, 'Lembrei'], [4, 'Fácil']];
  useKeys({ Space: () => (virada ? dar(3) : setVirada(true)), Enter: () => (virada ? dar(3) : setVirada(true)), ...Object.fromEntries(notas.map(([n]) => [String(n), () => virada && dar(n)])) }, [virada, ex]);
  return (
    <div className="est-lembrar">
      <p className="est-pede">{d.tema || d.area}</p>
      <div className="est-lembrar-frente">
        <Rich text={String(d.frente || '').replace(/_{3,}/g, '______')} />
      </div>
      <FiguraCarta carta={ex.card.ref} area={d.area} virada={virada} />
      {virada ? (
        <>
          <div className="est-lembrar-verso">
            <Rich text={d.verso} />
            {d.nota && <p className="est-nota">{d.nota}</p>}
          </div>
          <div className="est-notas">
            {notas.map(([n, r]) => (
              <button key={n} className={`n${n}`} onClick={() => dar(n)}>
                <b>{r}</b>
                <small>{ex.card.preview?.[n]}</small>
                <kbd>{n}</kbd>
              </button>
            ))}
          </div>
        </>
      ) : (
        <button className="est-bt" onClick={() => setVirada(true)}>Pensei. Mostrar <kbd>espaço</kbd></button>
      )}
    </div>
  );
}

const TELAS = { ler: Ler, ouvir: OuvirEscolher, figura: AcharFigura, nomear: Nomear, digitar: Digitar, montar: Montar, lacuna: Lacuna, escrever: EscreverAMao };

/* ------------------------------------------------ a fila */

/**
 * Passa os exercícios um a um. Errou: volta três depois, mais fácil, até duas vezes. A nota do FSRS vai no fim de
 * cada resposta (1 errei, 2 difícil, 3 bom, 4 fácil). `treino` não grava acerto.
 */
export function Fila({ inicial, cor = 'cinabrio', onFim, onSair, onLocked, direita }) {
  const [fila, setFila] = useState(() => inicial.map((e, k) => ({ ...e, k })));
  const [feitos, setFeitos] = useState(0);
  const [resp, setResp] = useState(null);
  const total = useRef(inicial.length);
  const placar = useRef({ certas: 0, erradas: 0, inicio: Date.now(), palavras: new Set() });
  const comeco = useRef(Date.now());
  const { salvar, falhas, tentar } = useSalvar(onLocked);
  const ex = fila[0];

  useEffect(() => {
    comeco.current = Date.now();
    setResp(null);
  }, [ex?.k, fila.length]);

  const avancar = (nota) => {
    const ms = Date.now() - comeco.current;
    const errou = nota === 1;
    if (nota != null) {
      placar.current[errou ? 'erradas' : 'certas']++;
      if (ex.w) placar.current.palavras.add(ex.w.hanzi);
      // Só o primeiro erro do dia pesa no intervalo; nas voltas, vale o acerto.
      if (ex.card?.id && !ex.livre && (errou ? !ex.voltas : !ex.treino || ex.voltas)) salvar(() => study('/review', { id: ex.card.id, grade: nota, ms, mode: ex.tipo }));
    }
    const resto = fila.slice(1);
    if (errou && (ex.voltas || 0) < 2) resto.splice(Math.min(3, resto.length), 0, { ...maisFacil(ex), k: `${ex.k}'`, voltas: (ex.voltas || 0) + 1 });
    else setFeitos((n) => n + 1);
    setFila(resto);
    if (!resto.length) {
      tocar('fim');
      onFim?.({ certas: placar.current.certas, erradas: placar.current.erradas, ms: Date.now() - placar.current.inicio, palavras: [...placar.current.palavras] });
    }
  };
  const responder = (r) => {
    if (resp) return;
    tocar(r.ok === false ? 'errado' : 'certo');
    if (ex.w && r.ok !== undefined && !['ouvir', 'figura'].includes(ex.tipo)) setTimeout(() => speak(ex.f && ['montar', 'lacuna'].includes(ex.tipo) ? ex.f.zh : ex.w.hanzi), 250);
    setResp(r);
  };
  const nota = resp && (resp.ok === false ? 1 : resp.ok === undefined || resp.dificil ? 2 : 3);
  // Enter avança na palavra nova (as outras telas têm o próprio Enter).
  useKeys({ Enter: () => ex?.tipo === 'apresentar' && avancar(null), 4: () => resp?.ok === true && !ex.treino && !ex.livre && !ex.voltas && avancar(4) }, [ex, resp]);

  if (!ex) return null;
  const Tela = TELAS[ex.tipo];
  let pe = null;
  if (ex.tipo === 'apresentar') {
    pe = (
      <div className="est-acoes fim">
        <button className="est-bt" onClick={() => avancar(null)}>Entendi <kbd>enter</kbd></button>
      </div>
    );
  } else if (resp) {
    const mostraFrase = ['montar', 'lacuna'].includes(ex.tipo);
    pe = (
      <Retorno
        ok={resp.ok}
        titulo={resp.titulo || (resp.ok === false ? 'Ainda não' : ['Certo', 'Isso', 'Muito bem'][feitos % 3])}
        onSeguir={() => avancar(nota)}
        figura={!mostraFrase && !['figura', 'nomear', 'digitar', 'escrever'].includes(ex.tipo) && <Figura palavra={ex.w.hanzi} className="p" />}
        extra={resp.ok === true && !ex.treino && !ex.livre && !ex.voltas ? (
          <button className="est-bt liso" onClick={() => avancar(4)}>Foi fácil <kbd>4</kbd></button>
        ) : null}
      >
        <p>
          <span className="est-kai">{mostraFrase ? ex.f.zh : ex.w.hanzi}</span> <span className="est-pinyin">{mostraFrase ? ex.f.pinyin : ex.w.pinyin}</span>
          {!mostraFrase && <> · {ex.w.pt}</>}
          <Say text={mostraFrase ? ex.f.zh : ex.w.hanzi} size={16} />
        </p>
      </Retorno>
    );
  }
  return (
    <Palco cor={cor} progresso={feitos / total.current} onSair={onSair} confirmarSaida={feitos > 0} estado={resp ? (resp.ok === false ? 'errado' : resp.ok ? 'certo' : 'quase') : ''} pe={pe} direita={direita ?? <span className="est-conta">{feitos}/{total.current}</span>}>
      <AvisoFalhas falhas={falhas} tentar={tentar} />
      <div key={`${ex.k}`} className="est-ex">
        {ex.tipo === 'apresentar' ? <Apresentar ex={ex} /> : ex.tipo === 'lembrar' ? <Lembrar ex={ex} dar={(n) => (tocar(n === 1 ? 'errado' : 'certo'), avancar(n))} /> : <Tela ex={ex} travado={Boolean(resp)} responder={responder} />}
      </div>
    </Palco>
  );
}

/** Tela de carregar/preparar uma atividade. */
export function Preparando({ children }) {
  return (
    <div className="est-prep">
      <span className="est-pincel" aria-hidden="true"><i /><i /><i /></span>
      <p>{children}</p>
    </div>
  );
}

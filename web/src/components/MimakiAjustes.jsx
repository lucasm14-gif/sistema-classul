// Ajustes da arte na mesa: tamanho, giro, posição, cópias e corte.
import React, { useEffect, useState } from 'react';
import { ChevronDown, FlipHorizontal2, Grid2x2Plus, Link2, Link2Off, RotateCcw, RotateCw } from 'lucide-react';
import { MESA, PADRAO, centralizar, encher, escalaDe, escalar, igual, limitar, medir, mover, redimensionar, redondo } from '../mimakiMesa';

const escrever = (v, casas) => v.toLocaleString('pt-BR', { maximumFractionDigits: casas, useGrouping: false });

// Aceita vírgula ou ponto. Só muda o ajuste quando o número é válido; ao sair, mostra o valor que ficou.
function Numero({ rotulo, nome, valor, unidade = 'mm', casas = 2, min = 0, max, passo = 1, disabled, onMudar }) {
  const [texto, setTexto] = useState(null);
  const mudar = (v) => onMudar(limitar(redondo(v, casas), min, max));
  return (
    <label className="block min-w-0">
      {rotulo && <span className="block mb-1.5 text-xs text-slate-500">{rotulo}</span>}
      <span className="relative block">
        <input
          aria-label={nome || rotulo}
          inputMode={casas ? 'decimal' : 'numeric'}
          disabled={disabled}
          value={texto ?? escrever(valor, casas)}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setTexto(e.target.value);
            const limpo = e.target.value.trim().replace(',', '.');
            if (/^\d+(\.\d*)?$|^\.\d+$/.test(limpo) && Number(limpo) >= min) mudar(Number(limpo));
          }}
          onBlur={() => setTexto(null)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            const d = { ArrowUp: 1, ArrowDown: -1 }[e.key];
            if (!d) return;
            e.preventDefault();
            setTexto(null);
            mudar(valor + d * passo * (e.shiftKey ? 10 : 1));
          }}
          className="w-full h-10 rounded-xl border border-black/10 bg-white pl-3 pr-9 text-sm tabular-nums text-brand-950 disabled:opacity-50"
        />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">{unidade}</span>
      </span>
    </label>
  );
}

const icone = 'inline-flex items-center justify-center gap-2 h-10 rounded-xl border px-3 text-xs font-bold transition-colors disabled:opacity-50';
const solto = `${icone} border-black/10 text-brand-950 hover:bg-black/[0.04]`;
const ligado = `${icone} border-transparent bg-brand-600 text-white`;

function Grupo({ titulo, acoes, children }) {
  return (
    <fieldset className="border-t border-black/5 pt-4 mt-4 first:border-0 first:pt-0 first:mt-0 min-w-0">
      <div className="flex items-center justify-between gap-2 mb-3 min-h-6">
        <legend className="contents"><span className="text-xs font-bold text-brand-950">{titulo}</span></legend>
        {acoes && <div className="flex gap-1">{acoes}</div>}
      </div>
      {children}
    </fieldset>
  );
}
const Acao = ({ children, ...p }) => (
  <button type="button" {...p} className="rounded-full bg-brand-50 px-3 py-1.5 text-xs text-slate-600 hover:text-brand-950 transition-colors disabled:opacity-50">{children}</button>
);

export default function MimakiAjustes({ arte, aj, disabled, onMudar }) {
  const [proporcao, setProporcao] = useState(aj.escalaX === aj.escalaY);
  const temCorte = aj.corteCima + aj.corteBaixo + aj.corteEsq + aj.corteDir > 0;
  const [corte, setCorte] = useState(temCorte);
  useEffect(() => { if (temCorte) setCorte(true); }, [temCorte]);
  const m = medir(arte, aj);
  const set = (k) => (v) => onMudar({ ...aj, [k]: v });
  const girar = (g) => onMudar({ ...aj, giro: (aj.giro + g) % 360 });
  const n = (k, rotulo, max, extra) => <Numero rotulo={rotulo} valor={aj[k]} max={max} disabled={disabled} onMudar={set(k)} {...extra} />;
  const lado = (l, rotulo) => (
    <div className="grid grid-cols-[1fr_5.5rem] gap-2 items-end">
      <Numero rotulo={rotulo} valor={m.peca[l]} min={0.1} max={5000} disabled={disabled || m.peca[l] <= 0} onMudar={(v) => onMudar(redimensionar(arte, aj, l, v, proporcao))} />
      <Numero nome={`${rotulo} em porcentagem`} valor={escalaDe(aj, l) * 100} unidade="%" min={1} max={1000} disabled={disabled} onMudar={(v) => onMudar(escalar(aj, l, v / 100, proporcao))} />
    </div>
  );
  return (
    <section className="bg-white rounded-3xl border border-black/5 shadow-sm p-5" aria-label="Ajustes da arte">
      <div className="flex items-center justify-between gap-2 mb-4">
        <h3 className="text-sm font-extrabold text-brand-950">Ajustes</h3>
        {!igual(aj, PADRAO) && <Acao disabled={disabled} onClick={() => { setProporcao(true); onMudar(PADRAO); }}>Voltar ao original</Acao>}
      </div>

      <Grupo
        titulo="Posição"
        acoes={<><Acao disabled={disabled} onClick={() => onMudar(mover(arte, aj, 0, 0))}>Canto</Acao><Acao disabled={disabled || !m.cabe} onClick={() => onMudar(centralizar(arte, aj))}>Centro</Acao></>}
      >
        <div className="grid grid-cols-2 gap-2">
          {n('x', 'Horizontal', MESA.l)}
          {n('y', 'Vertical', MESA.a)}
        </div>
      </Grupo>

      <Grupo
        titulo="Tamanho"
        acoes={(
          <button
            type="button"
            disabled={disabled}
            aria-pressed={proporcao}
            onClick={() => setProporcao(!proporcao)}
            className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1.5 text-xs text-slate-600 hover:text-brand-950 transition-colors disabled:opacity-50"
          >
            {proporcao ? <Link2 size={13} /> : <Link2Off size={13} />} {proporcao ? 'Proporção mantida' : 'Proporção livre'}
          </button>
        )}
      >
        <div className="space-y-2">
          {lado('l', 'Largura')}
          {lado('a', 'Altura')}
        </div>
        <div className="mt-3 grid grid-cols-[2.5rem_2.5rem_1fr] gap-2">
          <button type="button" disabled={disabled} onClick={() => girar(270)} className={`${solto} px-0`} aria-label="Girar para a esquerda" title="Girar para a esquerda"><RotateCcw size={16} /></button>
          <button type="button" disabled={disabled} onClick={() => girar(90)} className={`${solto} px-0`} aria-label="Girar para a direita" title="Girar para a direita"><RotateCw size={16} /></button>
          <button type="button" disabled={disabled} aria-pressed={Boolean(aj.espelho)} onClick={() => set('espelho')(aj.espelho ? 0 : 1)} className={aj.espelho ? ligado : solto}><FlipHorizontal2 size={16} /> Espelhar</button>
        </div>
      </Grupo>

      <Grupo
        titulo="Cópias"
        acoes={<Acao disabled={disabled || !m.cabe} onClick={() => onMudar(encher(arte, aj))}><span className="inline-flex items-center gap-1.5"><Grid2x2Plus size={13} /> Encher a mesa</span></Acao>}
      >
        <div className="grid grid-cols-2 gap-2">
          {n('colunas', 'Lado a lado', 300, { casas: 0, min: 1, unidade: '×' })}
          {n('linhas', 'Para cima', 420, { casas: 0, min: 1, unidade: '×' })}
          {n('entreX', 'Espaço ao lado', MESA.l)}
          {n('entreY', 'Espaço acima', MESA.a)}
        </div>
      </Grupo>

      <div className="border-t border-black/5 mt-4 pt-3">
        <button type="button" onClick={() => setCorte(!corte)} aria-expanded={corte} className="w-full flex items-center justify-between min-h-8 text-xs font-bold text-brand-950">
          Cortar as bordas <ChevronDown size={16} className={`transition-transform ${corte ? 'rotate-180' : ''}`} />
        </button>
        {corte && (
          <div className="grid grid-cols-2 gap-2 mt-3">
            {n('corteCima', 'Em cima', 5000)}
            {n('corteBaixo', 'Embaixo', 5000)}
            {n('corteEsq', 'Esquerda', 5000)}
            {n('corteDir', 'Direita', 5000)}
          </div>
        )}
      </div>
    </section>
  );
}

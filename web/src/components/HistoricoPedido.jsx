import React, { useEffect, useState } from 'react';
import { api } from '../api';
import { COLUMNS, PAYMENT_STATUSES, formatBRL, formatDateBR, formatPickupTime } from '../constants';

const titulo = (id) => COLUMNS.find((c) => c.id === id)?.title || id;
const CAMPOS = { customer_name: 'cliente', phone: 'WhatsApp', product_type: 'produção', case_color: 'estojo', size: 'tamanho', product: 'produto', value: 'valor', due_date: 'entrega', pickup_time: 'retirada', payment_status: 'pagamento' };
const valor = (campo, v) => {
  if (!v) return 'vazio';
  if (campo === 'due_date') return formatDateBR(v).slice(0, 5);
  if (campo === 'value') return formatBRL(v);
  if (campo === 'pickup_time') return formatPickupTime(v);
  if (campo === 'payment_status') return (PAYMENT_STATUSES.find((p) => p.id === v)?.label || v).toLowerCase();
  return v === 'Maquina' ? 'máquina' : v;
};

// [frase, detalhe]
function contar({ tipo, dados: d }) {
  if (tipo === 'criado') return ['Pedido criado'];
  if (tipo === 'etapa') return [d.de ? `${titulo(d.de)} → ${titulo(d.para)}` : `Foi para ${titulo(d.para)}`];
  if (tipo === 'arquivado') return ['Arquivado'];
  if (tipo === 'restaurado') return ['Voltou ao quadro'];
  if (tipo === 'arquivo') return [d.categoria === 'nota_fiscal' ? 'Nota fiscal anexada' : 'Arquivo anexado', d.nome];
  if (tipo === 'arquivo_excluido') return ['Arquivo excluído', d.nome];
  if (tipo === 'aviso') return [d.enviado ? `Aviso de ${titulo(d.etapa)} enviado no WhatsApp` : `O aviso de ${titulo(d.etapa)} falhou`, d.texto];
  const campos = Object.entries(d.campos || {});
  const linhas = campos.filter(([c]) => CAMPOS[c]).map(([c, [a, b]]) => `${CAMPOS[c][0].toUpperCase()}${CAMPOS[c].slice(1)}: ${valor(c, a)} → ${valor(c, b)}`);
  if (campos.length === 1) return [linhas[0] || 'Mudou os detalhes'];
  return [`Mudou ${campos.length} campos`, linhas.join('\n')];
}

const quando = (v) => new Date(v).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '');
export function duracao(ms) {
  const h = ms / 36e5;
  if (h < 1) return `${Math.max(1, Math.round(ms / 6e4))} min`;
  return h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} dias`;
}

// Quanto do tempo do pedido foi em cada etapa. Entregue não conta: ali o relógio para.
function Tempos({ etapas }) {
  const soma = new Map();
  for (const e of etapas) {
    if (!e.desde || e.etapa === 'entregue') continue;
    soma.set(e.etapa, (soma.get(e.etapa) || 0) + (new Date(e.ate || Date.now()) - new Date(e.desde)));
  }
  const partes = COLUMNS.filter((c) => soma.has(c.id)).map((c) => ({ ...c, ms: soma.get(c.id) }));
  if (!partes.length) return null;
  return (
    <div className="mt-3">
      <div className="flex gap-0.5 h-2" aria-hidden="true">
        {partes.map((p) => <i key={p.id} className={`min-w-2 rounded-full ${p.color}`} style={{ flexGrow: Math.max(p.ms, 1), flexBasis: 0 }} />)}
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        {partes.map((p) => <span key={p.id} className="flex items-center gap-1.5"><i className={`w-2 h-2 rounded-full ${p.color}`} /> {p.title} <span className="text-brand-950 tabular-nums">{duracao(p.ms)}</span></span>)}
      </p>
    </div>
  );
}

const MOSTRA = 6;

// Tudo o que aconteceu com o pedido, do mais novo para o mais antigo. Os recados da equipe
// ficam na seção deles, logo acima. `versao` muda quando algo aqui dentro mudou.
export default function HistoricoPedido({ pedidoId, versao, children }) {
  const [dados, setDados] = useState(null);
  const [tudo, setTudo] = useState(false);
  useEffect(() => {
    let vivo = true;
    api
      .historico(pedidoId)
      .then((d) => vivo && setDados(d))
      .catch(() => vivo && setDados((d) => d || { itens: [], etapas: [], falhou: true }));
    return () => {
      vivo = false;
    };
  }, [pedidoId, versao]);
  const itens = (dados?.itens || []).filter((i) => i.tipo !== 'recado');
  const mostra = tudo ? itens : itens.slice(0, MOSTRA);

  return (
    <section aria-labelledby="pedido-historico">
      <h3 id="pedido-historico" className="text-[15px] font-bold text-brand-950">Histórico</h3>
      {dados?.falhou && <p className="mt-1.5 text-[13px] text-slate-500">Não consegui carregar o histórico agora.</p>}
      {dados && <Tempos etapas={dados.etapas} />}
      <ol className="linha-tempo mt-4">
        {mostra.map((i) => {
          const [frase, detalhe] = contar(i);
          const erro = i.tipo === 'aviso' && !i.dados.enviado;
          const etapa = i.tipo === 'etapa' ? COLUMNS.find((c) => c.id === i.dados.para) : i.tipo === 'criado' ? COLUMNS[0] : null;
          return (
            <li key={i.id}>
              <i className={`ponto ${erro ? 'bg-flame-600' : etapa ? etapa.color : 'bg-slate-300'}`} aria-hidden="true" />
              <p className="flex items-baseline gap-3 text-[13px] leading-snug">
                <span className={`flex-1 min-w-0 ${erro ? 'text-flame-600' : 'text-brand-950'}`}>{frase}</span>
                <span className="shrink-0 text-[11px] text-slate-500 tabular-nums">{quando(i.quando)}</span>
              </p>
              {(i.autor || detalhe) && (
                <p title={detalhe || undefined} className="mt-0.5 whitespace-pre-line text-xs leading-relaxed text-slate-500 line-clamp-3 [overflow-wrap:anywhere]">{[i.autor && `por ${i.autor}`, detalhe].filter(Boolean).join('\n')}</p>
              )}
            </li>
          );
        })}
      </ol>
      {itens.length > MOSTRA && <button type="button" onClick={() => setTudo(!tudo)} className="btn btn-nu btn-p mt-1 -ml-2">{tudo ? 'Mostrar menos' : `Ver tudo (${itens.length})`}</button>}
      {children}
    </section>
  );
}

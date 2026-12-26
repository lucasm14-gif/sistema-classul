import React from 'react';
import { ArrowLeft, ArrowLeftRight, Lock } from 'lucide-react';
import { irPara } from '../rota';

// O que o atendimento faz hoje sem ninguém e o que para e espera, tirado das configurações
// que estão valendo. Só as duas da arte mudam aqui; o resto tem lugar próprio.
export function situacao(d) {
  const atende = d.conectado && d.atende;
  const itens = [
    { id: 'responder', nome: 'Responder os clientes no WhatsApp', texto: atende ? 'O Hermes conversa seguindo o roteiro da Classul.' : 'Desligado: o atendimento é só humano.', sozinho: atende, ir: 'settings' },
    { id: 'orcamento', nome: 'Mandar o orçamento em PDF', texto: atende ? 'Com os preços da tabela. A cópia fica em Orçamentos.' : 'Com o atendimento dele desligado, você manda.', sozinho: atende },
    { id: 'quadro', nome: 'Criar e mover pedidos no quadro', texto: d.conectado ? 'Tudo aparece no histórico do pedido com o nome dele.' : 'O Hermes está desconectado.', sozinho: d.conectado },
    {
      id: 'arte',
      nome: 'Mandar a arte para o cliente',
      texto: d.arte_automatica ? 'Vai direto, sem passar por você.' : 'Você confere e aprova antes.',
      sozinho: d.arte_automatica,
      trocar: 'fase',
      rotulo: d.arte_automatica ? 'Voltar a conferir' : 'Deixar ir sozinho'
    },
    {
      id: 'fazer-arte',
      nome: 'Fazer a arte da placa',
      texto: d.arte_pelo_mac ? 'O Hermes manda a ficha e a arte é feita no Mac.' : 'O Claude do servidor do Hermes faz.',
      sozinho: !d.arte_pelo_mac,
      trocar: 'mac',
      rotulo: d.arte_pelo_mac ? 'Deixar com o Hermes' : 'Fazer no Mac'
    },
    { id: 'pronto', nome: 'Avisar que o pedido está pronto', texto: d.aviso_pronto ? 'O sistema manda a mensagem quando o pedido entra em Pronto.' : 'O aviso automático está desligado.', sozinho: d.aviso_pronto, ir: 'settings' },
    { id: 'entregue', nome: 'Mandar a mensagem de entrega', texto: d.aviso_entregue ? 'O sistema manda quando o pedido entra em Entregue.' : 'O aviso automático está desligado.', sozinho: d.aviso_entregue, ir: 'settings' },
    { id: 'duvida', nome: 'Responder o que não está no roteiro', texto: 'A pergunta chega na Fila e ele repassa a sua resposta.', sozinho: false, fixo: true },
    { id: 'desconto', nome: 'Dar desconto', texto: 'Ele conta a situação e você diz quanto pode dar.', sozinho: false, fixo: true },
    { id: 'nota', nome: 'Emitir nota fiscal', texto: 'Só com o seu ok e o PIN das Notas.', sozinho: false, fixo: true }
  ];
  return { sozinho: itens.filter((i) => i.sozinho), espera: itens.filter((i) => !i.sozinho) };
}

function Item({ i, onTrocar, ocupado }) {
  return (
    <li className="rounded-2xl border border-black/5 bg-white px-4 py-3.5" style={{ viewTransitionName: `autonomia-${i.id}` }}>
      <p className="flex items-start gap-2 text-[15px] leading-snug text-brand-950">
        <span className="flex-1 min-w-0">{i.nome}</span>
        {i.fixo && <Lock size={14} strokeWidth={1.8} className="mt-1 shrink-0 text-slate-400" aria-label="Sempre assim" />}
      </p>
      <p className="mt-0.5 text-[13px] leading-relaxed text-slate-500">{i.texto}</p>
      {i.trocar && <button onClick={() => onTrocar(i.trocar)} disabled={ocupado} className="btn btn-claro btn-p mt-2.5"><ArrowLeftRight size={13} /> {i.rotulo}</button>}
      {i.ir && <button onClick={() => irPara(i.ir)} className="mt-1.5 text-xs text-slate-500 underline underline-offset-4 decoration-slate-300 hover:text-brand-950">Mudar em Configurações</button>}
    </li>
  );
}

export default function Autonomia({ dados, ocupado, onTrocar, onVoltar }) {
  const { sozinho, espera } = situacao(dados);
  const coluna = (titulo, cor, lista) => (
    <section aria-label={titulo}>
      <h3 className="flex items-center gap-2 px-1 pb-2.5 text-sm font-bold text-brand-950"><i className={`w-2 h-2 rounded-full ${cor}`} /> {titulo} <span className="font-normal text-slate-500">{lista.length}</span></h3>
      <ul className="grid gap-2">{lista.map((i) => <Item key={i.id} i={i} onTrocar={onTrocar} ocupado={ocupado} />)}</ul>
    </section>
  );
  return (
    <div className="h-full min-h-0 flex flex-col">
      <header className="shrink-0 flex items-center gap-2 px-5 sm:px-7 py-4 border-b border-black/5">
        <button onClick={onVoltar} className="btn-icone lg:hidden -ml-2.5" aria-label="Voltar para os assuntos"><ArrowLeft size={19} /></button>
        <div className="min-w-0">
          <h2 className="text-xl leading-tight text-brand-950">O que anda sozinho</h2>
          <p className="mt-0.5 text-xs text-slate-500">O que está valendo agora no atendimento</p>
        </div>
      </header>
      <div className="flex-1 min-h-0 overflow-y-auto bg-slate-50 px-4 sm:px-6 py-5">
        <div className="grid gap-6 xl:grid-cols-2 max-w-5xl">
          {coluna('Faz sem você', 'bg-verde-500', sozinho)}
          {coluna('Espera você', 'bg-sun-400', espera)}
        </div>
        <p className="mt-6 flex items-start gap-2 max-w-xl px-1 text-[13px] leading-relaxed text-slate-500">
          <Lock size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" /> O Hermes nunca apaga pedido nem cliente. O máximo que ele faz é arquivar, e dá para trazer de volta.
        </p>
      </div>
    </div>
  );
}

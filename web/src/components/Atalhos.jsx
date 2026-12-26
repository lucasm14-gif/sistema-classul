import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

const MAC = /Mac|iPhone|iPad/.test(navigator.platform);
const CMD = MAC ? '⌘' : 'Ctrl';
const GRUPOS = [
  ['Em qualquer tela', [
    [[CMD, 'K'], 'Buscar pedido, cliente, tela ou ação'],
    [['→'], 'Na busca, abrir as ações do pedido escolhido'],
    [['?'], 'Mostrar estes atalhos'],
    [['Esc'], 'Fechar o que está aberto']
  ]],
  ['Pedidos', [
    [['N'], 'Pedido novo'],
    [['/'], 'Filtrar pedidos'],
    [['Botão direito'], 'Ações rápidas do pedido'],
    [[CMD, 'Enter'], 'Salvar o pedido aberto']
  ]],
  ['Fila do Atendimento', [
    [['J'], 'Próximo item'],
    [['K'], 'Item anterior'],
    [['A', 'Enter'], 'Aprovar, produzir ou criar: A escolhe o botão, Enter confirma'],
    [['C'], 'Pedir correção'],
    [['R'], 'Escrever a resposta'],
    [[CMD, 'Enter'], 'Enviar o que escreveu']
  ]],
  ['E-mails', [
    [['J', 'K'], 'Próximo e anterior'],
    [['R', 'A'], 'Responder; A responde a todos'],
    [['F'], 'Encaminhar'],
    [['E'], 'Arquivar'],
    [['Delete'], 'Mover para a Lixeira'],
    [['U'], 'Marcar como não lido'],
    [['S', 'X'], 'Pôr estrela; X escolhe vários'],
    [['C', '/'], 'Escrever; / busca']
  ]]
];

export default function Atalhos({ onFechar }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current.focus();
    const f = (e) => {
      if (e.key !== 'Escape' && e.key !== '?') return;
      e.preventDefault();
      onFechar();
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [onFechar]);
  return createPortal(
    <div className="fixed inset-0 z-50 bg-brand-950/60 flex items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && onFechar()}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Atalhos do teclado" className="w-full max-w-5xl max-h-[90dvh] overflow-y-auto bg-white rounded-[1.75rem] shadow-2xl p-6 sm:p-7 !outline-none animate-fade-up">
        <div className="flex items-center">
          <h2 className="mr-auto text-[22px] text-brand-950">Atalhos do teclado</h2>
          <button onClick={onFechar} aria-label="Fechar" className="btn-icone -mr-2.5"><X size={19} /></button>
        </div>
        <div className="mt-5 grid gap-x-8 gap-y-6 md:grid-cols-2 lg:grid-cols-4">
          {GRUPOS.map(([nome, lista]) => (
            <section key={nome}>
              <h3 className="text-sm font-bold text-brand-950">{nome}</h3>
              <dl className="mt-2.5 grid gap-2.5">
                {lista.map(([teclas, texto]) => (
                  <div key={texto} className="flex items-start gap-2 text-[13px] leading-snug text-slate-600">
                    <dt className="shrink-0 flex gap-1 w-[5.6rem]">{teclas.map((t) => <kbd key={t} className="tecla">{t}</kbd>)}</dt>
                    <dd>{texto}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
}

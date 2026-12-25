// Perguntas do sistema no lugar das janelas do navegador. Usa <dialog>: fica por cima de
// qualquer janela aberta, prende o foco e fecha no Esc sem fechar o que está atrás.
//   if (!(await confirmar('Excluir o pedido?\n\nNão dá para desfazer.', { acao: 'Excluir', perigo: true }))) return;
//   const nome = await perguntar('Nome do conjunto', { valor: '' }); // null se cancelar

function abrir({ texto, acao, cancelar, perigo, campo, valor, dica }) {
  return new Promise((responder) => {
    const [titulo, ...resto] = String(texto).split(/\n+/);
    const dlg = document.createElement('dialog');
    dlg.className = 'pergunta';
    const form = document.createElement('form');
    form.method = 'dialog';

    const h = document.createElement('h2');
    h.textContent = titulo;
    h.id = 'pergunta-titulo';
    dlg.setAttribute('aria-labelledby', h.id);
    form.append(h);
    for (const linha of resto) {
      const p = document.createElement('p');
      p.textContent = linha;
      form.append(p);
    }
    let input = null;
    if (campo) {
      input = document.createElement('input');
      input.className = 'campo';
      input.value = valor || '';
      input.placeholder = dica || '';
      input.setAttribute('aria-labelledby', h.id);
      form.append(input);
    }
    const acoes = document.createElement('div');
    const botao = (rotulo, classe, tipo) => {
      const b = document.createElement('button');
      b.type = tipo;
      b.className = `btn ${classe}`;
      b.textContent = rotulo;
      acoes.append(b);
      return b;
    };
    const nao = botao(cancelar, 'btn-nu', 'button');
    const sim = botao(acao, perigo ? 'btn-perigo' : 'btn-tinta', 'submit');
    form.append(acoes);
    dlg.append(form);

    const antes = document.activeElement;
    let resposta = campo ? null : false;
    nao.onclick = () => dlg.close();
    form.onsubmit = (e) => {
      e.preventDefault();
      resposta = campo ? input.value.trim() : true;
      dlg.close();
    };
    // clique fora do cartão cancela
    dlg.onmousedown = (e) => e.target === dlg && dlg.close();
    // a janela de trás também escuta Esc e atalhos
    dlg.addEventListener('keydown', (e) => e.stopPropagation());
    dlg.onclose = () => {
      dlg.remove();
      antes?.focus?.({ preventScroll: true });
      responder(resposta);
    };
    document.body.append(dlg);
    dlg.showModal();
    if (input) input.select();
    else (perigo ? nao : sim).focus();
  });
}

export const confirmar = (texto, { acao = 'Confirmar', cancelar = 'Cancelar', perigo = false } = {}) => abrir({ texto, acao, cancelar, perigo });
export const perguntar = (texto, { valor = '', dica = '', acao = 'Salvar', cancelar = 'Cancelar' } = {}) => abrir({ texto, acao, cancelar, campo: true, valor, dica });

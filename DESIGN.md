# DESIGN.md: como o sistema da Classul se parece e se comporta

Para quem for mexer em tela aqui (Muse, Claude, Codex ou gente). Se um pedido não disser nada
de visual, vale o que está escrito aqui. O que existe pronto fica em `web/src/index.css`
(classes) e `web/src/ui.jsx` (peças React): use antes de criar.

## A ideia

Um estúdio, não um painel de empresa. Papel claro, tinta preta e muito espaço. A cor aparece
só quando quer dizer alguma coisa. O sistema é aberto o dia inteiro, entre uma placa e outra:
a tela precisa responder "o que eu faço agora?" em dois segundos.

## Cores

| Uso | Classe | Quando |
|---|---|---|
| Tinta (preto ao cinza) | `brand-*`, `slate-*` | Texto, botões principais, item escolhido |
| Verde | `verde-*` | Só o que está resolvido: pago, pronto, autorizado |
| Vermelho | `flame-*` | Só o que deu errado ou passou do prazo |
| Amarelo | `sun-*`, `.selo.ambar` | Precisa de atenção, ainda dá tempo |

- `brand-*` é a escala de **tinta**, não o verde da marca. O verde, o vermelho e o amarelo do
  logotipo ficam no logotipo e no site.
- As etapas do pedido têm cor fixa em `COLUMNS` (`web/src/constants.js`): cinza, amarelo,
  verde, grafite. Não invente outra.
- Nunca só a cor: ela vem sempre com um texto ou um ícone.
- O escuro troca as variáveis em `.dark`. Use as classes do Tailwind ou as variáveis
  (`--surface`, `--ink`, `--hairline`), nunca um hexadecimal solto no JSX.
- `.ink` é o bloco invertido (preto no claro). No máximo um por tela, para o que mais importa.

## Letra

- **Geist** no texto e **Geist Mono** em código de pedido, relógio e tecla. Plus Jakarta Sans é
  a fonte da marca, para site e peças: não entra aqui.
- Pesos 400, 500 e 600. Nada mais pesado.
- Número que muda ou se compara leva `tabular-nums`.
- Título de tela usa `.titulo-tela`. Rótulo em minúsculas normais, sem caixa alta espaçada.

## Forma e peças

- Cantos grandes: cartão 1,5 rem, janela 1,75 rem, botão e filtro redondos.
- Botões: `.btn` com `.btn-tinta` (um só por área), `.btn-claro`, `.btn-nu` ou `.btn-perigo`.
  `.btn-p` é o pequeno e `.btn-icone` pede `aria-label`.
- Também prontos: `.cartao`, `.campo`, `.rotulo`, `.opcao`, `.selo`, `.segmento`, `.menu`,
  `.tecla`, `.linha-tempo` e `.dobra` (item resolvido que se recolhe).
- Ícones: `lucide-react`, traço de 1,6 a 1,9.
- Janela sempre em `createPortal(document.body)`: pedido no `z-40`, menu no `z-[45]`, busca e
  avisos no `z-50`. `role="dialog"` desliga os atalhos da tela que ficou atrás.

## Movimento

- Curva única: `var(--ease-out)`. Entre 0,18 s e 0,4 s.
- Serve para mostrar de onde a coisa veio ou para onde foi: o cartão que troca de etapa
  desliza, o item resolvido se recolhe, a janela sai de onde foi aberta. Não serve de enfeite.
- Animação de entrada termina sem `transform`: sobrando um, quebra o arrastar e tudo que é
  `position: fixed` lá dentro.
- Quem pede menos movimento (`prefers-reduced-motion`) recebe a tela parada.

## Comportamento

1. **Resolver onde se vê.** Se dá para decidir sem abrir outra tela, o botão fica na linha.
2. **Desfazer vale mais que perguntar.** Ação reversível acontece na hora e mostra "Desfazer"
   (`toast(texto, 'success', 8000, { rotulo, fazer })`). Só o que não volta pede confirmação,
   com `confirmar()`: excluir, emitir nota, mandar mensagem a cliente.
3. **Mensagem enviada não se desfaz.** Mover para Pronto ou Entregue pode mandar WhatsApp.
   Nenhum botão pode sugerir que dá para voltar atrás (`daParaDesfazer`, em `acoesPedido.js`).
4. **Um pedido, as mesmas ações.** Quadro, lista, agenda, Hoje e busca usam `useAcoesPedido`
   e `useMenuPedido`. Ação nova entra lá e aparece em todas.
5. **Tudo tem endereço.** Tela, visão e item aberto ficam na URL (`irPara('aba/visão/item')`).
6. **O que muda um pedido vira histórico** (`registrar`, em `lib/historico.js`), com o autor.
7. **Teclado e celular contam.** O que se faz com o mouse se faz com o teclado (`Atalhos.jsx`
   lista as teclas) e com o dedo: alvo de 44 px no celular, 390 px de largura sem rolar de lado.
8. **Vazio também é tela.** Diga o que vai aparecer ali e ofereça o próximo passo (`Vazio`).

## Texto

- Português do dia a dia, como se fala no balcão. "Você confere antes", não "Aprovação
  pendente do usuário".
- Botão diz o que faz: "Mandar para produção", "Emitir nota". Nunca "OK" ou "Confirmar".
- Erro diz o que aconteceu e o que fazer agora. Sem código, sem desculpa.
- Sem emoji na tela, sem ponto de exclamação e sem travessão.

## O que evitar

Degradê roxo, brilho em volta de cartão, fundo 3D, texto que se escreve sozinho, página que
sequestra a rolagem, três cartões iguais com ícone em cima, cartão dentro de cartão. São bons
na vitrine e cansam em quem trabalha oito horas aqui. No site da Classul a conversa é outra.

## Antes de publicar

Olhe a tela em 1440 e em 390 px, no claro e no escuro, com nome comprido, com lista vazia e
com o teclado. Depois, `node smoke-test-*.mjs` do assunto e `npm run build` em `web/`.

# AGENTS.md — guia para agentes de IA (Muse, Claude, Codex…)

Sistema de pedidos da **Classul** (Brindidéias), fábrica de placas de homenagem e brindes em
Porto Alegre. Dono: Lucas. Tudo é usado **em produção, todo dia** — trate cada mudança como
indo direto para clientes reais.

- Produção: https://sistema-classul.vercel.app
- Repositório: github.com/lucasm14-gif/sistema-classul (branch `main`)
- Idioma: código pode ser em inglês, mas **textos de tela, commits e mensagens em português**.

## ⚠️ Regras que não se quebram

1. **Nunca escreva no banco de produção.** O `DATABASE_URL` (Supabase) é o banco real e não
   existe homologação. Pedidos reais já foram perdidos por script de teste. Qualquer teste com
   escrita usa **pg-mem** (veja "Testes"). Em produção, só leitura (GET).
2. **Push na `main` = deploy imediato na Vercel.** Prefira abrir **Pull Request** e deixar o
   Lucas aprovar. Só faça push direto na `main` se ele pedir.
3. **Nunca commite segredos.** `.env`, `server/.env`, certificados (`*.pfx`, `*.p12`) e
   `EmissorNFe c/` estão no `.gitignore` e assim ficam. Chaves (OpenAI, Evolution, Pluggy,
   Google, Hermes) vivem na tabela `settings` do banco ou nas variáveis da Vercel — nunca no código.
4. **Nada destrutivo em ferramentas expostas a bot/integração.** Ferramentas do Hermes só
   arquivam (reversível), nunca apagam. Excluir produto do catálogo = `active=0`.
5. **Notas fiscais (NF-e) são documentos fiscais reais** emitidos direto na SEFAZ-RS
   (`lib/nfe/`). Não mude emissão, assinatura ou XML sem o Lucas revisar.
6. Não mexa no fluxo de mensagens automáticas de WhatsApp sem necessidade: elas vão para
   clientes de verdade.

## Arquitetura

```
WhatsApp Web ──(extensão Chrome)──▶ Sistema (Vercel: React + API serverless + Postgres)
                                          │
                                          ├──▶ Evolution API (WhatsApp do cliente)
                                          ├──▶ Google Drive (anexos dos pedidos)
                                          ├──▶ SEFAZ-RS (NF-e)
                                          └──◀▶ Hermes (bot na VPS, por tool calling)
```

| Pasta | O que é |
|---|---|
| `api/index.js` | App Express único, exportado como função serverless da Vercel. Todas as rotas `/api/*`. |
| `lib/` | Lógica do backend: `db.js` (Postgres + `ensureSchema`, migrações com `ADD COLUMN IF NOT EXISTS`), `orders.js`, `historico.js` (tudo o que muda um pedido vira evento em `order_events`, com autor), `novidades.js` (o cartão "Enquanto você esteve fora"), `whatsapp.js` (Evolution), `google.js` (Drive), `hermes*.js` (bot), `atendimento.js`, `quotes.js` (orçamento PDF), `plates.js`, `pluggy.js` (finanças), `emails.js` (aba E-mails) e `email-linha.js` (conexão SSH que fica aberta com `tools/email/ponte.py`, na hospedagem), `study*.js`/`ideal.js` (área Ideal), `emails.js` (caixa @classul.com.br por SSH com a ponte `tools/email/ponte.py`, que roda na hospedagem; as mensagens não vão para o banco), `nfe/` (notas fiscais). |
| `web/` | Frontend React 19 + Vite + Tailwind v4. Abas em `web/src/components/*.jsx`, chamadas à API em `web/src/api.js`. |
| `web/src/rota.js` | Endereço das telas: `#aba/visão/item` (ex.: `#atendimento/fila/agente-12`, `#board/lista/sem-data`). Use `irPara()` e `useRota()`. |
| `web/src/ui.jsx`, `index.css`, `confirmar.js` | Peças comuns: `Segmento`, `Abertura`, `Vazio`; classes `.cartao .btn .campo .rotulo .selo .opcao`; `confirmar()`/`perguntar()` no lugar de `confirm`/`prompt`. |
| `web/src/acoesPedido.js`, `components/MenuPedido.jsx` | As ações de um pedido (mover, remarcar, pagar, arquivar), com "Desfazer", em um lugar só: quadro, lista, agenda, Hoje e busca (⌘K) usam as mesmas. |
| `web/src/components/interativos.jsx` | Peças inspiradas no React Bits, sem biblioteca: `Rolagem` (algarismos), `Mostrador`, `Recorte` (período na linha do tempo), `seguirLuz` + classe `.luz`, `useReordenar`. |
| `web/src/ideal/study/` | App de estudos (chinês HSK 1 + ENEM), dentro da área Ideal. Vocabulário, histórias e baralhos em `dados/`; figuras em SVG das palavras (`dados/figuras.js`) e das cartas do ENEM (`dados/figurasEnem.js`, frente sem a resposta); tons pela voz em `voz.js`; aulas e correções vêm do Hermes (`lib/study.js`). O app do iPhone usa a mesma API (`/api/ideal/phone/study/*`): campos existentes não mudam de tipo. |
| `extension/` | Extensão Chrome MV3 para o WhatsApp Web (React sob demanda). Versão em `extension/public/manifest.json`. |
| `android/` | App Android (APK): abre o sistema de produção em tela cheia. Java puro, sem Gradle; `res/raw/ponte.js` cuida do que o WebView não faz (baixar, abrir PDF, imprimir, compartilhar, voltar). Mudou o site, o app já mostra; só mudança em `android/` pede APK novo (`android/gerar.sh`, subindo `VERSAO` e `CODIGO`). A chave de assinatura fica fora do repositório, em `~/.classul-android`. |
| `server/` | Versão antiga para VPS/Docker. **Não é o que roda em produção.** |
| `conector-mimaki/` | Conector da impressora UV Mimaki UJF-3042FX (C#, compilado no próprio Windows pelo `instalar.bat`). Roda no computador ligado à máquina pelo USB e atende a aba Mimaki em `http://127.0.0.1:47042`. Só aceita pedidos vindos do endereço de produção. |
| `tools/` | Utilitários locais (Corel, fichas de arte, NF-e). |
| `smoke-test-*.mjs` | Testes de ponta a ponta com pg-mem. |
| `HERMES.md` | Contrato da API do bot Hermes. |

Deploy: `vercel.json` → build `cd web && npm install && npm run build`, saída `web/dist`,
`/api/(.*)` reescrito para `api/index`, região `gru1`.

## Convenções

- Auth: rotas privadas exigem `Authorization: Bearer <API_TOKEN>`. Rotas públicas
  (health, webhooks, `/api/leads/track`, `/api/photos/:id`, imagens de placa) ficam **antes**
  do middleware de auth em `api/index.js`.
- Header `X-Classul-User` diz qual funcionário fez a ação (sem senha).
- Schema muda **só** em `lib/db.js` → `ensureSchema()`, sempre de forma aditiva e idempotente.
- Datas e relatórios no fuso `America/Sao_Paulo`. Valores em dinheiro podem vir como TEXT: parse em JS.
- Modais usam `createPortal(document.body)`. Modo escuro: variáveis + overrides em `web/src/index.css`.
- Kanban: `novo → producao → pronto → entregue`. WhatsApp automático só em `pronto` e `entregue`.
  Ações em vários pedidos de uma vez nunca movem para essas duas etapas.
- Telas principais: **Hoje** (o que espera alguém e entregas da semana), **Atendimento** (Fila, Conversas,
  Hermes, Simulador) e **Pedidos** (Quadro, Lista, Arquivados). A fila vem de `GET /api/painel`
  (`lib/painel.js`), que só lê.
- Conteúdo da extensão (mensagens rápidas, fotos, catálogo) vem da API
  (`GET /api/extension/config`). Mudar **dado** não exige nova versão; mudar **código** da
  extensão exige subir a versão no `manifest.json`, e o Lucas recarrega manualmente.
- Mimaki: a arte vai do navegador direto para o conector (`web/src/mimaki.js`), sem passar pelo servidor. O zip do
  conector tem perfis de cor de terceiros e **não vai para o git**: fica na tabela `mimaki_conector`. Mudou o conector?
  Suba `VERSAO` em `Conector.cs`, rode `tools/mimaki/empacotar.mjs` e guarde o zip novo pela própria aba.
  Posição, escala, giro, cópias e corte são feitos no conector (`Ajustes`/`Peca`); a tela só desenha. O zero é o canto
  direito de baixo da mesa. As contas da tela ficam em `web/src/mimakiMesa.js` e têm de seguir a mesma ordem do
  conector: corta, espelha, gira. A tela precisa continuar funcionando com conector antigo (sem `trabalho.ajustes`).
  Cada impressão vai para a tabela `mimaki_impressoes` (só dados e miniatura, nunca a arte). Quem anota é a tela que mandou
  imprimir (`web/src/mimakiHistorico.js`), com fila no navegador; a rota aceita repetição e não reabre o que já terminou.
  Imprime **de verdade**: nunca teste contra a máquina sem o Lucas por perto.
- **Visual e comportamento das telas: leia o [DESIGN.md](DESIGN.md) antes de criar ou mudar uma tela.**
- Cores da marca (site e peças): verde `#62bb46`, vermelho `#ee3b33`, amarelo `#ffd600`, fonte Plus Jakarta Sans. O sistema por dentro é preto no branco, com Geist.

## Acesso do Muse ao sistema em produção (API)

O Muse tem chave própria (Configurações → *Muse (agente da Meta)*, com interruptor) e usa as
mesmas ferramentas do Hermes, mandando `Authorization: Bearer <chave do Muse>`:

- `GET  /api/hermes/ping`: confere se a chave vale (`"agente": "muse"`).
- `GET  /api/hermes/tools?format=openai|anthropic`: catálogo de ferramentas.
- `POST /api/hermes/call` com `{ "tool": "listar_pedidos", "args": {} }`: executa uma.
- `GET  /api/hermes/arquivo?ref=...`: baixa um arquivo pela ref.

Essas ferramentas mexem em **dados reais** (pedidos, clientes, WhatsApp para clientes). Use
para operar o sistema quando o Lucas pedir, não para testar código. Tudo fica registrado com o
prefixo `Muse ·`. Detalhes de cada ferramenta: `HERMES.md`.

## Rodar e testar

Requisitos: Node 20+.

```bash
npm install            # raiz (API)
cd web && npm install && npm run build   # frontend
```

Testes (sem rede, banco em memória):

```bash
node smoke-test.mjs
node smoke-test-quotes.mjs   # etc.
node smoke-test-historico.mjs   # histórico do pedido, novidades, agenda e Desfazer
node smoke-test-study-web.mjs   # estudos: vocabulário, tons e textos (sem banco)
```

> Os `smoke-test-*.mjs` usam a pasta em que estão, então valem para qualquer clone. Os de Hermes e
> uploader usam porta fixa: rode-os um por vez. **Nunca** rode `smoke-test-real-db.mjs`: ele usa o banco de produção.

`dev-server.mjs` também lê o `.env` real e, portanto, escreve em produção. Não use para testes
com escrita.

## Fluxo de trabalho esperado

1. Crie uma branch, faça a mudança e rode o smoke test relacionado + `npm run build` do `web/`.
2. Se mexer em `extension/`, suba a versão no `manifest.json` e rode `npm run build` lá.
3. Abra PR para `main` com descrição em português do que mudou e de como foi testado.
4. Depois do merge, a Vercel publica sozinha. Confira só com GET (ex.: `/api/health`).

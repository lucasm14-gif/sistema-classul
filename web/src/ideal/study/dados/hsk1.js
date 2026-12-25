// Vocabulário do HSK 1 (as 150 palavras da lista clássica e algumas de uso diário), em
// pacotes por assunto, na ordem em que vale a pena aprender. Fica no próprio app: abre na
// hora, sem esperar o Hermes. As frases são separadas por palavra (espaço), e o pinyin
// delas é montado a partir do dicionário, então nunca diverge da palavra.

const PACOTES = [
  ['Primeiras palavras', `
你|nǐ|você
好|hǎo|bom, bem
你好|nǐ hǎo|olá
我|wǒ|eu
是|shì|ser
不|bù|não
谢谢|xièxie|obrigado
不客气|bú kèqi|de nada
再见|zàijiàn|tchau, até logo
对不起|duìbuqǐ|desculpe
没关系|méi guānxi|não tem problema
很|hěn|muito`],
  ['Pessoas', `
他|tā|ele
她|tā|ela
我们|wǒmen|nós
人|rén|pessoa
的|de|partícula de posse (meu, seu, de)
谁|shéi|quem
朋友|péngyou|amigo
老师|lǎoshī|professor
学生|xuésheng|estudante
同学|tóngxué|colega de classe
先生|xiānsheng|senhor
小姐|xiǎojiě|senhorita`],
  ['Apresentar-se', `
叫|jiào|chamar-se
什么|shénme|o quê, qual
名字|míngzi|nome
吗|ma|partícula de pergunta
呢|ne|e você? (devolve a pergunta)
认识|rènshi|conhecer (alguém)
高兴|gāoxìng|contente
中国|Zhōngguó|China
北京|Běijīng|Pequim
汉语|Hànyǔ|língua chinesa
说|shuō|falar
会|huì|saber fazer (habilidade)
巴西|Bāxī|Brasil`],
  ['Números e idade', `
一|yī|um
二|èr|dois
三|sān|três
四|sì|quatro
五|wǔ|cinco
六|liù|seis
七|qī|sete
八|bā|oito
九|jiǔ|nove
十|shí|dez
几|jǐ|quantos (até dez)
岁|suì|anos de idade
多|duō|muito, numeroso`],
  ['Família e casa', `
家|jiā|casa, família
爸爸|bàba|pai
妈妈|māma|mãe
儿子|érzi|filho
女儿|nǚ'ér|filha
有|yǒu|ter
没有|méiyǒu|não ter
个|gè|classificador geral
和|hé|e (entre coisas)
都|dōu|todos, ambos
爱|ài|amar
狗|gǒu|cachorro
猫|māo|gato`],
  ['Isto e aquilo', `
这|zhè|isto, este
那|nà|aquilo, aquele
哪|nǎ|qual
本|běn|classificador de livros
书|shū|livro
字|zì|caractere, letra
东西|dōngxi|coisa
些|xiē|alguns, uns
桌子|zhuōzi|mesa
椅子|yǐzi|cadeira
电脑|diànnǎo|computador
电视|diànshì|televisão`],
  ['Comer e beber', `
吃|chī|comer
喝|hē|beber
水|shuǐ|água
茶|chá|chá
米饭|mǐfàn|arroz cozido
菜|cài|prato, verdura
水果|shuǐguǒ|fruta
苹果|píngguǒ|maçã
杯子|bēizi|copo, xícara
饭店|fàndiàn|restaurante
想|xiǎng|querer, pensar
喜欢|xǐhuan|gostar
要|yào|querer, precisar
咖啡|kāfēi|café`],
  ['Compras', `
买|mǎi|comprar
钱|qián|dinheiro
块|kuài|yuan (moeda, na fala)
多少|duōshao|quanto, quantos
商店|shāngdiàn|loja
衣服|yīfu|roupa
大|dà|grande
小|xiǎo|pequeno
太|tài|demais
少|shǎo|pouco
漂亮|piàoliang|bonito
一点儿|yìdiǎnr|um pouco`],
  ['Tempo e datas', `
今天|jīntiān|hoje
明天|míngtiān|amanhã
昨天|zuótiān|ontem
现在|xiànzài|agora
点|diǎn|hora (no relógio)
分钟|fēnzhōng|minuto
年|nián|ano
月|yuè|mês, lua
号|hào|dia do mês, número
星期|xīngqī|semana
上午|shàngwǔ|manhã
中午|zhōngwǔ|meio-dia
下午|xiàwǔ|tarde
时候|shíhou|momento, hora`],
  ['Lugares', `
在|zài|estar em
哪儿|nǎr|onde
里|lǐ|dentro
上|shàng|em cima
下|xià|embaixo
前面|qiánmiàn|na frente
后面|hòumiàn|atrás
学校|xuéxiào|escola
医院|yīyuàn|hospital
去|qù|ir
来|lái|vir
回|huí|voltar
住|zhù|morar`],
  ['Ações do dia', `
看|kàn|olhar, ler, assistir
看见|kànjiàn|ver, avistar
听|tīng|ouvir
读|dú|ler em voz alta
写|xiě|escrever
做|zuò|fazer
坐|zuò|sentar, ir de (transporte)
开|kāi|abrir, dirigir
学习|xuéxí|estudar
工作|gōngzuò|trabalhar, trabalho
睡觉|shuìjiào|dormir
打电话|dǎ diànhuà|telefonar
电影|diànyǐng|filme
了|le|ação concluída, mudança`],
  ['Clima, transporte e pedidos', `
天气|tiānqì|tempo, clima
冷|lěng|frio
热|rè|quente
下雨|xià yǔ|chover
怎么|zěnme|como
怎么样|zěnmeyàng|que tal, como está
能|néng|poder, conseguir
请|qǐng|por favor
喂|wéi|alô
医生|yīshēng|médico
飞机|fēijī|avião
出租车|chūzūchē|táxi`]
];

// Palavras de apoio: aparecem nas frases e histórias, mas não entram no baralho.
const APOIO = `
也|yě|também
两|liǎng|dois (de alguma coisa)
给|gěi|dar, para
还|hái|ainda
贵|guì|caro
真|zhēn|muito, de verdade
吧|ba|vamos (sugestão)
国|guó|país
杯|bēi|xícara (medida)
件|jiàn|classificador de roupas
只|zhī|classificador de animais
饭|fàn|refeição
车|chē|carro
分|fēn|minuto (no relógio)
今年|jīnnián|este ano
明年|míngnián|ano que vem
下面|xiàmiàn|embaixo
汉字|Hànzì|caracteres chineses
好吃|hǎochī|gostoso
你们|nǐmen|vocês
它|tā|ele, ela (animal ou coisa)
可是|kěshì|mas
还是|háishi|ou (em pergunta)
百|bǎi|cem
那儿|nàr|lá, ali
开始|kāishǐ|começar
请问|qǐngwèn|com licença, posso perguntar
走路|zǒulù|ir a pé
晚上|wǎnshang|noite
见|jiàn|ver, encontrar
安娜|Ānnà|Anna
小明|Xiǎo Míng|Xiao Ming (nome)
王|Wáng|Wang (sobrenome)
李|Lǐ|Li (sobrenome)
服务员|fúwùyuán|garçom`;

const FRASES = `
你好 ！ 你 好 吗 ？|Olá! Tudo bem?
我 很 好 ， 谢谢 。|Estou bem, obrigado.
谢谢 你 ！|Obrigado a você!
不客气 ， 再见 ！|De nada, até logo!
对不起 ， 老师 。|Desculpe, professor.
没关系 ！|Não tem problema!
我 不 是 老师 。|Eu não sou professor.
我 是 巴西 人 。|Eu sou brasileiro.
他 是 我 的 朋友 。|Ele é meu amigo.
她 是 谁 ？|Quem é ela?
我们 是 同学 。|Nós somos colegas de classe.
她 是 汉语 老师 。|Ela é professora de chinês.
王 先生 是 老师 。|O senhor Wang é professor.
李 小姐 是 学生 。|A senhorita Li é estudante.
你 是 哪 国 人 ？|De que país você é?
你 叫 什么 名字 ？|Como você se chama?
我 叫 安娜 。|Eu me chamo Anna.
认识 你 很 高兴 。|Prazer em conhecer você.
你 是 中国 人 吗 ？|Você é chinês?
我 是 学生 ， 你 呢 ？|Eu sou estudante, e você?
我 会 说 一点儿 汉语 。|Eu sei falar um pouco de chinês.
他 住 在 北京 。|Ele mora em Pequim.
我 不 会 说 汉语 。|Eu não sei falar chinês.
你 几 岁 ？|Quantos anos você tem? (para criança)
你 今年 多 大 ？|Quantos anos você tem? (para adulto)
我 二 十 五 岁 。|Eu tenho vinte e cinco anos.
他 三 十 岁 。|Ele tem trinta anos.
一 、 二 、 三 ！|Um, dois, três!
我 有 四 个 苹果 。|Eu tenho quatro maçãs.
现在 六 点 。|Agora são seis horas.
今天 七 月 八 号 。|Hoje é dia oito de julho.
我们 有 九 个 人 。|Somos nove pessoas.
我 家 有 四 个 人 。|Na minha família há quatro pessoas.
我 爸爸 是 医生 。|Meu pai é médico.
我 妈妈 很 漂亮 。|Minha mãe é muito bonita.
她 有 一 个 儿子 和 一 个 女儿 。|Ela tem um filho e uma filha.
我 没有 狗 。|Eu não tenho cachorro.
我 爱 我 的 家 。|Eu amo minha família.
我们 都 是 学生 。|Todos nós somos estudantes.
我 家 有 一 只 猫 。|Lá em casa tem um gato.
这 是 什么 ？|O que é isto?
那 是 我 的 书 。|Aquele é o meu livro.
这 本 书 很 好 。|Este livro é muito bom.
你 喜欢 哪 个 ？|De qual você gosta?
这 些 东西 是 谁 的 ？|De quem são estas coisas?
桌子 上 有 一 个 电脑 。|Em cima da mesa há um computador.
椅子 下面 有 一 只 猫 。|Embaixo da cadeira há um gato.
这 个 字 怎么 读 ？|Como se lê este caractere?
我 不 看 电视 。|Eu não vejo televisão.
你 想 吃 什么 ？|O que você quer comer?
我 想 喝 水 。|Eu quero beber água.
他 喜欢 喝 茶 。|Ele gosta de beber chá.
我 要 一 杯 咖啡 。|Eu quero um café.
这 个 菜 很 好吃 。|Este prato é muito gostoso.
妈妈 做 米饭 。|A mamãe faz arroz.
我 喜欢 吃 水果 。|Eu gosto de comer fruta.
我 买 三 个 苹果 。|Eu compro três maçãs.
这 是 我 的 杯子 。|Este é o meu copo.
我们 去 饭店 吃 中国 菜 。|Vamos ao restaurante comer comida chinesa.
这 个 多少 钱 ？|Quanto custa este?
十 五 块 钱 。|Quinze yuans.
太 贵 了 ！|Caro demais!
我 想 买 衣服 。|Eu quero comprar roupa.
这 件 衣服 太 大 了 。|Esta roupa é grande demais.
这 个 商店 很 小 。|Esta loja é bem pequena.
你 的 衣服 很 漂亮 。|Sua roupa é muito bonita.
我 的 钱 很 少 。|Eu tenho pouco dinheiro.
我 想 买 一点儿 水果 。|Eu quero comprar um pouco de fruta.
商店 里 人 很 多 。|Dentro da loja há muita gente.
今天 星期 几 ？|Que dia da semana é hoje?
今天 几 月 几 号 ？|Que dia é hoje?
明天 是 星期 五 。|Amanhã é sexta-feira.
昨天 我 在 家 。|Ontem eu estava em casa.
现在 几 点 ？|Que horas são?
现在 三 点 十 分 。|São três e dez.
我 上午 学习 汉语 。|De manhã eu estudo chinês.
中午 我 在 学校 吃 饭 。|Ao meio-dia eu como na escola.
他 下午 去 医院 。|Ele vai ao hospital à tarde.
你 什么 时候 来 ？|Quando você vem?
我 学习 了 三 十 分钟 。|Eu estudei trinta minutos.
一 年 有 十 二 个 月 。|Um ano tem doze meses.
你 在 哪儿 ？|Onde você está?
我 在 家 里 。|Estou em casa.
商店 在 学校 前面 。|A loja fica na frente da escola.
医院 在 饭店 后面 。|O hospital fica atrás do restaurante.
你 去 哪儿 ？|Aonde você vai?
我 去 学校 。|Eu vou à escola.
他 明天 来 我 家 。|Ele vem à minha casa amanhã.
你 几 点 回 家 ？|A que horas você volta para casa?
你 住 在 哪儿 ？|Onde você mora?
书 在 桌子 上 。|O livro está em cima da mesa.
猫 在 椅子 下 。|O gato está embaixo da cadeira.
我 在 看 书 。|Eu estou lendo.
你 看见 我 的 猫 了 吗 ？|Você viu o meu gato?
你 听 ， 下雨 了 。|Escute, começou a chover.
请 读 这 个 字 。|Leia este caractere, por favor.
我 会 写 汉字 。|Eu sei escrever caracteres chineses.
你 在 做 什么 ？|O que você está fazendo?
请 坐 。|Sente-se, por favor.
他 会 开 车 。|Ele sabe dirigir.
他 在 医院 工作 。|Ele trabalha no hospital.
我 想 睡觉 。|Eu quero dormir.
妈妈 在 打电话 。|A mamãe está ao telefone.
我们 去 看 电影 吧 。|Vamos ver um filme.
他 去 商店 了 。|Ele foi à loja.
今天 天气 怎么样 ？|Como está o tempo hoje?
北京 很 冷 。|Pequim é bem fria.
今天 太 热 了 。|Hoje está quente demais.
明天 会 下雨 吗 ？|Vai chover amanhã?
你 怎么 去 ？|Como você vai?
我 坐 出租车 去 。|Eu vou de táxi.
他 坐 飞机 去 中国 。|Ele vai de avião para a China.
你 能 来 吗 ？|Você consegue vir?
喂 ， 王 先生 在 吗 ？|Alô, o senhor Wang está?
请 喝 茶 。|Tome um chá, por favor.`;

// Peças do caractere e um gancho para lembrar. É memorização, não história da escrita.
const PECAS = `
你|亻 pessoa + 尔|A pessoa que está na sua frente.
好|女 mulher + 子 criança|Mãe com o filho: coisa boa.
我|手 mão + 戈 lança|A mão que segura a lança: eu me defendo.
是|日 sol + base firme|Claro como o sol em chão firme: é isso.
不|risco no topo que barra|Tem um teto fechando a passagem: não.
谢|讠 fala + 身 corpo + 寸|Agradece com a fala e curvando o corpo.
见|olho sobre pernas|Um olho que anda por aí: ver.
他|亻 pessoa + 也|Uma pessoa qualquer: ele.
她|女 mulher + 也|O mesmo som, com a peça de mulher: ela.
们|亻 pessoa + 门 porta|Várias pessoas na porta: plural.
人|duas pernas andando|Uma pessoa caminhando.
的|白 branco + 勺 colher|A colher branca de alguém: posse.
谁|讠 fala + 隹 pássaro|Quem é que está piando?
朋|月 + 月|Dois iguais lado a lado: amigos.
友|mão + 又 mão|Duas mãos que se ajudam.
学|cobertura + 子 criança|A criança debaixo do teto, aprendendo.
生|broto saindo da terra|O que nasce e cresce.
小|traço central + dois pingos|Partido em pedacinhos: pequeno.
叫|口 boca + 丩|Chamar com a boca.
名|夕 noite + 口 boca|No escuro, você diz o seu nome.
字|宀 teto + 子 criança|A criança em casa aprendendo as letras.
吗|口 boca + 马 (som mǎ)|A boca avisa que é pergunta; 马 dá o som.
妈|女 mulher + 马 (som mǎ)|Mulher que soa como 马: mãe.
呢|口 boca + 尼 (som ní)|A boca que devolve a pergunta.
认|讠 fala + 人 pessoa|Falar com a pessoa: conhecer.
识|讠 fala + 只|Saber dizer: reconhecer.
高|torre com telhado|Um prédio alto.
很|彳 passo + 艮|Um passo a mais: muito.
中|linha no meio do quadro|Bem no centro.
国|囗 fronteira + 玉 jade|O tesouro guardado dentro das fronteiras.
北|duas pessoas de costas|De costas para o frio: norte.
汉|氵 água + 又|Vem do rio Han.
语|讠 fala + 吾 (som wú)|A fala de um povo: língua.
说|讠 fala + 兑|A peça de fala à esquerda entrega: falar.
会|人 pessoa + 云 nuvem|Cabeça nas nuvens, mas sabe fazer.
岁|山 montanha + 夕 noite|Cada ano, mais uma montanha.
多|夕 noite + 夕 noite|Noite após noite: muito.
家|宀 teto + 豕 porco|Na casa antiga, o porco morava sob o teto.
爸|父 pai + 巴 (som bā)|Pai em cima, o som embaixo.
女|figura ajoelhada|Mulher: aparece dentro de muitos outros.
有|mão + 月 carne|A mão que segura: ter.
没|氵 água + 殳|Afundou na água: não tem mais.
和|禾 cereal + 口 boca|Grão e boca combinam: junto com.
爱|garra + cobertura + 友 amigo|Mão que cobre e protege o amigo: amar.
狗|犭 animal + 句 (som gōu)|Bicho que soa como 句.
猫|犭 animal + 苗 (som miáo)|O bicho que faz miáo.
这|文 texto + 辶 caminho|Este texto aqui, no caminho.
哪|口 boca + 那 aquele|"Aquele" com boca vira pergunta: qual?
本|木 árvore + traço na raiz|A raiz, a origem: o livro.
桌|alto + 木 madeira|Madeira com tampo alto: mesa.
椅|木 madeira + 奇 (som qí)|Madeira para sentar: cadeira.
电|raio com cauda|Um raio descendo: eletricidade.
脑|月 corpo + cabeça|Parte do corpo que pensa: cérebro.
视|礻+ 见 ver|Tem 见 dentro: ver.
吃|口 boca + 乞|Boca pedindo comida.
喝|口 boca + 曷|Boca seca querendo beber.
水|corrente com respingos|Um rio com água dos lados.
茶|艹 planta + 人 pessoa + 木 árvore|A pessoa entre as folhas e a árvore, colhendo chá.
米|grãos espalhados|Arroz caindo para todo lado.
饭|饣 comida + 反 (som fǎn)|Peça de comida à esquerda: refeição.
菜|艹 planta + 采 colher|Planta que se colhe: verdura.
果|fruta sobre 木 árvore|A fruta no alto da árvore.
杯|木 madeira + 不 não|Copo que não é de vidro, é de madeira.
想|相 + 心 coração|Querer é pensar com o coração.
欢|又 + 欠|Boca aberta de alegria.
买|cobertura + 头|Botou na cabeça, vai comprar.
钱|钅 metal + 戋 (som jiān)|Moeda é metal.
块|土 terra + 夬|Um torrão, um pedaço: a unidade do dinheiro.
衣|gola e barra de roupa|O desenho de um casaco.
大|pessoa de braços abertos|Deste tamanho!
太|大 grande + um ponto|Grande e ainda mais um pouco: demais.
少|小 pequeno + traço|Do pequeno ainda tiraram: pouco.
点|占 + 灬 fogo|Quatro faíscas, uma para cada hora marcada.
天|大 pessoa + linha em cima|O que fica acima da pessoa: céu, dia.
明|日 sol + 月 lua|Sol e lua juntos: claro, o amanhã.
昨|日 sol + 乍 (som zhà)|O sol que já passou: ontem.
分|八 dividir + 刀 faca|A faca que divide a hora em minutos.
钟|钅 metal + 中 (som zhōng)|O sino de metal que faz zhōng: relógio.
月|lua crescente|A lua, que conta os meses.
星|日 sol + 生 nascer|Pequenos sóis que nascem à noite: estrela.
时|日 sol + 寸 medida|Medir o sol: tempo.
里|田 campo + 土 terra|Dentro da vila, entre campo e terra.
上|traço acima da linha|Está em cima.
下|traço abaixo da linha|Está embaixo.
面|rosto com moldura|A face, o lado.
校|木 madeira + 交 (som jiāo)|O prédio de madeira onde se cruzam alunos.
医|匚 caixa + 矢 flecha|Tirar a flecha e guardar na caixa: curar.
去|土 terra + 厶|Deixar a terra para trás: ir.
回|um quadro dentro do outro|Dá a volta e retorna ao começo.
住|亻 pessoa + 主 (som zhǔ)|A pessoa dona do lugar: morar.
看|手 mão + 目 olho|Mão sobre os olhos para enxergar longe.
听|口 boca + 斤|Uma boca fala, você escuta.
读|讠 fala + 卖 vender|Ler alto, como quem anuncia para vender.
做|亻 pessoa + 故|Pessoa em ação: fazer.
坐|人 + 人 + 土 terra|Duas pessoas sentadas no chão.
工|esquadro|A ferramenta de quem trabalha.
作|亻 pessoa + 乍|A pessoa produzindo.
睡|目 olho + 垂 cair|Os olhos caindo de sono.
打|扌 mão + 丁|A mão que bate, ou que disca.
话|讠 fala + 舌 língua|Fala com a língua: palavras.
冷|冫 gelo + 令 (som lìng)|Os dois pingos de gelo: frio.
热|执 + 灬 fogo|Fogo embaixo: quente.
雨|gotas sob a nuvem|Chuva caindo na janela.
怎|乍 + 心 coração|O coração em dúvida: como?
请|讠 fala + 青 (som qīng)|A fala educada: por favor.
喂|口 boca + 畏|A boca no telefone: alô.
飞|asas batendo|Um pássaro em pleno voo.
机|木 madeira + 几 (som jī)|Engenhoca de madeira: máquina.
车|carroça vista de cima|Eixo e rodas.
书|traços de pincel|A caneta que não para: livro.
写|冖 cobertura + 与|Curvado sobre a página, escrevendo.`;

const linhas = (t) => t.trim().split('\n').map((l) => l.trim().split('|'));

export const palavras = PACOTES.flatMap(([pacote, t], p) => linhas(t).map(([hanzi, pinyin, pt], i) => ({ hanzi, pinyin, pt, pacote: p, ordem: p * 100 + i })));
export const pacotes = PACOTES.map(([nome], i) => ({ i, nome, palavras: palavras.filter((w) => w.pacote === i) }));

export const dicionario = new Map(linhas(APOIO).map(([hanzi, pinyin, pt]) => [hanzi, { hanzi, pinyin, pt }]));
for (const w of palavras) dicionario.set(w.hanzi, w);

const PONTO = /^[。？！，、：；“”…]+$/;
export const ehPonto = (t) => PONTO.test(t);

/** "我 很 好 。" → { zh, tokens, pinyin } com o pinyin vindo do dicionário. */
export function montarFrase(txt, pt) {
  const tokens = txt.trim().split(/\s+/);
  let pinyin = '';
  for (const t of tokens) {
    if (ehPonto(t)) pinyin = pinyin.trimEnd() + ({ '。': '.', '？': '?', '！': '!', '，': ',', '、': ',', '：': ':', '…': '…' }[t] || '') + ' ';
    else pinyin += `${dicionario.get(t)?.pinyin || t} `;
  }
  // maiúscula no começo e depois de cada ponto final
  pinyin = pinyin.trim().replace(/(^|[.?!…]\s+)(\p{Ll})/gu, (_, a, l) => a + l.toUpperCase());
  return { zh: tokens.join(''), tokens, pinyin, pt };
}

export const frases = linhas(FRASES).map(([zh, pt]) => montarFrase(zh, pt));
export const frasesCom = (hanzi) => frases.filter((f) => f.tokens.includes(hanzi));

export const pecas = new Map(linhas(PECAS).map(([c, partes, gancho]) => [c, { c, partes, gancho }]));
export const pecasDe = (palavra) => [...palavra].map((c) => pecas.get(c)).filter(Boolean);

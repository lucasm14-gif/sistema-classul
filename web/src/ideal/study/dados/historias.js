import { montarFrase } from './hsk1.js';

// Histórias curtas só com palavras do HSK 1 (e poucas de apoio, com a tradução no toque).
// Ler e ouvir algo que se entende quase todo é o que faz a língua "assentar".

const H = [
  ['encontro', 'Primeiro encontro', 'Anna conhece Xiao Ming', 2, [
    ['安娜', '你好 ！ 我 叫 安娜 。 你 叫 什么 名字 ？', 'Olá! Eu me chamo Anna. Como você se chama?'],
    ['小明', '你好 ！ 我 叫 小明 。 认识 你 很 高兴 。', 'Olá! Eu me chamo Xiao Ming. Prazer em conhecer você.'],
    ['安娜', '你 是 学生 吗 ？', 'Você é estudante?'],
    ['小明', '是 ， 我 是 学生 。 你 呢 ？', 'Sim, sou estudante. E você?'],
    ['安娜', '我 不 是 学生 ， 我 是 老师 。', 'Eu não sou estudante, sou professora.'],
    ['小明', '你 是 哪 国 人 ？', 'De que país você é?'],
    ['安娜', '我 是 巴西 人 。', 'Eu sou brasileira.']
  ], [
    ['O que a Anna faz?', ['É professora', 'É estudante', 'É médica'], 0],
    ['De onde ela é?', ['Da China', 'Do Brasil', 'Ela não diz'], 1]
  ]],
  ['familia', 'Quatro na família', 'Uma conta que não fecha', 4, [
    ['安娜', '你 家 有 几 个 人 ？', 'Quantas pessoas tem na sua família?'],
    ['小明', '我 家 有 四 个 人 ： 爸爸 、 妈妈 、 我 和 一 只 猫 。', 'Quatro pessoas: meu pai, minha mãe, eu e um gato.'],
    ['安娜', '猫 不 是 人 ！', 'Gato não é pessoa!'],
    ['小明', '可是 我们 都 很 爱 它 。', 'Mas todos nós o amamos muito.'],
    ['安娜', '我 没有 猫 ， 我 有 两 只 狗 。', 'Eu não tenho gato, tenho dois cachorros.']
  ], [
    ['Quantas pessoas, de verdade, há na família de Xiao Ming?', ['Duas', 'Três', 'Quatro'], 1],
    ['O que a Anna tem?', ['Dois cachorros', 'Um gato', 'Um filho'], 0]
  ]],
  ['restaurante', 'No restaurante', 'Pedir comida e pagar', 6, [
    ['服务员', '你好 ！ 你们 想 吃 什么 ？', 'Olá! O que vocês querem comer?'],
    ['安娜', '我 想 吃 米饭 和 这 个 菜 。', 'Quero arroz e este prato.'],
    ['服务员', '你 喝 茶 还是 喝 咖啡 ？', 'Você toma chá ou café?'],
    ['安娜', '我 不 喜欢 咖啡 ， 我 要 一 杯 茶 。', 'Não gosto de café, quero um chá.'],
    ['服务员', '好 ， 请 坐 。', 'Certo, sente-se, por favor.'],
    ['安娜', '这 个 菜 真 好吃 ！ 多少 钱 ？', 'Este prato é gostoso mesmo! Quanto é?'],
    ['服务员', '三 十 五 块 。', 'Trinta e cinco yuans.']
  ], [
    ['O que a Anna bebe?', ['Café', 'Água', 'Chá'], 2],
    ['Quanto ela paga?', ['25 yuans', '35 yuans', '53 yuans'], 1]
  ]],
  ['roupa', 'Pechinchando', 'Comprar roupa sem pagar caro', 7, [
    ['安娜', '你好 ！ 这 件 衣服 多少 钱 ？', 'Olá! Quanto custa esta roupa?'],
    ['王', '两 百 块 。', 'Duzentos yuans.'],
    ['安娜', '太 贵 了 ！ 一 百 块 ， 怎么样 ？', 'Caro demais! Cem yuans, que tal?'],
    ['王', '一 百 五 十 块 。 你 看 ， 这 件 衣服 很 漂亮 。', 'Cento e cinquenta. Olhe, esta roupa é muito bonita.'],
    ['安娜', '这 件 太 大 了 。 有 小 一点儿 的 吗 ？', 'Esta é grande demais. Tem uma um pouco menor?'],
    ['王', '有 ， 在 那儿 。', 'Tem, está ali.'],
    ['安娜', '好 ， 我 买 了 ！', 'Certo, vou levar!']
  ], [
    ['Qual foi o preço que o vendedor ofereceu depois?', ['100', '150', '200'], 1],
    ['Qual era o problema da roupa?', ['Era grande demais', 'Era feia', 'Era pequena demais'], 0]
  ]],
  ['cinema', 'Atrasados', 'O filme já vai começar', 8, [
    ['安娜', '现在 几 点 ？', 'Que horas são?'],
    ['小明', '现在 三 点 。', 'São três horas.'],
    ['安娜', '电影 几 点 开始 ？', 'A que horas começa o filme?'],
    ['小明', '三 点 十 分 。', 'Três e dez.'],
    ['安娜', '什么 ！ 我们 还 在 家 里 ！', 'O quê! Nós ainda estamos em casa!'],
    ['小明', '没关系 ， 我们 坐 出租车 去 。', 'Não tem problema, vamos de táxi.']
  ], [
    ['Quanto tempo falta para o filme?', ['Dez minutos', 'Três minutos', 'Uma hora'], 0],
    ['Como eles vão?', ['A pé', 'De táxi', 'De avião'], 1]
  ]],
  ['perdido', 'Onde fica o hospital?', 'Perguntar o caminho', 9, [
    ['安娜', '请问 ， 医院 在 哪儿 ？', 'Com licença, onde fica o hospital?'],
    ['李', '医院 在 学校 后面 。', 'O hospital fica atrás da escola.'],
    ['安娜', '学校 在 哪儿 ？', 'E onde fica a escola?'],
    ['李', '你 看 ， 学校 在 那 个 商店 前面 。 你 怎么 去 ？', 'Olhe, a escola fica na frente daquela loja. Como você vai?'],
    ['安娜', '我 走路 去 。 谢谢 你 ！', 'Vou a pé. Obrigada!'],
    ['李', '不客气 ， 再见 ！', 'De nada, até logo!']
  ], [
    ['O hospital fica…', ['atrás da escola', 'dentro da loja', 'na frente da escola'], 0],
    ['Como a Anna vai até lá?', ['De táxi', 'A pé', 'De carro'], 1]
  ]],
  ['telefone', 'Ao telefone', 'Combinar um programa', 11, [
    ['安娜', '喂 ， 你好 ！ 是 小明 吗 ？', 'Alô, olá! É o Xiao Ming?'],
    ['小明', '是 我 。 你 是 谁 ？', 'Sou eu. Quem é?'],
    ['安娜', '我 是 安娜 。 你 在 做 什么 ？', 'É a Anna. O que você está fazendo?'],
    ['小明', '我 在 家 看 书 。 你 呢 ？', 'Estou em casa lendo. E você?'],
    ['安娜', '我 想 去 看 电影 。 你 能 来 吗 ？', 'Quero ir ver um filme. Você consegue vir?'],
    ['小明', '今天 不 能 ， 我 要 工作 。 明天 怎么样 ？', 'Hoje não dá, preciso trabalhar. Que tal amanhã?'],
    ['安娜', '好 ， 明天 下午 见 ！', 'Certo, até amanhã à tarde!']
  ], [
    ['Por que ele não pode ir hoje?', ['Está doente', 'Precisa trabalhar', 'Já viu o filme'], 1],
    ['Quando vão se encontrar?', ['Amanhã à tarde', 'Hoje à noite', 'Amanhã de manhã'], 0]
  ]],
  ['chuva', 'Frio em Pequim', 'Falar do tempo', 11, [
    ['安娜', '今天 北京 的 天气 怎么样 ？', 'Como está o tempo em Pequim hoje?'],
    ['小明', '很 冷 ， 下午 会 下雨 。', 'Muito frio, e à tarde vai chover.'],
    ['安娜', '昨天 也 下雨 了 吗 ？', 'Ontem também choveu?'],
    ['小明', '昨天 没有 下雨 。 巴西 现在 冷 吗 ？', 'Ontem não choveu. No Brasil está frio agora?'],
    ['安娜', '不 冷 ， 巴西 现在 很 热 ！', 'Não, no Brasil agora está muito quente!'],
    ['小明', '我 想 坐 飞机 去 巴西 ！', 'Quero pegar um avião para o Brasil!']
  ], [
    ['Como foi o dia de ontem em Pequim?', ['Choveu', 'Não choveu', 'Ele não sabe'], 1],
    ['Como está o Brasil?', ['Quente', 'Frio', 'Chovendo'], 0]
  ]],
  ['professora', 'A professora Li', 'Uma filha muito estudiosa', 10, [
    ['', '李 老师 在 学校 工作 。', 'A professora Li trabalha na escola.'],
    ['', '她 上午 八 点 去 学校 。', 'Ela vai para a escola às oito da manhã.'],
    ['', '她 的 学生 都 喜欢 她 。', 'Todos os alunos gostam dela.'],
    ['', '下午 她 回 家 ， 喝 一 杯 茶 。', 'À tarde ela volta para casa e toma um chá.'],
    ['', '她 的 女儿 在 看 电视 。', 'A filha dela está vendo televisão.'],
    ['李', '你 今天 学习 了 吗 ？', 'Você estudou hoje?'],
    ['女儿', '妈妈 ， 我 在 学习 看 电视 ！', 'Mamãe, eu estou estudando como ver televisão!']
  ], [
    ['A que horas a professora vai para a escola?', ['Às seis', 'Às oito', 'Às dez'], 1],
    ['O que a filha estava fazendo?', ['Vendo televisão', 'Estudando', 'Tomando chá'], 0]
  ]],
  ['meudia', 'Meu dia', 'Um diário para copiar e trocar pelo seu', 10, [
    ['', '我 是 学生 ， 我 住 在 巴西 。', 'Eu sou estudante, moro no Brasil.'],
    ['', '我 上午 学习 汉语 。', 'De manhã eu estudo chinês.'],
    ['', '中午 我 在 家 吃 饭 ， 妈妈 做 的 菜 很 好吃 。', 'Ao meio-dia eu como em casa, a comida da minha mãe é muito gostosa.'],
    ['', '下午 我 去 工作 。', 'À tarde eu vou trabalhar.'],
    ['', '晚上 我 看 书 。', 'À noite eu leio.'],
    ['', '星期 六 我 和 朋友 去 看 电影 。', 'No sábado eu vou ao cinema com amigos.'],
    ['', '明年 我 想 去 中国 ！', 'Ano que vem eu quero ir para a China!']
  ], [
    ['O que ele faz de manhã?', ['Trabalha', 'Estuda chinês', 'Vai ao cinema'], 1],
    ['Quando ele quer ir para a China?', ['Ano que vem', 'Este ano', 'No sábado'], 0]
  ]]
];

export const historias = H.map(([id, titulo, sub, pacote, ls, perguntas]) => ({
  id,
  titulo,
  sub,
  pacote,
  linhas: ls.map(([quem, zh, pt]) => ({ quem, ...montarFrase(zh, pt) })),
  perguntas: perguntas.map(([pergunta, opcoes, correta]) => ({ pergunta, opcoes, correta }))
}));

// Cenas para conversar com o Hermes em chinês, no nível do aluno.
export const cenas = [
  { id: 'cafe', titulo: 'No café', papel: 'atendente de um café em Pequim', objetivo: 'peça uma bebida, pergunte o preço e agradeça' },
  { id: 'taxi', titulo: 'No táxi', papel: 'motorista de táxi em Pequim', objetivo: 'diga aonde vai e pergunte quanto custa' },
  { id: 'colega', titulo: 'Colega novo', papel: 'colega novo na escola de chinês', objetivo: 'apresente-se e descubra o nome e o país dele' },
  { id: 'loja', titulo: 'Na loja', papel: 'vendedor de uma loja de roupas', objetivo: 'escolha uma roupa e peça desconto' },
  { id: 'familia', titulo: 'Falando da família', papel: 'amigo chinês curioso', objetivo: 'conte quem mora na sua casa e pergunte o mesmo' },
  { id: 'livre', titulo: 'Conversa livre', papel: 'amigo chinês paciente', objetivo: 'fale do seu dia' }
];

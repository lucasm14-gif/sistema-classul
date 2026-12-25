// Roteiro dos Estudos do Ideal (chinês do zero e ENEM 2027). Só a ordem dos temas:
// o conteúdo de cada aula é escrito pelo Hermes na primeira vez que o tema é aberto.
// O iPhone e a web leem daqui (GET .../study/state), então mudar aqui muda nos dois.

export const ENEM_DATE = '2027-11-07'; // 1º domingo de prova previsto; ajustar quando sair o edital.

// Área do ENEM de cada dia (0 = domingo, como Date.getDay()). Fim de semana = simulado.
export const ENEM_DAY_AREA = { 1: 'Matemática', 2: 'Natureza', 3: 'Humanas', 4: 'Linguagens', 5: 'Redação' };

// Área do curso → disciplina da prova (api.enem.dev).
export const AREA_DISCIPLINE = {
  'Matemática': 'matematica',
  'Natureza': 'ciencias-natureza',
  'Humanas': 'ciencias-humanas',
  'Linguagens': 'linguagens'
};

export const TRACKS = [
  { id: 'chines', title: 'Chinês', subtitle: 'Mandarim do zero ao HSK 1' },
  { id: 'enem', title: 'ENEM 2027', subtitle: 'Ensino médio do começo, por área' }
];

const RAW = [
  ['chines', 'zhf', 'Fundamentos', [
    'Pinyin: as consoantes iniciais',
    'Pinyin: as vogais e finais',
    'Os 4 tons e o tom neutro',
    'Mudanças de tom (不, 一 e dois 3º tons)',
    'Como funcionam os caracteres: traços, ordem e radicais'
  ]],
  ['chines', 'zh', 'HSK 1', [
    'Cumprimentos: 你好, 谢谢, 再见',
    'Pronomes: 我, 你, 他, 她 e o plural 们',
    'O verbo 是 e frases simples',
    'Perguntas com 吗',
    'Nome e apresentação: 叫 e 姓',
    'Números de 0 a 99',
    'Idade: 几岁 e 多大',
    'Família',
    'Países e nacionalidades: 哪国人',
    'Posse com 的',
    'Negação: 不 e 没',
    'O verbo 有',
    'Datas e dias da semana',
    'Horas: 点 e 分',
    'Lugares e o verbo 在',
    'Comida e bebida no restaurante',
    'Compras e dinheiro: 多少钱 e 块',
    'Classificadores: 个, 本, 杯',
    'Querer e gostar: 想, 要, 喜欢',
    'Palavras de pergunta: 什么, 谁, 哪儿, 怎么',
    'Ação concluída com 了',
    'Clima e tempo',
    'Transporte e direções',
    'Saber e poder: 会, 能, 可以',
    'Revisão geral do HSK 1'
  ]],
  ['enem', 'mat', 'Matemática', [
    'Matemática básica: operações, frações e decimais',
    'Razão e proporção',
    'Regra de três simples e composta',
    'Porcentagem, aumentos e descontos',
    'Juros simples e compostos',
    'Unidades de medida e conversões',
    'Escalas, mapas e plantas',
    'Leitura de gráficos e tabelas',
    'Estatística: média, moda e mediana',
    'Geometria plana: áreas e perímetros',
    'Semelhança, Tales e Pitágoras',
    'Geometria espacial: volumes e planificações',
    'Função do 1º grau',
    'Função do 2º grau',
    'Probabilidade',
    'Análise combinatória',
    'Trigonometria no triângulo retângulo',
    'Progressões: PA e PG',
    'Exponencial e logaritmo'
  ]],
  ['enem', 'nat', 'Natureza', [
    'Ecologia: cadeias alimentares e ciclos',
    'Citologia: a célula',
    'Genética: leis de Mendel',
    'Fisiologia humana',
    'Evolução',
    'Doenças e saúde pública',
    'Cinemática: velocidade e aceleração',
    'Leis de Newton',
    'Energia, trabalho e potência',
    'Eletricidade: circuitos e consumo',
    'Ondas e som',
    'Óptica',
    'Calor e termodinâmica',
    'Estequiometria',
    'Soluções e concentração',
    'Funções orgânicas',
    'Oxirredução e pilhas',
    'Química ambiental'
  ]],
  ['enem', 'hum', 'Humanas', [
    'Brasil Colônia',
    'Brasil Império',
    'República Velha e Era Vargas',
    'Ditadura militar',
    'Redemocratização e Constituição de 1988',
    'Antiguidade e Idade Média',
    'Iluminismo e revoluções',
    'Revolução Industrial',
    'Guerras mundiais e Guerra Fria',
    'Cartografia e fusos horários',
    'Urbanização',
    'Questões ambientais e clima',
    'Globalização',
    'Agropecuária e questão agrária',
    'Filosofia antiga: Sócrates, Platão e Aristóteles',
    'Contratualistas: Hobbes, Locke e Rousseau',
    'Sociologia: Durkheim, Marx e Weber',
    'Cidadania e movimentos sociais'
  ]],
  ['enem', 'lin', 'Linguagens', [
    'Interpretação de texto',
    'Gêneros textuais',
    'Funções da linguagem',
    'Linguagem figurada: metáfora, ironia e outras',
    'Variação linguística',
    'Coesão e coerência',
    'Romantismo',
    'Realismo e Naturalismo',
    'Modernismo',
    'Vanguardas europeias e movimentos artísticos',
    'Inglês: interpretação de texto'
  ]],
  ['enem', 'red', 'Redação', [
    'Como é a redação do ENEM',
    'As 5 competências da correção',
    'Introdução: tema, tese e contexto',
    'Desenvolvimento: argumentos e repertório',
    'Proposta de intervenção completa',
    'Repertório sociocultural que serve para tudo',
    'Erros que zeram ou derrubam a nota'
  ]]
];

export const TOPICS = RAW.flatMap(([track, prefix, area, titles]) =>
  titles.map((title, i) => ({ id: `${prefix}${String(i + 1).padStart(2, '0')}`, track, area, title }))
);

export const topicById = (id) => TOPICS.find((t) => t.id === id) || null;

// Temas de redação de provas anteriores (para treinar com o tema real).
export const ESSAY_THEMES = [
  { ano: 2026, tema: 'A valorização do Sistema Único de Saúde (SUS) como direito universal' },
  { ano: 2025, tema: 'Perspectivas acerca do envelhecimento na sociedade brasileira' },
  { ano: 2024, tema: 'Desafios para a valorização da herança africana no Brasil' },
  { ano: 2023, tema: 'Desafios para o enfrentamento da invisibilidade do trabalho de cuidado realizado pela mulher no Brasil' },
  { ano: 2022, tema: 'Desafios para a valorização de comunidades e povos tradicionais no Brasil' },
  { ano: 2021, tema: 'Invisibilidade e registro civil: garantia de acesso à cidadania no Brasil' },
  { ano: 2020, tema: 'O estigma associado às doenças mentais na sociedade brasileira' },
  { ano: 2019, tema: 'Democratização do acesso ao cinema no Brasil' },
  { ano: 2018, tema: 'Manipulação do comportamento do usuário pelo controle de dados na internet' },
  { ano: 2017, tema: 'Desafios para a formação educacional de surdos no Brasil' },
  { ano: 2016, tema: 'Caminhos para combater a intolerância religiosa no Brasil' },
  { ano: 2015, tema: 'A persistência da violência contra a mulher na sociedade brasileira' },
  { ano: 2014, tema: 'Publicidade infantil em questão no Brasil' },
  { ano: 2013, tema: 'Efeitos da implantação da Lei Seca no Brasil' },
  { ano: 2012, tema: 'O movimento imigratório para o Brasil no século XXI' }
];

export function curriculum() {
  return { tracks: TRACKS, topics: TOPICS, enemDate: ENEM_DATE, dayArea: ENEM_DAY_AREA, areaDiscipline: AREA_DISCIPLINE, essayThemes: ESSAY_THEMES };
}

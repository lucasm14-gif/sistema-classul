// O que a recusa da SEFAZ quer dizer e o que fazer, em português de gente.
// Primeiro pelo código; sem código conhecido, tenta pelo texto do motivo.
const cadastro = 'Abra o cadastro do cliente, corrija e reenvie. A nota sai com o mesmo número.';

const POR_CODIGO = {
  108: ['A SEFAZ está fora do ar por alguns minutos', 'Espere um pouco e reenvie. Não é problema da sua nota.'],
  109: ['A SEFAZ está fora do ar', 'Espere voltar e reenvie. Não é problema da sua nota.'],
  203: ['A Classul não está liberada para emitir', 'Fale com a contadora: é o credenciamento da empresa na SEFAZ.'],
  208: ['O CNPJ do cliente está errado', cadastro],
  210: ['A inscrição estadual do cliente está errada', `Use o botão "SEFAZ" no cadastro do cliente para buscar a certa. ${cadastro}`],
  225: ['Algum campo foi num formato que a SEFAZ não aceita', 'Confira os produtos (NCM, unidade) e o endereço do cliente. Se estiver tudo certo, anote o código e peça ajuda.'],
  228: ['A data de emissão ficou velha', 'É só reenviar: a nota sai com a data de agora.'],
  232: ['O cliente tem inscrição estadual e ela não foi na nota', `Use o botão "SEFAZ" no cadastro do cliente para buscar. ${cadastro}`],
  233: ['A inscrição estadual do cliente não existe na SEFAZ', cadastro],
  234: ['A inscrição estadual não é deste CNPJ', cadastro],
  237: ['O CPF do cliente está errado', cadastro],
  301: ['A Classul está com pendência na SEFAZ', 'Fale com a contadora antes de emitir outra.'],
  302: ['O cliente está com pendência na SEFAZ', 'Ele precisa regularizar a situação dele. Este número não pode ser usado de novo.'],
  501: ['Passou do prazo de cancelamento', 'Fale com a contadora: pode ser preciso fazer uma nota de devolução.'],
  656: ['Foram consultas demais em pouco tempo', 'Espere uma hora e tente de novo.'],
  778: ['O NCM de um produto não existe mais', 'Corrija o NCM no cadastro do produto. Depois tire o item da nota, coloque de novo e reenvie.'],
  805: ['O estado do cliente não aceita "isento de IE"', 'No cadastro, mude a situação no ICMS para "não contribuinte" e reenvie.']
};

const POR_TEXTO = [
  [/certificado/i, 'Problema no certificado digital', 'Confira a validade em Configurar. Se venceu, envie o novo arquivo .pfx.'],
  [/n[ãa]o recebeu esta nota/i, 'A nota não chegou na SEFAZ', 'Pode reenviar com tranquilidade: não vai sair em dobro.'],
  [/ncm/i, 'O NCM de um produto não foi aceito', 'Corrija no cadastro do produto. Depois tire o item da nota, coloque de novo e reenvie.'],
  [/\bIE\b|inscri[çc][ãa]o estadual/i, 'A inscrição estadual do cliente não bate', cadastro],
  [/cnpj|cpf/i, 'O CPF ou CNPJ não foi aceito', cadastro],
  [/munic[ií]pio|cep|endere[çc]o/i, 'O endereço do cliente não foi aceito', `Busque o CEP de novo no cadastro. ${cadastro}`],
  [/demorou|conex|conectar|ECONN|ENOTFOUND|timeout|instantes/i, 'Não deu para falar com a SEFAZ', 'Espere um minuto e tente de novo.']
];

export function explicar(cStat, motivo = '') {
  const c = POR_CODIGO[Number(cStat)];
  if (c) return { titulo: c[0], fazer: c[1] };
  const t = POR_TEXTO.find(([re]) => re.test(motivo));
  return t ? { titulo: t[1], fazer: t[2] } : null;
}

// Prazo de cancelamento na SEFAZ RS: 24 h. Devolve o fim do prazo e se já passou.
export function prazoCancelar(nota) {
  if (!nota?.dh_emissao) return null;
  const fim = new Date(new Date(nota.dh_emissao).getTime() + 24 * 3600e3);
  return { fim, passou: fim < new Date() };
}

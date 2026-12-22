// Quanto falta para a Mimaki terminar. Nas impressões medidas, o contador da máquina desce em ritmo
// constante; então basta medir a velocidade desta impressão e projetar o que resta.
const MEDIR_MS = 6000; // antes disso a conta ainda balança demais

// `marca` é o ponto de partida da medição, devolvido para a próxima chamada. restante: segundos ou null.
export function preverFim(marca, { trabalho, maquina }, agora) {
  const { id, fase, progresso: p } = trabalho;
  // Em pausa a máquina não anda: a medição recomeça quando ela voltar.
  if (fase !== 'imprimindo' || maquina.situacao !== 'imprimindo' || !(p > 0)) return { marca: null, restante: null };
  if (!marca || marca.id !== id || p < marca.p) return { marca: { id, p, t: agora }, restante: null };
  const passou = agora - marca.t;
  if (passou < MEDIR_MS || p <= marca.p) return { marca, restante: null };
  return { marca, restante: ((1 - p) * passou) / (p - marca.p) / 1000 };
}

// De 5 em 5 segundos, para o número não ficar pulando.
export function falta(segundos) {
  const s = Math.ceil(segundos / 5) * 5;
  if (s <= 5) return 'Quase terminando';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h) return `Falta cerca de ${h} h ${m} min`;
  if (m >= 10) return `Falta cerca de ${m} min`;
  if (m) return `Falta cerca de ${m} min${s % 60 ? ` ${s % 60} s` : ''}`;
  return `Falta cerca de ${s} s`;
}

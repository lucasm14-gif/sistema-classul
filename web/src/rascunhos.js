// O que foi digitado e ainda não enviado, por item da fila: trocar de item, ou ir da tela
// Hoje para o Atendimento, não apaga.
import { useState } from 'react';

const rascunhos = new Map();
export const largarRascunho = (id) => rascunhos.delete(id);

export function useRascunho(id, inicial = '') {
  const [texto, setTexto] = useState(() => rascunhos.get(id) ?? inicial);
  return [
    texto,
    (t) => {
      setTexto(t);
      if (t) rascunhos.set(id, t);
      else rascunhos.delete(id);
    }
  ];
}

import React, { Suspense, lazy } from 'react';
import { usePainel } from '../painel';
import { irPara, useRota } from '../rota';
import { Segmento } from '../ui';
import Fila from './Fila';

const VISOES = {
  fila: Fila,
  conversas: lazy(() => import('./Conversas')),
  hermes: lazy(() => import('./Agentes')),
  simulador: lazy(() => import('./TestarAtendente'))
};

// Tudo do atendimento numa tela: o que espera resposta, as conversas do WhatsApp, os
// chats com o Hermes e o simulador para testar o atendente.
export default function Atendimento({ onAuthError }) {
  const { sub, item } = useRota();
  const { painel } = usePainel();
  const visao = VISOES[sub] ? sub : 'fila';
  const Visao = VISOES[visao];
  return (
    <div className="h-full flex flex-col px-3 md:px-6 pb-3 md:pb-4">
      <div className={`shrink-0 pb-3 ${item ? 'hidden lg:block' : ''}`}>
        <Segmento
          rotulo="Partes do atendimento"
          valor={visao}
          onTrocar={(id) => irPara(`atendimento/${id}`)}
          opcoes={[
            { id: 'fila', label: 'Fila', conta: painel?.fila.length },
            { id: 'conversas', label: 'Conversas' },
            { id: 'hermes', label: 'Hermes' },
            { id: 'simulador', label: 'Simulador' }
          ]}
        />
      </div>
      <div className="flex-1 min-h-0">
        <Suspense fallback={<div className="cartao h-full" />}>
          <Visao item={item} onAuthError={onAuthError} />
        </Suspense>
      </div>
    </div>
  );
}

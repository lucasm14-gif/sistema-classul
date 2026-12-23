import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Download, FileUp, LoaderCircle, OctagonX, Printer, RotateCcw, ShieldAlert, TriangleAlert, Upload, Usb, X } from 'lucide-react';
import { conectorApi } from '../api';
import { mimaki, ocupado, SemConector, useConector } from '../mimaki';
import { PADRAO, igual, medir } from '../mimakiMesa';
import { falta } from '../mimakiTempo';
import { fazerMiniatura, useHistorico } from '../mimakiHistorico';
import MimakiAjustes from './MimakiAjustes';
import MimakiImpressoes, { Terminou } from './MimakiImpressoes';
import MimakiMesa from './MimakiMesa';
import { useToast } from './Toast';

const COR_TINTA = { Ciano: '#00a3dc', Magenta: '#dd2a83', Amarelo: '#f2cd13', Preto: '#08080a', Branco: '#ffffff', Primer: '#b9b9b4' };
const ORDEM_TINTA = ['Ciano', 'Magenta', 'Amarelo', 'Preto', 'Branco', 'Primer'];
const POUCA_TINTA = 15;
const FIXOS = ['720 × 1200 dpi', '16 passes', 'Perfil PET', 'Branco 0', 'Primer 100, só onde há arte'];

const SITUACAO = {
  pronta: { texto: 'Máquina pronta', cor: '#1baf7a' },
  recebendo: { texto: 'Recebendo a arte', cor: '#2a78d6', pulsa: true },
  imprimindo: { texto: 'Imprimindo', cor: '#2a78d6', pulsa: true },
  pausa: { texto: 'Em pausa', cor: '#c4a22c' },
  ausente: { texto: 'Máquina não encontrada', cor: '#d2493e' }
};
const LIGACAO = {
  procurando: { texto: 'Procurando o conector', cor: '#8c8c88', pulsa: true },
  desligado: { texto: 'Conector desligado', cor: '#8c8c88' },
  negado: { texto: 'Acesso bloqueado', cor: '#d2493e' }
};

const mm = (n) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const mb = (n) => `${Math.round(n / 1048576)} MB`;
const bloco = 'bg-white rounded-3xl border border-black/5 shadow-sm';
const botao = 'inline-flex items-center justify-center gap-2 min-h-11 px-5 rounded-full text-sm font-bold transition-colors disabled:opacity-50';
const cheio = `${botao} bg-brand-600 text-white hover:bg-brand-700`;
const vazado = `${botao} border border-black/10 text-brand-950 hover:bg-black/[0.04]`;

function Luz({ texto, cor, pulsa }) {
  return (
    <div className="pill px-5 gap-3 text-[13px] font-bold text-brand-950" role="status">
      <span className="relative flex w-2.5 h-2.5">
        {pulsa && <span className="absolute inset-0 rounded-full animate-ping" style={{ backgroundColor: cor, opacity: 0.5 }} />}
        <span className="relative w-2.5 h-2.5 rounded-full" style={{ backgroundColor: cor }} />
      </span>
      {texto}
    </div>
  );
}

function Tintas({ tintas }) {
  const nivel = Object.fromEntries((tintas || []).map((t) => [t.nome, t.nivel]));
  return (
    <section className={`${bloco} p-5`} aria-label="Nível das tintas">
      <h3 className="text-sm font-extrabold text-brand-950 mb-4">Tintas</h3>
      <div className="grid grid-cols-6 gap-2">
        {ORDEM_TINTA.map((nome) => {
          const v = nivel[nome];
          const sabe = typeof v === 'number';
          return (
            <div key={nome} className="flex flex-col items-center gap-2 min-w-0" title={`${nome}: ${sabe ? `${v}%` : 'sem leitura'}`}>
              <div className="relative w-full max-w-9 h-24 rounded-xl overflow-hidden bg-slate-100 border border-black/5">
                <div
                  className="absolute inset-x-0 bottom-0 h-full origin-bottom transition-transform duration-700"
                  style={{ backgroundColor: COR_TINTA[nome], transform: `scaleY(${sabe ? v / 100 : 0})`, boxShadow: nome === 'Branco' || nome === 'Preto' ? 'inset 0 0 0 1px var(--color-slate-300)' : undefined }}
                />
              </div>
              <span className={`font-mono text-[11px] ${sabe && v < POUCA_TINTA ? 'text-flame-600' : 'text-brand-950'}`}>{sabe ? `${v}%` : '—'}</span>
              <span className="text-[10px] text-slate-500 truncate max-w-full">{nome}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ---------------------------- Instalação do conector ----------------------------

function Conector({ negado, atualizar, outro, onAuthError }) {
  const toast = useToast();
  const [info, setInfo] = useState(null);
  const [andamento, setAndamento] = useState(null); // 0..1
  const campo = useRef(null);
  const guardado = info?.partes.every(Boolean);

  const falha = useCallback((err) => {
    if (!onAuthError(err)) toast(err.message, 'error', 8000);
  }, [onAuthError, toast]);

  useEffect(() => {
    conectorApi.info().then(setInfo).catch(falha);
  }, [falha]);

  const baixar = async () => {
    try {
      const partes = [];
      for (let i = 0; i < info.partes.length; i++) {
        setAndamento(i / info.partes.length);
        partes.push(await conectorApi.baixar(i));
      }
      const url = URL.createObjectURL(new Blob(partes, { type: 'application/zip' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = info.arquivo;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      falha(err);
    } finally {
      setAndamento(null);
    }
  };

  const guardar = async (file) => {
    if (!file) return;
    if (file.size !== info.tamanho) return toast(`Escolha o arquivo ${info.arquivo} (${mb(info.tamanho)}).`, 'error');
    try {
      for (let i = 0; i < info.partes.length; i++) {
        setAndamento(i / info.partes.length);
        await conectorApi.guardar(i, file.slice(i * info.bloco, (i + 1) * info.bloco));
      }
      setInfo(await conectorApi.info());
      toast('Conector guardado. Agora qualquer computador pode baixar daqui.', 'success');
    } catch (err) {
      falha(err);
    } finally {
      setAndamento(null);
    }
  };

  if (negado) {
    return (
      <section className={`${bloco} p-8 sm:p-10 max-w-2xl animate-fade-up`}>
        <span className="orb mb-6"><ShieldAlert size={18} strokeWidth={1.7} /></span>
        <h2 className="text-2xl font-extrabold tracking-tight text-brand-950">O navegador bloqueou o acesso à Mimaki</h2>
        <p className="mt-3 text-sm text-slate-600 leading-relaxed">
          Clique no ícone à esquerda do endereço do site, permita o acesso aos aplicativos deste dispositivo (ou à rede local) e recarregue a página.
        </p>
      </section>
    );
  }

  const passos = [
    { titulo: 'Baixe e extraia', texto: `Extraia o zip inteiro para uma pasta ${outro ? 'do outro' : 'deste'} computador.` },
    { titulo: 'Abra o instalar.bat', texto: atualizar ? 'Ele troca o conector antigo pelo novo sozinho.' : 'Ele instala o que faltar e passa a abrir junto com o Windows. Siga o que aparecer na janela.' },
    { titulo: 'Volte para cá', texto: atualizar ? 'Os ajustes aparecem aqui assim que o conector novo abrir.' : 'Se o navegador pedir para acessar este computador, clique em Permitir.' }
  ];
  return (
    <section className={`${bloco} overflow-hidden grid lg:grid-cols-[1fr_1.15fr] animate-fade-up`}>
      <div className="ink p-8 sm:p-10 flex flex-col">
        <span className="orb"><Usb size={18} strokeWidth={1.7} /></span>
        <h2 className="mt-8 text-3xl font-medium tracking-tight leading-[1.08] text-brand-950">{outro ? 'Imprima de outro computador' : atualizar ? 'Atualize o conector deste computador' : 'Ligue este computador à Mimaki'}</h2>
        <p className="mt-4 text-sm text-slate-600 leading-relaxed max-w-sm">
          {atualizar
            ? 'A versão nova traz posição, tamanho, giro, cópias e corte. Espere a máquina parar de imprimir antes de instalar.'
            : outro
              ? 'Entre no Classul pelo outro computador, abra esta aba e baixe o conector por lá. Depois é só mudar o cabo USB, com a máquina parada.'
              : 'O conector é um programa pequeno que leva a arte do Classul até a máquina pelo cabo USB. Instale uma vez em cada computador que for imprimir.'}
        </p>
        <p className="mt-auto pt-10 text-xs text-slate-500 leading-relaxed">
          Precisa de Windows de 64 bits. Se faltar o driver USB, o instalador baixa do site da Mimaki. Não funciona em Mac.
        </p>
      </div>
      <div className="p-8 sm:p-10">
        <ol className="space-y-6">
          {passos.map((p, i) => (
            <li key={p.titulo} className="flex gap-4">
              <span className="font-mono text-sm text-slate-400 w-5 shrink-0 pt-px">{i + 1}</span>
              <div>
                <p className="text-sm font-extrabold text-brand-950">{p.titulo}</p>
                <p className="mt-1 text-sm text-slate-500 leading-relaxed">{p.texto}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-8 pt-6 border-t border-black/5">
          {!info && <p className="text-sm text-slate-500">Carregando…</p>}
          {info && guardado && (
            <button onClick={baixar} disabled={andamento !== null} className={cheio}>
              {andamento !== null ? <LoaderCircle size={16} className="animate-spin" /> : <Download size={16} />}
              {andamento !== null ? `Baixando ${Math.round(andamento * 100)}%` : `Baixar o conector (${mb(info.tamanho)})`}
            </button>
          )}
          {info && !guardado && (
            <>
              <p className="text-sm text-slate-600 leading-relaxed mb-4">
                Só na primeira vez: guarde aqui o arquivo <b>{info.arquivo}</b> da versão {info.versao}. Depois disso, este botão vira o download para os outros computadores.
              </p>
              <button onClick={() => campo.current.click()} disabled={andamento !== null} className={cheio}>
                {andamento !== null ? <LoaderCircle size={16} className="animate-spin" /> : <Upload size={16} />}
                {andamento !== null ? `Guardando ${Math.round(andamento * 100)}%` : 'Guardar o conector no sistema'}
              </button>
              <input ref={campo} type="file" accept=".zip" hidden onChange={(e) => { guardar(e.target.files[0]); e.target.value = ''; }} />
            </>
          )}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------- Impressão ----------------------------------

// O que muda em relação à arte original, para conferir antes de imprimir.
function resumir(aj) {
  if (!aj) return [];
  const pct = (v) => `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
  return [
    (aj.x > 0 || aj.y > 0) && `Posição ${mm(aj.x)} × ${mm(aj.y)} mm`,
    (aj.escalaX !== 1 || aj.escalaY !== 1) && `Escala ${aj.escalaX === aj.escalaY ? pct(aj.escalaX) : `${pct(aj.escalaX)} × ${pct(aj.escalaY)}`}`,
    aj.giro > 0 && `Giro de ${aj.giro}°`,
    aj.espelho > 0 && 'Espelhada',
    aj.colunas * aj.linhas > 1 && `${aj.colunas * aj.linhas} cópias (${aj.colunas} × ${aj.linhas})`,
    aj.corteCima + aj.corteBaixo + aj.corteEsq + aj.corteDir > 0 && 'Com corte'
  ].filter(Boolean);
}

function Confirmar({ trabalho, previa, onCancelar, onImprimir }) {
  const resumo = resumir(trabalho.ajustes);
  const cancelar = useRef(null);
  useEffect(() => {
    cancelar.current?.focus();
    const f = (e) => e.key === 'Escape' && onCancelar();
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [onCancelar]);
  return createPortal(
    <div className="fixed inset-0 bg-brand-950/60 z-40 flex items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && onCancelar()}>
      <div role="dialog" aria-modal="true" aria-label="Confirmar impressão" className="bg-white rounded-[1.75rem] shadow-2xl w-full max-w-md p-6 sm:p-7 animate-fade-up">
        <div className="flex items-center gap-4">
          {previa && <img src={previa} alt="" className="w-16 h-16 object-contain rounded-xl border border-black/5 shrink-0" style={{ backgroundColor: '#fff' }} />}
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold tracking-tight text-brand-950">Imprimir agora?</h2>
            <p className="text-sm text-slate-500 truncate" title={trabalho.nome}>{trabalho.nome}</p>
            <p className="font-mono text-xs text-slate-500 mt-0.5">{mm(trabalho.largura)} × {mm(trabalho.altura)} mm</p>
          </div>
        </div>
        {resumo.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-1.5" aria-label="Ajustes desta impressão">
            {resumo.map((t) => <li key={t} className="rounded-full bg-brand-50 px-3 py-1.5 text-xs text-slate-600">{t}</li>)}
          </ul>
        )}
        <ul className="mt-6 space-y-3 text-sm text-slate-600">
          {['Material na mesa e altura ajustada', 'RasterLink fechado', 'Você está ao lado da máquina'].map((t) => (
            <li key={t} className="flex items-center gap-3"><Check size={16} className="shrink-0 text-brand-950" /> {t}</li>
          ))}
        </ul>
        <div className="mt-7 grid grid-cols-2 gap-2">
          <button ref={cancelar} onClick={onCancelar} className={vazado}>Ainda não</button>
          <button onClick={onImprimir} className={cheio}><Printer size={16} /> Imprimir</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

function Mesa({ trabalho, previa, trava, arte, aj, presa, onAjustar, onArquivo }) {
  const [perto, setPerto] = useState(true);
  const campo = useRef(null);
  const [sobre, setSobre] = useState(false);
  const { fase } = trabalho;
  const abrindo = fase === 'abrindo' || (fase === 'convertendo' && !previa);
  const temArte = Boolean(previa);

  const soltar = (e) => {
    e.preventDefault();
    setSobre(false);
    if (!trava && e.dataTransfer.files[0]) onArquivo(e.dataTransfer.files[0]);
  };
  return (
    <section
      className={`${bloco} relative overflow-hidden flex flex-col min-h-[28rem] lg:sticky lg:top-0 lg:h-[calc(100dvh-13rem)]`}
      onDragOver={(e) => { e.preventDefault(); if (!trava) setSobre(true); }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget) && setSobre(false)}
      onDrop={soltar}
      aria-label="Arte"
    >
      <div className="mesa-mimaki relative flex-1 min-h-0 flex items-center justify-center p-10 sm:p-14">
        {abrindo && (
          <p className="flex items-center gap-3 text-sm text-slate-500" role="status"><LoaderCircle size={18} className="animate-spin" /> Abrindo a arte…</p>
        )}
        {!abrindo && temArte && !arte && (
          <p className="flex items-center gap-3 text-sm text-slate-500" role="status"><LoaderCircle size={18} className="animate-spin" /> Medindo a arte…</p>
        )}
        {!abrindo && temArte && arte && (
          <>
            <MimakiMesa previa={previa} nome={trabalho.nome} arte={arte} aj={aj} perto={perto} presa={presa} onMudar={onAjustar} />
            <div className="absolute top-3 left-3 flex rounded-full border border-black/5 bg-white p-1 shadow-sm" role="group" aria-label="Zoom">
              {[[true, 'Perto'], [false, 'Mesa inteira']].map(([v, t]) => (
                <button key={t} type="button" aria-pressed={perto === v} onClick={() => setPerto(v)} className={`rounded-full px-3 h-8 text-xs font-bold transition-colors ${perto === v ? 'bg-brand-600 text-white' : 'text-slate-500 hover:text-brand-950'}`}>{t}</button>
              ))}
            </div>
          </>
        )}
        {!abrindo && !temArte && (
          <div className="text-center max-w-xs">
            <span className="orb mx-auto mb-5"><FileUp size={18} strokeWidth={1.7} /></span>
            <p className="text-xl font-medium tracking-tight text-brand-950">Solte a arte aqui</p>
            <p className="mt-2 mb-6 text-sm text-slate-500">EPS ou PDF, A mesa tem 300 × 420 mm.</p>
            <button onClick={() => campo.current.click()} disabled={trava} className={cheio}>Escolher arquivo</button>
          </div>
        )}
        {sobre && (
          <div className="absolute inset-3 rounded-[1.4rem] border-2 border-dashed border-brand-950 bg-white/85 flex items-center justify-center text-lg font-medium text-brand-950 pointer-events-none">
            Pode soltar
          </div>
        )}
      </div>
      {temArte && (
        <div className="flex items-center gap-4 border-t border-black/5 px-5 py-3.5">
          <p className="min-w-0 flex-1 text-sm font-bold text-brand-950 truncate" title={trabalho.nome}>{trabalho.nome}</p>
          {!presa && <p className="hidden xl:block text-xs text-slate-500">Arraste a arte para mudar a posição</p>}
          <button onClick={() => campo.current.click()} disabled={trava} className={vazado}>Trocar arte</button>
        </div>
      )}
      <input ref={campo} type="file" accept=".eps,.pdf" hidden onChange={(e) => { if (e.target.files[0]) onArquivo(e.target.files[0]); e.target.value = ''; }} />
    </section>
  );
}

function recado({ fase, erro }, maquina, temArte) {
  const s = maquina.situacao;
  if (fase === 'enviando') return ['Enviando a arte', 'Não desligue este computador nem a máquina.'];
  if (fase === 'imprimindo') return ['Imprimindo', 'A arte já está na máquina. Para parar, use o painel dela.'];
  if (fase === 'convertendo') return ['Preparando as tintas', 'Convertendo a arte para a Mimaki.'];
  if (fase === 'abrindo') return ['Abrindo a arte', 'Só um instante.'];
  if (fase === 'ajustar') return ['Não cabe assim', erro];
  if (fase === 'erro') return [temArte ? 'Não terminou' : 'Não deu certo', erro];
  if (s === 'ausente') return ['Sem a máquina', `${maquina.erro}. Confira se ela está ligada e com o cabo USB neste computador.`];
  if (s === 'pausa') return ['Máquina em pausa', 'Veja o painel e aperte REMOTE.'];
  if (s === 'imprimindo') return ['Máquina ocupada', 'Ela está imprimindo outro trabalho.'];
  if (fase === 'terminou') return ['Terminou', 'Pode tirar a peça da mesa.'];
  if (fase === 'pronto') return ['Tudo pronto', 'Confira a posição e o tamanho antes de imprimir.'];
  return ['Pronta para começar', 'Escolha a arte que vai para a mesa.'];
}

function Painel({ estado, restante, onImprimir, onParar, onContinuar }) {
  const { trabalho, maquina } = estado;
  const { fase, parcial, progresso } = trabalho;
  const temArte = Boolean(trabalho.largura);
  const [titulo, texto] = recado(trabalho, maquina, temArte);
  const medindo = ['convertendo', 'enviando', 'imprimindo'].includes(fase);
  const pct = Math.round(progresso * 100);
  return (
    <section className="ink rounded-3xl border p-6 flex flex-col min-h-64" aria-label="Impressão">
      <div className="flex items-start justify-between gap-4" aria-live="polite">
        <div className="min-w-0">
          <h2 className="text-2xl font-medium tracking-tight leading-tight text-brand-950">{titulo}</h2>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed break-words whitespace-pre-line line-clamp-6">{texto}</p>
        </div>
        {fase === 'terminou' && <span className="orb shrink-0"><Check size={18} /></span>}
        {fase === 'erro' && <TriangleAlert size={22} className="shrink-0 text-flame-600" />}
      </div>

      {parcial && (
        <ol className="mt-4 rounded-2xl bg-white p-4 text-sm text-slate-600 space-y-1.5 list-decimal list-inside">
          <li>No painel, aperte <b className="text-brand-950">REMOTE</b> para pausar.</li>
          <li>Aperte <b className="text-brand-950">DATACLEAR</b> e depois <b className="text-brand-950">ENTER</b>.</li>
          <li>Só então aperte REMOTE de novo.</li>
        </ol>
      )}

      <div className="mt-auto pt-6">
        {medindo && (
          <div className="mb-4">
            <p className="text-5xl font-light tracking-tighter tabular-nums text-brand-950">{pct}<span className="text-2xl text-slate-500">%</span></p>
            <div className="mt-4 h-1.5 rounded-full bg-slate-200 overflow-hidden" role="progressbar" aria-label={titulo} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-brand-600 origin-left transition-transform duration-500" style={{ transform: `scaleX(${progresso})` }} />
            </div>
          </div>
        )}
        {fase === 'imprimindo' && (
          <p className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm text-slate-600 tabular-nums">
            {maquina.situacao === 'pausa' ? (
              <span className="text-brand-950">Em pausa. Veja o painel da máquina.</span>
            ) : restante === null ? (
              <span>Calculando o tempo…</span>
            ) : (
              <>
                <span className="text-brand-950">{falta(restante)}</span>
                <span>Termina às {new Date(Date.now() + restante * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
              </>
            )}
          </p>
        )}
        {fase === 'enviando' && <button onClick={onParar} className={`${vazado} w-full`}><OctagonX size={16} /> Parar o envio</button>}
        {fase === 'erro' && (
          <button onClick={onContinuar} className={`${cheio} w-full`}><RotateCcw size={16} /> {parcial ? 'Já limpei a máquina' : 'Entendi'}</button>
        )}
        {['vazio', 'pronto', 'terminou', 'ajustar'].includes(fase) && (
          <button onClick={onImprimir} disabled={!temArte || maquina.situacao !== 'pronta'} className={`${cheio} w-full min-h-14 text-base`}>
            <Printer size={18} /> {fase === 'terminou' ? 'Imprimir de novo' : 'Imprimir'}
          </button>
        )}
      </div>
    </section>
  );
}

export default function Mimaki({ onAuthError }) {
  const toast = useToast();
  const { ligacao, estado, restante, atualizar } = useConector();
  const [previa, setPrevia] = useState(null); // { id, url }
  const [mandando, setMandando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const trabalho = estado?.trabalho;
  const id = trabalho?.id;
  const fase = trabalho?.fase;
  const temPrevia = Boolean(id) && previa?.id === id;
  const historico = useHistorico(estado, onAuthError);
  const [tela, setTela] = useState('imprimir'); // ou 'impressoes'

  // Conector 1.0 não sabe ajustar: continua imprimindo, e a tela oferece a atualização.
  const antigo = ligacao === 'ligado' && !trabalho.ajustes;
  const [verAtualizar, setVerAtualizar] = useState(false);
  const [verOutro, setVerOutro] = useState(false);
  // Rascunho: o que a pessoa acabou de mexer e o conector ainda não recebeu.
  const [rascunho, setRascunho] = useState(null); // { id, aj }
  const mexido = rascunho?.id === id ? rascunho : null;
  const aj = mexido?.aj || trabalho?.ajustes || PADRAO;
  const arte = trabalho?.arteL ? { l: trabalho.arteL, a: trabalho.arteA } : antigo && trabalho.largura ? { l: trabalho.largura, a: trabalho.altura } : null;

  // A prévia fica pronta antes da conversão; também volta sozinha se a página for recarregada.
  useEffect(() => {
    if (!id || temPrevia || fase === 'abrindo' || fase === 'vazio') return undefined;
    let cancelado = false;
    mimaki.previa(id)
      .then((b) => { if (!cancelado) setPrevia({ id, url: URL.createObjectURL(b) }); })
      .catch(() => {}); // arte que não abriu não tem prévia; o painel mostra o erro
    return () => { cancelado = true; };
  }, [id, fase, temPrevia]);
  useEffect(() => () => { if (previa) URL.revokeObjectURL(previa.url); }, [previa]);

  const fazer = useCallback(async (acao) => {
    try {
      await acao();
    } catch (err) {
      toast(err.message, 'error', err instanceof SemConector ? 8000 : undefined);
    }
    await atualizar();
  }, [atualizar, toast]);

  // Espera a pessoa parar de mexer e manda para o conector refazer a conversão.
  useEffect(() => {
    if (!mexido) return undefined;
    const t = setTimeout(async () => {
      await fazer(() => mimaki.ajustar(mexido.id, mexido.aj));
      setRascunho((r) => (r === mexido ? null : r));
    }, 450);
    return () => clearTimeout(t);
  }, [mexido, fazer]);
  const ajustar = (novo) => { if (!igual(novo, aj)) setRascunho({ id, aj: novo }); };

  const abrirArte = async (file) => {
    if (!/\.(eps|pdf)$/i.test(file.name)) return toast('Use um arquivo EPS ou PDF.', 'error');
    setMandando(true);
    await fazer(() => mimaki.enviarArte(file));
    setMandando(false);
  };
  const fechar = useCallback(() => setConfirmando(false), []);
  const imprimir = async () => {
    fechar();
    // A miniatura é só para o histórico: se falhar, imprime do mesmo jeito.
    const miniatura = await fazerMiniatura(temPrevia ? previa.url : '', arte, aj).catch(() => '');
    await fazer(async () => {
      await mimaki.imprimir(id, trabalho.revisao);
      historico.anotar({
        trabalho: id,
        inicio: new Date().toISOString(),
        nome: trabalho.nome,
        largura: trabalho.largura,
        altura: trabalho.altura,
        copias: aj.colunas * aj.linhas,
        ajustes: aj,
        miniatura
      });
    });
  };
  const presa = antigo || mandando || trabalho?.parcial || !['convertendo', 'pronto', 'terminou', 'ajustar', 'erro'].includes(fase);
  // Com ajuste a caminho, o que está pronto no conector já não é o que aparece na tela.
  const vista = mandando ? { ...trabalho, fase: 'abrindo' } : mexido ? { ...trabalho, fase: 'convertendo', progresso: 0, largura: undefined } : trabalho;
  const m = arte && medir(arte, aj);
  const luz = ligacao === 'ligado' ? SITUACAO[estado.maquina.situacao] : LIGACAO[ligacao];

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6 flex flex-col">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
        <div>
          <h1 className="text-xl font-extrabold text-brand-950 flex items-center gap-2"><Printer size={20} /> Mimaki</h1>
          <p className="text-sm font-semibold text-slate-500">Da arte do Corel direto para a impressora UV.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="mimaki-abas" role="group" aria-label="Tela da Mimaki" data-tela={tela}>
            {[['imprimir', 'Nova impressão'], ['impressoes', 'Histórico']].map(([k, t]) => (
              <button key={k} type="button" aria-pressed={tela === k} onClick={() => setTela(k)}>
                {t}
                {k === 'impressoes' && historico.atual && <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ backgroundColor: '#2a78d6' }} />}
              </button>
            ))}
          </div>
          <Luz {...luz} />
        </div>
      </div>

      {tela === 'impressoes' ? (
        <MimakiImpressoes historico={historico} trabalho={trabalho} restante={restante} onImprimir={() => setTela('imprimir')} onAuthError={onAuthError} />
      ) : (
      <>

      {(ligacao === 'desligado' || ligacao === 'negado') && <Conector negado={ligacao === 'negado'} onAuthError={onAuthError} />}
      {ligacao === 'procurando' && (
        <p className="text-sm text-slate-500">Se o navegador pedir para acessar este computador, clique em Permitir.</p>
      )}

      {antigo && (
        verAtualizar ? (
          <div className="mb-4">
            <Conector atualizar onAuthError={onAuthError} />
            <button onClick={() => setVerAtualizar(false)} className={`${vazado} mt-3`}><X size={16} /> Agora não</button>
          </div>
        ) : (
          <div className={`${bloco} mb-4 px-5 py-4 flex flex-wrap items-center justify-between gap-3`}>
            <p className="text-sm text-slate-600 min-w-0">
              <b className="text-brand-950">Tem conector novo.</b> Ele libera posição, tamanho, giro, cópias e corte.
            </p>
            <button onClick={() => setVerAtualizar(true)} disabled={ocupado(fase)} className={cheio}>Atualizar</button>
          </div>
        )
      )}
      {ligacao === 'ligado' && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] items-start">
          <Mesa
            trabalho={vista}
            previa={temPrevia ? previa.url : null}
            trava={mandando || ocupado(vista.fase) || trabalho.parcial}
            arte={arte}
            aj={aj}
            presa={presa}
            onAjustar={ajustar}
            onArquivo={abrirArte}
          />
          <div className="flex flex-col gap-4">
            <Painel
              estado={{ ...estado, trabalho: vista }}
              restante={restante}
              onImprimir={() => setConfirmando(true)}
              onParar={() => fazer(mimaki.parar)}
              onContinuar={() => fazer(mimaki.continuar)}
            />
            {m && !antigo && <MimakiAjustes key={id} arte={arte} aj={aj} disabled={presa} onMudar={ajustar} />}
            <Tintas tintas={estado.maquina.tintas} />
            <section className={`${bloco} p-5`} aria-label="Qualidade">
              <h3 className="text-sm font-extrabold text-brand-950 mb-3">Qualidade</h3>
              <ul className="flex flex-wrap gap-1.5">
                {FIXOS.map((a) => <li key={a} className="rounded-full bg-brand-50 px-3 py-1.5 text-xs text-slate-600">{a}</li>)}
              </ul>
            </section>
          </div>
        </div>
      )}

      {ligacao === 'ligado' && !antigo && (
        verOutro ? (
          <div className="mt-6">
            <Conector outro onAuthError={onAuthError} />
            <button onClick={() => setVerOutro(false)} className={`${vazado} mt-3`}><X size={16} /> Fechar</button>
          </div>
        ) : (
          <button onClick={() => setVerOutro(true)} className={`${vazado} mt-6 self-start`}><Usb size={16} /> Usar em outro computador</button>
        )
      )}
      </>
      )}
      {historico.terminada && (
        <Terminou impressao={historico.terminada} onFechar={historico.fecharTerminada} onVer={() => { historico.fecharTerminada(); setTela('impressoes'); }} />
      )}
      {confirmando && vista?.largura && (
        <Confirmar
          trabalho={trabalho}
          previa={temPrevia ? previa.url : null}
          onCancelar={fechar}
          onImprimir={imprimir}
        />
      )}
    </div>
  );
}

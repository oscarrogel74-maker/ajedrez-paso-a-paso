import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { Square } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import { abrir, destinos, turnoDe, type Jugada } from '../../domain/board.ts';
import { bando, nombrePieza } from '../../domain/explain.ts';
import { necesitaCorona } from '../../domain/judge.ts';
import { Coronacion } from './Coronacion.tsx';

export interface PropsTablero {
  fen: string;
  orientacion?: 'white' | 'black';
  modo: 'mover' | 'tocar' | 'ver';
  etiqueta: string;
  ultima?: Jugada | null;
  /** Estrellas pendientes de visitar. */
  metas?: string[];
  /** Casillas que marcó el alumno. */
  marcadas?: string[];
  /** Casillas señaladas por la explicación. */
  marcas?: string[];
  /** Casilla resaltada por la segunda pista. */
  pista?: string | null;
  flechas?: string[];
  tonoFlechas?: 'idea' | 'error';
  resultado?: { casilla: string; bien: boolean } | null;
  coordenadas?: boolean;
  onMover?: (j: Jugada) => void;
  onTocar?: (casilla: string) => void;
}

const COLUMNAS = 'abcdefgh';

export function Tablero(p: PropsTablero) {
  const { fen, modo, orientacion = 'white', onMover, onTocar } = p;
  const id = `t${useId().replace(/\W/g, '')}`;
  const caja = useRef<HTMLDivElement>(null);
  const [seleccion, setSeleccion] = useState<string | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [corona, setCorona] = useState<Jugada | null>(null);
  const [aviso, setAviso] = useState('');

  useEffect(() => { setSeleccion(null); setCorona(null); }, [fen, modo]);

  // La biblioteca expone cada pieza como un botón sin nombre. Aquí el tablero es un solo control
  // que anuncia casilla y pieza, así que las piezas sueltas se ocultan al tabulador y al lector.
  useEffect(() => {
    const n = caja.current;
    if (!n) return;
    const quitar = () => n.querySelectorAll('[aria-roledescription="draggable"][tabindex="0"]').forEach((x) => {
      x.setAttribute('tabindex', '-1');
      x.setAttribute('aria-hidden', 'true');
    });
    quitar();
    const o = new MutationObserver(quitar);
    o.observe(n, { childList: true, subtree: true });
    return () => o.disconnect();
  }, []);

  // En un equipo lento, la biblioteca entrega la última casilla que alcanzó a dibujar y no donde se soltó la pieza.
  // Por eso la casilla de destino sale del punto exacto en que se levantó el dedo o el ratón.
  const suelta = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    // `pointerup` llega antes que los demás; los otros cubren los sensores de ratón y de dedo de la biblioteca.
    const punto = (e: MouseEvent | TouchEvent) => {
      const t = 'changedTouches' in e ? e.changedTouches[0] : e;
      if (t) suelta.current = { x: t.clientX, y: t.clientY };
    };
    const eventos = ['pointerup', 'mouseup', 'touchend'] as const;
    for (const n of eventos) addEventListener(n, punto, true);
    return () => { for (const n of eventos) removeEventListener(n, punto, true); };
  }, []);
  function dondeCayo(dibujada: string | null): string | null {
    const r = caja.current?.querySelector(`#${id}-board`)?.getBoundingClientRect();
    if (!r?.width || !suelta.current) return dibujada;
    const x = Math.floor(((suelta.current.x - r.left) / r.width) * 8);
    const y = Math.floor(((suelta.current.y - r.top) / r.height) * 8);
    if (x < 0 || x > 7 || y < 0 || y > 7) return null;
    return orientacion === 'white' ? COLUMNAS[x]! + (8 - y) : COLUMNAS[7 - x]! + (y + 1);
  }

  const tablero = useMemo(() => abrir(fen), [fen]);
  const turno = turnoDe(fen);
  const pieza = (s: string) => tablero.get(s as Square);
  const legales = useMemo(() => new Map(seleccion && modo === 'mover' ? destinos(fen, seleccion).map((m) => [m.to as string, Boolean(m.captured)]) : []), [fen, seleccion, modo]);

  const describir = (s: string) => {
    const x = pieza(s);
    const partes = [`${s[0]} ${s[1]}`, x ? `${nombrePieza(x.type)} ${x.color === 'w' ? (x.type === 'r' || x.type === 'q' ? 'blanca' : 'blanco') : x.type === 'r' || x.type === 'q' ? 'negra' : 'negro'}` : 'vacía'];
    if (p.metas?.includes(s)) partes.push('estrella');
    if (p.marcadas?.includes(s)) partes.push('marcada');
    if (p.marcas?.includes(s)) partes.push('señalada');
    if (legales.has(s)) partes.push(legales.get(s) ? 'puedes capturar aquí' : 'puedes ir aquí');
    return partes.join(', ');
  };

  function mover(from: string, to: string): boolean {
    setSeleccion(null);
    if (from === to) return false;
    if (necesitaCorona(fen, from, to)) {
      setCorona({ from, to });
      return true;
    }
    onMover?.({ from, to });
    return destinos(fen, from).some((m) => m.to === to);
  }

  function activar(s: string) {
    if (modo === 'tocar') { onTocar?.(s); return; }
    if (modo !== 'mover') return;
    if (seleccion === s) { setSeleccion(null); return; }
    if (pieza(s)?.color === turno) {
      setSeleccion(s);
      setAviso(`${describir(s)}, elegida. ${destinos(fen, s).length} jugadas posibles.`);
      return;
    }
    if (seleccion) mover(seleccion, s);
    else if (pieza(s)) onMover?.({ from: s, to: s });
  }

  function tecla(e: KeyboardEvent) {
    const pasos: Record<string, [number, number]> = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    const paso = pasos[e.key];
    if (paso) {
      e.preventDefault();
      const signo = orientacion === 'white' ? 1 : -1;
      const base = cursor ?? (orientacion === 'white' ? 'e4' : 'd5');
      const x = Math.min(7, Math.max(0, COLUMNAS.indexOf(base[0]!) + (cursor ? paso[0] * signo : 0)));
      const y = Math.min(8, Math.max(1, Number(base[1]) + (cursor ? paso[1] * signo : 0)));
      const s = COLUMNAS[x]! + y;
      setCursor(s);
      setAviso(describir(s));
    } else if ((e.key === 'Enter' || e.key === ' ') && cursor) {
      e.preventDefault();
      activar(cursor);
    } else if (e.key === 'Escape') {
      setSeleccion(null);
    }
  }

  const casilla = (s: string, children: ReactNode) => {
    const clases = ['casilla'];
    if (p.ultima && (p.ultima.from === s || p.ultima.to === s)) clases.push('es-ultima');
    if (seleccion === s) clases.push('es-seleccion');
    if (p.marcas?.includes(s)) clases.push('es-marca');
    if (p.marcadas?.includes(s)) clases.push('es-marcada');
    if (p.pista === s) clases.push('es-pista');
    if (cursor === s) clases.push('es-cursor');
    return (
      <div className={clases.join(' ')}>
        {children}
        {p.metas?.includes(s) && <Estrella chica={Boolean(pieza(s))} />}
        {legales.has(s) && <span className={legales.get(s) ? 'destino destino-captura' : 'destino'} />}
        {p.resultado?.casilla === s && <Sello bien={p.resultado.bien} />}
      </div>
    );
  };

  return (
    <div className="tablero-caja">
      <div
        ref={caja}
        className="tablero"
        role="application"
        aria-roledescription="tablero de ajedrez"
        aria-label={`${p.etiqueta}. Juegan las ${bando(turno)}.`}
        aria-describedby={`${id}-ayuda`}
        tabIndex={0}
        onKeyDown={tecla}
        onBlur={() => setCursor(null)}
        data-fen={fen}
      >
        <Chessboard
          options={{
            id,
            position: fen,
            boardOrientation: orientacion,
            showNotation: p.coordenadas ?? true,
            animationDurationInMs: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220,
            allowDragging: modo === 'mover',
            allowDrawingArrows: false,
            dragActivationDistance: 6,
            canDragPiece: ({ square }) => modo === 'mover' && square !== null && pieza(square)?.color === turno,
            onPieceDrag: ({ square }) => setSeleccion(square),
            onPieceDragCancel: () => setSeleccion(null),
            onPieceDrop: ({ sourceSquare, targetSquare }) => {
              const destino = dondeCayo(targetSquare);
              if (!destino) { setSeleccion(null); return false; }
              return mover(sourceSquare, destino) && destino === targetSquare;
            },
            onSquareClick: ({ square }) => { setCursor(null); activar(square); },
            arrows: (p.flechas ?? []).map((f) => ({
              startSquare: f.slice(0, 2), endSquare: f.slice(2, 4),
              color: p.tonoFlechas === 'error' ? 'var(--flecha-error)' : 'var(--flecha)',
            })),
            boardStyle: { borderRadius: 'var(--radio-tablero)', overflow: 'hidden' },
            lightSquareStyle: { backgroundColor: 'var(--casilla-clara)' },
            darkSquareStyle: { backgroundColor: 'var(--casilla-oscura)' },
            dropSquareStyle: { boxShadow: 'inset 0 0 0 4px var(--senal)' },
            lightSquareNotationStyle: { color: 'var(--nota-clara)' },
            darkSquareNotationStyle: { color: 'var(--nota-oscura)' },
            alphaNotationStyle: { fontSize: 'max(12px, 0.8rem)', fontFamily: 'inherit', fontWeight: 700, position: 'absolute', bottom: 0, right: 4, userSelect: 'none', zIndex: 2, lineHeight: 1.2 },
            numericNotationStyle: { fontSize: 'max(12px, 0.8rem)', fontFamily: 'inherit', fontWeight: 700, position: 'absolute', top: 1, left: 3, userSelect: 'none', zIndex: 2, lineHeight: 1.2 },
            squareRenderer: ({ square, children }) => casilla(square, children),
          }}
        />
      </div>
      <p id={`${id}-ayuda`} className="oculto">Usa las flechas del teclado para recorrer las casillas y Enter para elegir. Escape cancela.</p>
      <p className="oculto" aria-live="assertive">{aviso}</p>
      {corona && (
        <Coronacion
          color={turno}
          onElegir={(promotion) => { const j = corona; setCorona(null); onMover?.({ ...j, promotion }); }}
          onCancelar={() => setCorona(null)}
        />
      )}
    </div>
  );
}

function Estrella({ chica }: { chica: boolean }) {
  return (
    <svg className={chica ? 'estrella estrella-chica' : 'estrella'} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2.6l2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9z" />
    </svg>
  );
}

export function Sello({ bien }: { bien: boolean }) {
  return (
    <svg className={bien ? 'sello sello-bien' : 'sello sello-mal'} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="11" />
      <path d={bien ? 'M6.5 12.5l3.8 3.8 7.2-8' : 'M7.8 7.8l8.4 8.4M16.2 7.8l-8.4 8.4'} />
    </svg>
  );
}

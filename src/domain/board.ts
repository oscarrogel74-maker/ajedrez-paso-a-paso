import { Chess, validateFen, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Posicion } from './schema.ts';

export const INICIAL = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export interface Jugada {
  from: string;
  to: string;
  promotion?: string;
}

/** Abre cualquier FEN, también los de práctica sin reyes. La legalidad se exige en el validador. */
export function abrir(fen: string): Chess {
  const c = new Chess();
  c.load(fen, { skipValidation: true });
  return c;
}

export function deUci(uci: string): Jugada {
  const promotion = uci[4];
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), ...(promotion ? { promotion } : {}) };
}

export function aUci(m: Pick<Move, 'from' | 'to' | 'promotion'>): string {
  return m.from + m.to + (m.promotion ?? '');
}

export function intentar(c: Chess, j: Jugada): Move | null {
  try {
    return c.move(j);
  } catch {
    return null;
  }
}

/** Devuelve el turno a `color` sin alternar: así funcionan los tableros de práctica. */
export function conTurno(fen: string, color: Color): string {
  const p = fen.split(' ');
  p[1] = color;
  p[3] = '-';
  return p.join(' ');
}

/** Posición que ve el alumno, después de la jugada previa del rival si la hay. */
export function inicioDe(pos: Posicion): { fen: string; ultima: Jugada | null } {
  if (!pos.previa) return { fen: pos.fen, ultima: null };
  const c = abrir(pos.fen);
  const ultima = deUci(pos.previa);
  if (!intentar(c, ultima)) throw new Error(`Jugada previa ilegal en ${pos.id}`);
  return { fen: c.fen(), ultima };
}

export function turnoDe(fen: string): Color {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w';
}

export function destinos(fen: string, desde: string): Move[] {
  const c = abrir(fen);
  if (!c.get(desde as Square)) return [];
  return c.moves({ square: desde as Square, verbose: true });
}

export function reyDe(c: Chess, color: Color): Square | null {
  return c.findPiece({ type: 'k', color })[0] ?? null;
}

export function casillasDe(fen: string, pieza: string): string[] {
  const color = pieza[0] as Color;
  const type = (pieza[1] ?? 'P').toLowerCase() as PieceSymbol;
  return abrir(fen).findPiece({ type, color }).slice().sort();
}

/**
 * Comprobaciones que chess.js no hace en validateFen: el bando que no mueve no puede estar en jaque,
 * los enroques necesitan rey y torre en su sitio, y la captura al paso necesita el peón recién avanzado.
 */
export function problemasFen(fen: string): string[] {
  const base = validateFen(fen);
  if (!base.ok) return [base.error ?? 'FEN inválido'];
  const errores: string[] = [];
  const c = abrir(fen);
  const turno = c.turn();
  const otro: Color = turno === 'w' ? 'b' : 'w';
  const rival = reyDe(c, otro);
  if (rival && c.isAttacked(rival, turno)) errores.push('el rey del bando que no mueve está en jaque');
  const [, , enroques = '-', alPaso = '-'] = fen.split(' ');
  const exige: [string, string, PieceSymbol, Color][] = [
    ['K', 'h1', 'r', 'w'], ['Q', 'a1', 'r', 'w'], ['k', 'h8', 'r', 'b'], ['q', 'a8', 'r', 'b'],
  ];
  for (const [letra, casilla, tipo, color] of exige) {
    if (!enroques.includes(letra)) continue;
    const rey = c.get(color === 'w' ? 'e1' : 'e8');
    const torre = c.get(casilla as Square);
    if (rey?.type !== 'k' || rey.color !== color || torre?.type !== tipo || torre.color !== color)
      errores.push(`derecho de enroque ${letra} imposible`);
  }
  if (alPaso !== '-') {
    const peon = (alPaso[0] ?? '') + (turno === 'w' ? '5' : '4');
    const p = c.get(peon as Square);
    if (p?.type !== 'p' || p.color !== otro || c.get(alPaso as Square)) errores.push('casilla de captura al paso imposible');
  }
  for (const color of ['w', 'b'] as const) {
    const n = (t: PieceSymbol) => c.findPiece({ type: t, color }).length;
    const extra = Math.max(0, n('q') - 1) + Math.max(0, n('r') - 2) + Math.max(0, n('b') - 2) + Math.max(0, n('n') - 2);
    if (n('p') + extra > 8) errores.push(`demasiadas piezas ${color === 'w' ? 'blancas' : 'negras'}`);
  }
  return errores;
}

/** Dónde está ahora la pieza de un recorrido, según las jugadas hechas. */
export function piezaDeRecorrido(desde: string, jugadas: string[]): string {
  return jugadas.at(-1)?.slice(2, 4) ?? desde;
}

/** Camino más corto (UCI) para visitar todas las metas con una sola pieza. null si no se puede en `tope`. */
export function minimoRecorrido(fen: string, desde: string, metas: string[], tope: number): string[] | null {
  const color = turnoDe(fen);
  let frente: { fen: string; en: string; faltan: string[]; camino: string[] }[] = [{ fen, en: desde, faltan: metas, camino: [] }];
  const vistos = new Set<string>();
  for (let n = 0; n < tope; n++) {
    const sig: typeof frente = [];
    for (const nodo of frente) {
      for (const m of abrir(nodo.fen).moves({ square: nodo.en as Square, verbose: true })) {
        if (m.promotion && m.promotion !== 'q') continue;
        const faltan = nodo.faltan.filter((s) => s !== m.to);
        const camino = [...nodo.camino, m.lan];
        if (faltan.length === 0) return camino;
        const f = conTurno(m.after, color);
        const clave = `${f.split(' ')[0]}|${faltan.join()}`;
        if (vistos.has(clave)) continue;
        vistos.add(clave);
        sig.push({ fen: f, en: m.to, faltan, camino });
      }
    }
    frente = sig;
  }
  return null;
}

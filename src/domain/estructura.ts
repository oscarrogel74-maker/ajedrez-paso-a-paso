import type { Color, PieceSymbol, Square } from 'chess.js';
import { abrir } from './board.ts';
import { otroColor } from './explain.ts';

/** Lectura de la estructura de peones. Todo se calcula con la posición: ninguna respuesta se escribe a mano. */
export const COLUMNAS = 'abcdefgh';
const col = (s: string) => COLUMNAS.indexOf(s[0]!);
const fila = (s: string) => Number(s[1]);
const casilla = (c: number, f: number) => `${COLUMNAS[c]}${f}`;
/** Fila vista desde un bando: 1 es la suya y 8, la del rival. */
const filaDe = (s: string, color: Color) => (color === 'w' ? fila(s) : 9 - fila(s));

export function piezasDe(fen: string, color: Color, tipo?: PieceSymbol): { type: PieceSymbol; square: string }[] {
  return abrir(fen).board().flat().filter((p) => p !== null && p.color === color && (!tipo || p.type === tipo)).map((p) => ({ type: p!.type, square: p!.square as string }));
}
const peones = (fen: string, color: Color) => piezasDe(fen, color, 'p').map((p) => p.square);

/** Sin peones rivales por delante, ni en su columna ni en las vecinas. */
export function pasados(fen: string, color: Color): string[] {
  const rivales = peones(fen, otroColor(color));
  return peones(fen, color).filter((p) => !rivales.some((r) => Math.abs(col(r) - col(p)) <= 1 && filaDe(r, color) > filaDe(p, color))).sort();
}

/** Sin peones propios en las columnas vecinas. */
export function aislados(fen: string, color: Color): string[] {
  const suyos = peones(fen, color);
  return suyos.filter((p) => !suyos.some((x) => Math.abs(col(x) - col(p)) === 1)).sort();
}

/** Dos o más peones propios en la misma columna. */
export function doblados(fen: string, color: Color): string[] {
  const suyos = peones(fen, color);
  return suyos.filter((p) => suyos.some((x) => x !== p && col(x) === col(p))).sort();
}

export type Columna = 'abierta' | 'semiabierta' | 'cerrada';
/** Abierta: sin peones. Semiabierta para un bando: sin peones suyos, pero con alguno rival. */
export function columnaPara(fen: string, columna: string, color: Color): Columna {
  if (peones(fen, color).some((p) => p[0] === columna)) return 'cerrada';
  return peones(fen, otroColor(color)).some((p) => p[0] === columna) ? 'semiabierta' : 'abierta';
}

/** ¿Podrá algún peón de `color` defender esta casilla, ahora o avanzando? */
export function defendiblePorPeon(fen: string, s: string, color: Color): boolean {
  return peones(fen, color).some((p) => Math.abs(col(p) - col(s)) === 1 && filaDe(p, color) < filaDe(s, color));
}

/** Puestos avanzados: en campo rival, defendidos por un peón propio y a salvo para siempre de los peones rivales. */
export function puestos(fen: string, color: Color): string[] {
  const suyos = peones(fen, color);
  const libres: string[] = [];
  for (let c = 0; c < 8; c++)
    for (let f = 1; f <= 8; f++) {
      const s = casilla(c, f);
      const lejos = filaDe(s, color);
      if (lejos < 4 || lejos > 6 || defendiblePorPeon(fen, s, otroColor(color))) continue;
      const p = abrir(fen).get(s as Square);
      if (p?.type === 'p' && p.color === color) continue;
      if (suyos.some((x) => Math.abs(col(x) - c) === 1 && filaDe(x, color) === lejos - 1)) libres.push(s);
    }
  return libres.sort();
}

const esClara = (s: string) => (col(s) + fila(s)) % 2 === 0;
/** Peones propios que estorban al alfil de un bando: los que están en casillas de su mismo color. null si no tiene justo un alfil. */
export function peonesQueEstorban(fen: string, color: Color): number | null {
  const [a, otro] = piezasDe(fen, color, 'b');
  if (!a || otro) return null;
  return peones(fen, color).filter((p) => esClara(p) === esClara(a.square)).length;
}

/** Casillas que ataca una pieza: mide cuánto trabaja. */
export function alcance(fen: string, desde: string): number {
  const c = abrir(fen);
  const p = c.get(desde as Square);
  if (!p) return 0;
  let n = 0;
  for (let x = 0; x < 8; x++) for (let f = 1; f <= 8; f++) if (c.attackers(casilla(x, f) as Square, p.color).includes(desde as Square)) n++;
  return n;
}

/** Casilla justo delante de un peón. */
export function delante(p: string, color: Color): string {
  return casilla(col(p), fila(p) + (color === 'w' ? 1 : -1));
}

/** Quién tiene la oposición: reyes enfrentados con un número impar de casillas en medio, y le toca al otro. */
export function oposicion(fen: string): Color | null {
  const rey = (c: Color) => piezasDe(fen, c, 'k')[0]!.square;
  const dc = Math.abs(col(rey('w')) - col(rey('b')));
  const df = Math.abs(fila(rey('w')) - fila(rey('b')));
  const enfrentados = (dc === 0 || df === 0 || dc === df) && Math.max(dc, df) % 2 === 0;
  return enfrentados ? otroColor(abrir(fen).turn()) : null;
}

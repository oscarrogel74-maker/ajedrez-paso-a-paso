import type { Chess, Color, Move, PieceSymbol, Square } from 'chess.js';
import { abrir, conTurno, reyDe } from './board.ts';
import { conArticulo, otroColor } from './explain.ts';

/** Valor orientativo de cada pieza, en peones. El rey no se cambia: no tiene precio. */
export const VALOR: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const CENTRO = ['d4', 'e4', 'd5', 'e5'];

const coste = (t: PieceSymbol) => (t === 'k' ? 100 : VALOR[t]);
const ganaDirecto = (m: Move) => (m.captured ? VALOR[m.captured] : 0) + (m.promotion ? VALOR[m.promotion] - 1 : 0);

/** Jugadas que cumplen un filtro sobre su SAN. Pedir el detalle de todas cuesta diez veces más. */
const jugadasCon = (fen: string, f: (san: string) => boolean): Move[] => abrir(fen).moves().filter(f).map((san) => abrir(fen).move(san));
const capturas = (fen: string) => jugadasCon(fen, (san) => san.includes('x'));

/** Lo que gana quien juega si captura en `casilla`, con las recapturas legales. Nunca es negativo: puede no capturar. */
function recaptura(fen: string, casilla: string): number {
  const [m] = jugadasCon(fen, (san) => san.includes(`x${casilla}`)).sort((a, b) => coste(a.piece) - coste(b.piece));
  return m ? Math.max(0, ganaDirecto(m) - recaptura(m.after, casilla)) : 0;
}

/** Balance en peones de una jugada, contando solo lo que pasa en la casilla de llegada. */
export function balance(m: Move): number {
  return ganaDirecto(m) - recaptura(m.after, m.to);
}

export interface Peligro {
  jugada: Move;
  gana: number;
}

/** La captura legal que más material gana para quien juega, si alguna gana. */
export function mejorCaptura(fen: string): Peligro | null {
  let mejor: Peligro | null = null;
  for (const m of capturas(fen)) {
    const gana = balance(m);
    if (gana > 0 && (!mejor || gana > mejor.gana)) mejor = { jugada: m, gana };
  }
  return mejor;
}

export function mateEnUna(fen: string): Move | null {
  return jugadasCon(fen, (san) => san.endsWith('#'))[0] ?? null;
}

export function contarMaterial(fen: string): Record<Color, number> {
  const total: Record<Color, number> = { w: 0, b: 0 };
  for (const p of abrir(fen).board().flat()) if (p) total[p.color] += VALOR[p.type];
  return total;
}

function piezas(c: Chess, color: Color): { type: PieceSymbol; square: Square }[] {
  return c.board().flat().filter((p) => p !== null && p.color === color) as { type: PieceSymbol; square: Square }[];
}

/** Piezas de un bando atacadas y sin ninguna defensa. */
export function colgadas(fen: string, color: Color): string[] {
  const c = abrir(fen);
  return piezas(c, color)
    .filter((p) => p.type !== 'k' && c.isAttacked(p.square, otroColor(color)) && !c.isAttacked(p.square, color))
    .map((p) => p.square as string).sort();
}

/** Piezas rivales que ataca la pieza de `desde`. */
export function atacadasPor(fen: string, desde: string): string[] {
  const c = abrir(fen);
  const p = c.get(desde as Square);
  if (!p) return [];
  return piezas(c, otroColor(p.color)).filter((x) => c.attackers(x.square, p.color).includes(desde as Square)).map((x) => x.square as string).sort();
}

/** Piezas que, si se quitan de su casilla, dejan a su propio rey en jaque. */
export function clavadas(fen: string, color: Color): string[] {
  const c = abrir(fen);
  const rey = reyDe(c, color);
  if (!rey) return [];
  const antes = c.attackers(rey, otroColor(color)).length;
  return piezas(c, color).filter((p) => {
    if (p.type === 'k') return false;
    const t = abrir(fen);
    t.remove(p.square);
    return t.attackers(rey, otroColor(color)).length > antes;
  }).map((p) => p.square as string).sort();
}

const CASA: Record<Color, string[]> = { w: ['b1', 'c1', 'f1', 'g1'], b: ['b8', 'c8', 'f8', 'g8'] };
/** Caballos y alfiles que siguen en su casilla inicial. */
export function sinDesarrollar(fen: string, color: Color): string[] {
  const c = abrir(fen);
  return CASA[color].filter((s) => {
    const p = c.get(s as Square);
    return p?.color === color && p.type === (s[0] === 'b' || s[0] === 'g' ? 'n' : 'b');
  }).sort();
}

/** ¿Quien NO juega daría mate si pudiera mover ahora? Sirve para preguntar por la amenaza del rival. */
export function amenazaMate(fen: string): boolean {
  return amenazaDe(fen)?.mate === true;
}

/** Lo peor que haría el rival si jugara dos veces seguidas: dar mate o, si no puede, la captura que más gana. Con jaque no se pregunta. */
export function amenazaDe(fen: string): { jugada: Move; mate: boolean } | null {
  const c = abrir(fen);
  if (c.isCheck()) return null;
  const suyo = conTurno(fen, otroColor(c.turn()));
  const mate = mateEnUna(suyo);
  if (mate) return { jugada: mate, mate: true };
  const p = mejorCaptura(suyo);
  return p && { jugada: p.jugada, mate: false };
}

export interface Causa {
  texto: string;
  respuesta: Move;
}

/**
 * Por qué una jugada es mala, solo si la causa se comprueba en la jugada siguiente:
 * el rival da mate o gana material con una captura. Si no, null: no se inventa un motivo.
 */
export function causaDelError(m: Move): Causa | null {
  const mate = mateEnUna(m.after);
  if (mate) return { respuesta: mate, texto: `Después de {m:${m.san}}, el rival da jaque mate con {m:${mate.san}}.` };
  const p = mejorCaptura(m.after);
  if (!p || p.gana <= ganaDirecto(m)) return null;
  const r = p.jugada;
  const perdida = conArticulo(r.captured!);
  const quien = conArticulo(r.piece);
  if (r.to === m.to && m.captured)
    return { respuesta: r, texto: `Capturas ${conArticulo(m.captured)}, pero ${quien} de ${r.from} captura ${perdida} en ${r.to}. Pierdes más de lo que ganas.` };
  if (r.to === m.to) return { respuesta: r, texto: `La casilla ${r.to} está vigilada: ${quien} de ${r.from} captura ${perdida} y gana material.` };
  return { respuesta: r, texto: `Después de {m:${m.san}}, ${quien} de ${r.from} captura ${perdida} en ${r.to} y gana material.` };
}

export type MetodoSalvar = 'mover' | 'defender' | 'capturar';
/** Cómo salva una jugada a la pieza atacada: capturando al atacante, apartándola o defendiéndola. */
export function metodoSalvar(fenAntes: string, m: Move, pieza: string): MetodoSalvar | null {
  if (abrir(fenAntes).attackers(pieza as Square, otroColor(m.color)).includes(m.to)) return 'capturar';
  if (m.from === pieza) return 'mover';
  return abrir(m.after).isAttacked(pieza as Square, m.color) ? 'defender' : null;
}

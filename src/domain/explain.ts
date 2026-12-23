import type { Chess, Color, Move, PieceSymbol, Square } from 'chess.js';
import { abrir, reyDe, type Jugada } from './board.ts';

const NOMBRE: Record<PieceSymbol, { con: string; nombre: string; fem: boolean }> = {
  p: { con: 'el peón', nombre: 'peón', fem: false },
  n: { con: 'el caballo', nombre: 'caballo', fem: false },
  b: { con: 'el alfil', nombre: 'alfil', fem: false },
  r: { con: 'la torre', nombre: 'torre', fem: true },
  q: { con: 'la dama', nombre: 'dama', fem: true },
  k: { con: 'el rey', nombre: 'rey', fem: false },
};

export const nombrePieza = (t: PieceSymbol) => NOMBRE[t].nombre;
export const conArticulo = (t: PieceSymbol) => NOMBRE[t].con;
export const mayus = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const otroColor = (c: Color): Color => (c === 'w' ? 'b' : 'w');
export const bando = (c: Color) => (c === 'w' ? 'blancas' : 'negras');

const COMO_MUEVE: Record<PieceSymbol, string> = {
  p: 'El peón avanza recto y captura en diagonal.',
  n: 'El caballo salta en L: dos casillas y luego una al costado.',
  b: 'El alfil solo se mueve en diagonal.',
  r: 'La torre solo se mueve en línea recta: por su fila o su columna.',
  q: 'La dama se mueve en línea recta o en diagonal.',
  k: 'El rey avanza una sola casilla por jugada.',
};

export interface Explicacion {
  texto: string;
  /** Flechas que muestran la causa en el tablero (UCI origen-destino). */
  flechas: string[];
}

const xy = (s: string) => [s.charCodeAt(0) - 97, Number(s[1]) - 1] as const;
const sq = (x: number, y: number) => (String.fromCharCode(97 + x) + (y + 1)) as Square;

function primeraEnCamino(c: Chess, a: string, b: string): Square | null {
  const [ax, ay] = xy(a);
  const [bx, by] = xy(b);
  const dx = Math.sign(bx - ax);
  const dy = Math.sign(by - ay);
  for (let x = ax + dx, y = ay + dy; x !== bx || y !== by; x += dx, y += dy) if (c.get(sq(x, y))) return sq(x, y);
  return null;
}

function atacantes(c: Chess, casilla: Square, por: Color): Square[] {
  return c.attackers(casilla, por);
}

/** Por qué una jugada no se puede hacer. Solo afirma causas que calcula en la posición. */
export function explicarIlegal(fen: string, j: Jugada): Explicacion {
  const c = abrir(fen);
  const turno = c.turn();
  const rival = otroColor(turno);
  const p = c.get(j.from as Square);
  const nada = (texto: string): Explicacion => ({ texto, flechas: [] });
  if (!p) return nada('En esa casilla no hay ninguna pieza.');
  if (p.color !== turno) return nada(`Ahora juegan las ${bando(turno)}: mueve una de tus piezas.`);
  const destino = c.get(j.to as Square);
  if (destino?.color === turno) return nada('Esa casilla ya la ocupa una pieza tuya.');

  const [fx, fy] = xy(j.from);
  const [tx, ty] = xy(j.to);
  const dx = Math.abs(tx - fx);
  const dy = Math.abs(ty - fy);
  const adelante = turno === 'w' ? 1 : -1;
  const recta = dx === 0 || dy === 0;
  const diagonal = dx === dy;

  if (p.type === 'k' && dy === 0 && dx === 2) return explicarEnroque(c, turno, tx > fx ? 'corto' : 'largo');
  if (p.type === 'p') {
    const paso = (ty - fy) * adelante;
    if (paso <= 0) return nada('El peón nunca retrocede ni se mueve hacia los lados.');
    if (dx === 0) {
      if (destino || primeraEnCamino(c, j.from, j.to)) return nada('El peón está bloqueado: de frente no puede capturar ni saltar.');
      if (paso > 2 || (paso === 2 && fy !== (turno === 'w' ? 1 : 6)))
        return nada('El peón avanza una casilla. Solo desde su casilla inicial puede avanzar dos.');
    } else if (dx === 1 && paso === 1) {
      if (!destino) return nada('El peón solo va en diagonal cuando captura, y ahí no hay ninguna pieza rival.');
    } else return nada(COMO_MUEVE.p);
  } else {
    const geometria =
      p.type === 'n' ? dx * dy === 2 : p.type === 'b' ? diagonal : p.type === 'r' ? recta : p.type === 'q' ? recta || diagonal : dx <= 1 && dy <= 1;
    if (!geometria) return nada(COMO_MUEVE[p.type]);
    if (p.type !== 'n' && p.type !== 'k') {
      const tapa = primeraEnCamino(c, j.from, j.to);
      if (tapa) return { texto: `Hay una pieza en el camino, en ${tapa}. Solo el caballo puede saltar.`, flechas: [] };
    }
  }

  // La geometría permite la jugada: el problema es la seguridad del rey.
  const color = p.color;
  if (p.type === 'k') {
    c.remove(j.from as Square);
    if (destino) c.remove(j.to as Square);
    const [a] = atacantes(c, j.to as Square, rival);
    const tipo = a ? c.get(a)?.type : undefined;
    if (a && tipo)
      return { texto: `El rey no puede ir a una casilla atacada: ${conArticulo(tipo)} de ${a} vigila ${j.to}.`, flechas: [a + j.to] };
  }
  const rey = reyDe(c, color);
  if (rey) {
    const [antes] = atacantes(c, rey, rival);
    const tipoAntes = antes ? c.get(antes)?.type : undefined;
    if (antes && tipoAntes)
      return { texto: `Tu rey está en jaque por ${conArticulo(tipoAntes)} de ${antes}, y esa jugada no lo resuelve.`, flechas: [antes + rey] };
    c.remove(j.from as Square);
    if (destino) c.remove(j.to as Square);
    c.put({ type: p.type, color }, j.to as Square);
    const [a] = atacantes(c, rey, rival);
    const tipo = a ? c.get(a)?.type : undefined;
    if (a && tipo)
      return { texto: `No puedes: ${conArticulo(tipo)} de ${a} daría jaque a tu rey.`, flechas: [a + rey] };
  }
  return nada('Esa jugada no está permitida aquí.');
}

export function explicarEnroque(c: Chess, color: Color, lado: 'corto' | 'largo'): Explicacion {
  const f = color === 'w' ? '1' : '8';
  const rival = otroColor(color);
  const rey = reyDe(c, color);
  if (rey !== `e${f}`) return { texto: 'Para enrocar, el rey debe estar en su casilla inicial.', flechas: [] };
  const entre = lado === 'corto' ? ['f', 'g'] : ['b', 'c', 'd'];
  const ocupada = entre.find((x) => c.get((x + f) as Square));
  if (ocupada) return { texto: `No puedes enrocar: hay una pieza entre el rey y la torre, en ${ocupada}${f}.`, flechas: [] };
  const [jaque] = atacantes(c, rey as Square, rival);
  if (jaque) return { texto: 'No puedes enrocar mientras tu rey está en jaque.', flechas: [jaque + rey] };
  for (const x of lado === 'corto' ? ['f', 'g'] : ['d', 'c']) {
    const [a] = atacantes(c, (x + f) as Square, rival);
    if (a) return { texto: `No puedes enrocar: el rey pasaría por ${x}${f}, que está atacada.`, flechas: [`${a}${x}${f}`] };
  }
  return { texto: 'No puedes enrocar: el rey o esa torre ya se movieron.', flechas: [] };
}

export type MetodoJaque = 'mover' | 'capturar' | 'bloquear';

/** Cómo sale del jaque una jugada legal. Capturar la pieza que da jaque manda sobre lo demás. */
export function metodoSalida(fen: string, m: Move): MetodoJaque {
  const c = abrir(fen);
  const rey = reyDe(c, c.turn());
  const da = rey ? c.attackers(rey, otroColor(c.turn())) : [];
  const capturada = m.isEnPassant() ? `${m.to[0]}${m.from[1]}` : m.to;
  if (m.captured && da.some((s) => s === capturada)) return 'capturar';
  return m.piece === 'k' ? 'mover' : 'bloquear';
}

/** Si el jaque no es mate, la mejor manera de enseñarlo: la respuesta legal del rival que lo rompe. */
export function escapeDeMate(fenTras: string): { jugada: Move; texto: string } | null {
  const c = abrir(fenTras);
  const legales = c.moves({ verbose: true });
  const orden: MetodoJaque[] = ['capturar', 'mover', 'bloquear'];
  for (const metodo of orden) {
    const jugada = legales.find((m) => metodoSalida(fenTras, m) === metodo);
    if (!jugada) continue;
    if (metodo === 'capturar') return { jugada, texto: `Es jaque, pero no mate: ${conArticulo(jugada.piece)} captura tu pieza en ${jugada.to}.` };
    if (metodo === 'mover') return { jugada, texto: `Es jaque, pero no mate: el rey escapa a ${jugada.to}.` };
    return { jugada, texto: `Es jaque, pero no mate: ${conArticulo(jugada.piece)} bloquea en ${jugada.to}.` };
  }
  return null;
}

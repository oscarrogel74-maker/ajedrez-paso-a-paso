import type { Linea, Pedido, Respuesta } from './uci.ts';

export interface NivelMaquina {
  n: number;
  resumen: string;
  nodos: number;
  /** Probabilidad de elegir a propósito una jugada mala, en cada turno. */
  descuido: number;
  /** Cuánto se aparta de la mejor jugada cuando no se descuida, en centipeones. */
  soltura: number;
  /** Desde aquí basta el limitador de Stockfish, que no baja de 1320. */
  elo?: number;
}

/**
 * El orden sale de hacerlos jugar entre sí (`scripts/torneo.ts`): cada nivel le ganó al anterior al menos 8 de cada
 * 10 puntos. Contra personas no están medidos.
 */
export const NIVELES_MAQUINA: NivelMaquina[] = [
  { n: 1, resumen: 'Deja piezas sin defender muy seguido.', nodos: 8_000, descuido: 0.45, soltura: 120 },
  { n: 2, resumen: 'Se equivoca a menudo.', nodos: 12_000, descuido: 0.27, soltura: 80 },
  { n: 3, resumen: 'Se equivoca de vez en cuando.', nodos: 20_000, descuido: 0.15, soltura: 55 },
  { n: 4, resumen: 'Tiene pocos descuidos.', nodos: 25_000, descuido: 0.1, soltura: 45 },
  { n: 5, resumen: 'Aprovecha casi todos tus errores.', nodos: 40_000, descuido: 0, soltura: 0, elo: 1650 },
  { n: 6, resumen: 'El más fuerte de la app.', nodos: 80_000, descuido: 0, soltura: 0, elo: 2000 },
];

/** Más allá de esto la partida está decidida: perder 15 o 30 peones es lo mismo. */
const TOPE = 1500;
/** Un descuido pierde desde un peón y medio hasta una dama. Nada que parezca absurdo. */
const DESCUIDO = { desde: 150, hasta: 900 };
const acotar = (v: number) => Math.max(-TOPE, Math.min(TOPE, v));

export const pedidoDe = (nivel: NivelMaquina, fen: string): Pedido =>
  nivel.elo ? { fen, nodos: nivel.nodos, elo: nivel.elo } : { fen, nodos: nivel.nodos, lineas: 256 };

/** Elige la jugada de la máquina entre todas las legales ya analizadas. */
export function elegirJugada(nivel: NivelMaquina, r: Respuesta, azar: () => number): string | null {
  if (nivel.elo || r.lineas.length === 0) return r.mejor;
  const mejor = acotar(r.lineas[0]!.valor);
  const con = r.lineas.map((l: Linea) => ({ uci: l.uci, pierde: mejor - acotar(l.valor) }));
  if (azar() < nivel.descuido) {
    const malas = con.filter((x) => x.pierde >= DESCUIDO.desde && x.pierde <= DESCUIDO.hasta);
    if (malas.length) return malas[Math.floor(azar() * malas.length)]!.uci;
  }
  const buenas = con.filter((x) => x.pierde <= nivel.soltura * 3).map((x) => ({ ...x, peso: Math.exp(-x.pierde / nivel.soltura) }));
  let queda = azar() * buenas.reduce((a, x) => a + x.peso, 0);
  return (buenas.find((x) => (queda -= x.peso) <= 0) ?? buenas[0]!).uci;
}

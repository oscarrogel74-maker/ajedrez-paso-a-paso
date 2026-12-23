import type { Chess, Color } from 'chess.js';
import { abrir, deUci, INICIAL, intentar, type Jugada } from './board.ts';
import { explicarIlegal } from './explain.ts';
import type { Retro } from './judge.ts';

export type Motivo = 'mate' | 'ahogado' | 'repeticion' | 'material' | 'cincuenta' | 'rendicion';
export interface Fin {
  resultado: 'gana' | 'pierde' | 'tablas';
  motivo: Motivo;
}

/** Partida contra la máquina. Es JSON puro y se guarda después de cada jugada de cualquiera de los dos. */
export interface JuegoRun {
  id: string;
  nivel: number;
  /** Bando de quien aprende. */
  color: Color;
  inicio: number;
  jugadas: string[];
  fen: string;
  /** Jugada elegida que espera la confirmación del chequeo. */
  propuesta: string | null;
  retro: Retro | null;
  fin: Fin | null;
}
export interface JugarRun {
  juego: JuegoRun | null;
}

export type AccionJuego =
  | { tipo: 'empezar'; id: string; nivel: number; color: Color; inicio: number }
  | { tipo: 'mover'; jugada: Jugada; chequeo: boolean }
  | { tipo: 'confirmar' }
  | { tipo: 'cambiar' }
  | { tipo: 'maquina'; jugada: string }
  | { tipo: 'rendirse' }
  | { tipo: 'cerrar' };

const uci = (j: Jugada) => j.from + j.to + (j.promotion ?? '');

/** Reproduce la partida completa: hace falta el historial para contar repeticiones. */
export function tableroDe(jugadas: string[]): Chess {
  const c = abrir(INICIAL);
  for (const j of jugadas) c.move(deUci(j));
  return c;
}

export function finDe(c: Chess, color: Color): Fin | null {
  if (c.isCheckmate()) return { resultado: c.turn() === color ? 'pierde' : 'gana', motivo: 'mate' };
  if (c.isStalemate()) return { resultado: 'tablas', motivo: 'ahogado' };
  if (c.isInsufficientMaterial()) return { resultado: 'tablas', motivo: 'material' };
  if (c.isThreefoldRepetition()) return { resultado: 'tablas', motivo: 'repeticion' };
  if (c.isDrawByFiftyMoves()) return { resultado: 'tablas', motivo: 'cincuenta' };
  return null;
}

const turno = (r: JuegoRun): Color => (r.jugadas.length % 2 === 0 ? 'w' : 'b');
export const tocaMaquina = (r: JuegoRun): boolean => !r.fin && turno(r) !== r.color;

function aplicar(r: JuegoRun, j: string): JuegoRun {
  const c = tableroDe(r.jugadas);
  if (!intentar(c, deUci(j))) return r;
  return { ...r, jugadas: [...r.jugadas, j], fen: c.fen(), propuesta: null, retro: null, fin: finDe(c, r.color) };
}

export function avanzarJuego(run: JugarRun, a: AccionJuego): JugarRun {
  if (a.tipo === 'empezar') {
    if (run.juego && !run.juego.fin) return run;
    const { id, nivel, color, inicio } = a;
    return { juego: { id, nivel, color, inicio, jugadas: [], fen: INICIAL, propuesta: null, retro: null, fin: null } };
  }
  const r = run.juego;
  if (!r) return run;
  if (a.tipo === 'cerrar') return r.fin ? { juego: null } : run;
  if (r.fin) return run;
  const con = (juego: JuegoRun): JugarRun => (juego === r ? run : { juego });
  if (a.tipo === 'rendirse') return con({ ...r, propuesta: null, retro: null, fin: { resultado: 'pierde', motivo: 'rendicion' } });
  if (a.tipo === 'maquina') return tocaMaquina(r) ? con(aplicar(r, a.jugada)) : run;
  if (tocaMaquina(r)) return run;
  if (a.tipo === 'confirmar') return r.propuesta ? con(aplicar(r, r.propuesta)) : run;
  if (a.tipo === 'cambiar') return r.propuesta ? con({ ...r, propuesta: null }) : run;
  if (r.propuesta) return run;
  if (!intentar(abrir(r.fen), a.jugada)) return con({ ...r, retro: explicarIlegal(r.fen, a.jugada) });
  return con(a.chequeo ? { ...r, propuesta: uci(a.jugada), retro: null } : aplicar(r, uci(a.jugada)));
}

/** Posición y SAN de cada media jugada. */
export function pasosDe(jugadas: string[]): { san: string; uci: string; antes: string; despues: string }[] {
  const c = abrir(INICIAL);
  return jugadas.map((j) => {
    const m = c.move(deUci(j));
    return { san: m.san, uci: j, antes: m.before, despues: m.after };
  });
}

const MOTIVO: Record<Motivo, string> = {
  mate: '', rendicion: 'Te rendiste.',
  ahogado: 'Ahogado: quien juega no está en jaque, pero no tiene jugadas legales.',
  repeticion: 'La misma posición se repitió tres veces.',
  material: 'No quedan piezas suficientes para dar mate.',
  cincuenta: 'Pasaron cincuenta jugadas sin capturas ni avances de peón.',
};
export function contarFin(f: Fin): { titulo: string; detalle: string } {
  if (f.motivo === 'mate') return f.resultado === 'gana' ? { titulo: 'Ganaste', detalle: 'Diste jaque mate.' } : { titulo: 'Ganó la máquina', detalle: 'Te dio jaque mate.' };
  return { titulo: f.resultado === 'tablas' ? 'Tablas' : 'Ganó la máquina', detalle: MOTIVO[f.motivo] };
}

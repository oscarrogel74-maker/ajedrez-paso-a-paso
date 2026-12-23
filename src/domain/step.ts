import { inicioDe, type Jugada } from './board.ts';
import { esDeJugada, explicarCasilla, juzgarJugada, refutarOpcion, solucionDe, type Retro } from './judge.ts';
import type { Ejercicio, Posicion } from './schema.ts';

/** Estado completo de una pantalla. Es JSON puro: se guarda tal cual después de cada acción. */
export interface PasoRun {
  fen: string;
  ultima: Jugada | null;
  jugadas: string[];
  visitadas: string[];
  marcadas: string[];
  opcion: number | null;
  estado: 'activo' | 'refutado' | 'resuelto';
  errores: number;
  pistas: 0 | 1 | 2;
  revelado: boolean;
  retro: Retro | null;
}

export type AccionPaso =
  | { tipo: 'mover'; jugada: Jugada }
  | { tipo: 'tocar'; casilla: string }
  | { tipo: 'comprobar' }
  | { tipo: 'elegir'; opcion: number }
  | { tipo: 'pista' }
  | { tipo: 'revelar' }
  | { tipo: 'reintentar' };

export function iniciarPaso(pos: Posicion): PasoRun {
  const { fen, ultima } = inicioDe(pos);
  return {
    fen, ultima, jugadas: [], visitadas: [], marcadas: [], opcion: null,
    estado: 'activo', errores: 0, pistas: 0, revelado: false, retro: null,
  };
}

const uci = (j: Jugada) => j.from + j.to + (j.promotion ?? '');

export function avanzarPaso(ej: Ejercicio, pos: Posicion, run: PasoRun, a: AccionPaso): PasoRun {
  const o = ej.objetivo;
  const acierto = (extra: Partial<PasoRun> = {}, casilla?: string): PasoRun => ({
    ...run, ...extra, estado: 'resuelto', retro: { texto: ej.exito, flechas: [], ...(casilla ? { casilla } : {}) },
  });

  switch (a.tipo) {
    case 'mover': {
      if (run.estado !== 'activo' || (o.tipo !== 'recorrido' && !esDeJugada(o))) return run;
      const r = juzgarJugada(ej, pos, run, a.jugada);
      if (r.tipo === 'ilegal') return { ...run, retro: r.retro };
      const jugadas = [...run.jugadas, uci(a.jugada)];
      if (r.tipo === 'incorrecta')
        return { ...run, fen: r.fen, ultima: r.ultima, jugadas, estado: 'refutado', errores: run.errores + 1, retro: r.retro };
      const base = { fen: r.fen, ultima: a.jugada, jugadas, visitadas: r.visitadas };
      return r.completo ? acierto(base, a.jugada.to) : { ...run, ...base, retro: null };
    }
    case 'tocar': {
      if (run.estado !== 'activo' || o.tipo !== 'casillas') return run;
      if (o.correctas.length === 1) {
        if (a.casilla === o.correctas[0]) return acierto({ marcadas: [a.casilla] }, a.casilla);
        return {
          ...run, errores: run.errores + 1,
          retro: { texto: explicarCasilla(o.regla, run.fen, a.casilla, o.correctas), flechas: [], casilla: a.casilla },
        };
      }
      const marcadas = run.marcadas.includes(a.casilla) ? run.marcadas.filter((s) => s !== a.casilla) : [...run.marcadas, a.casilla];
      return { ...run, marcadas, retro: null };
    }
    case 'comprobar': {
      if (run.estado !== 'activo' || o.tipo !== 'casillas' || run.marcadas.length === 0) return run;
      const sobra = run.marcadas.find((s) => !o.correctas.includes(s));
      if (sobra)
        return {
          ...run, errores: run.errores + 1,
          retro: { texto: explicarCasilla(o.regla, run.fen, sobra, o.correctas), flechas: [], casilla: sobra },
        };
      const faltan = o.correctas.length - run.marcadas.length;
      if (faltan > 0)
        return {
          ...run, errores: run.errores + 1,
          retro: { texto: faltan === 1 ? 'Te falta una casilla.' : `Te faltan ${faltan} casillas.`, flechas: [] },
        };
      return acierto();
    }
    case 'elegir': {
      if (run.estado !== 'activo' || o.tipo !== 'opcion') return run;
      if (a.opcion === o.correcta) return acierto({ opcion: a.opcion });
      return { ...run, opcion: a.opcion, estado: 'refutado', errores: run.errores + 1, retro: refutarOpcion(o.regla, run.fen, o.regla.valores[a.opcion]!) };
    }
    case 'pista':
      if (run.estado !== 'activo' || run.pistas >= 2) return run;
      return { ...run, pistas: (run.pistas + 1) as 1 | 2 };
    case 'revelar': {
      if (run.estado === 'resuelto') return run;
      const s = solucionDe(ej, pos);
      const extra: Partial<PasoRun> = { fen: s.fen, ultima: s.jugadas.at(-1) ?? null, revelado: true };
      if (o.tipo === 'casillas') extra.marcadas = o.correctas;
      if (o.tipo === 'opcion') extra.opcion = o.correcta;
      if (o.tipo === 'recorrido') extra.visitadas = o.metas;
      const r = acierto(extra, s.jugadas.at(-1)?.to);
      return { ...r, retro: { ...r.retro!, flechas: s.jugadas.map((j) => j.from + j.to) } };
    }
    case 'reintentar': {
      if (run.estado !== 'refutado') return run;
      return { ...iniciarPaso(pos), errores: run.errores, pistas: run.pistas };
    }
  }
}

import { abrir, deUci, inicioDe, intentar, type Jugada } from './board.ts';
import { nombrePieza } from './explain.ts';
import { explicarCasilla, juzgarJugada, refutarOpcion, seMueve, siguienteJugada, solucionDe, type Retro } from './judge.ts';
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
  /** Posición antes de la respuesta del rival: la pantalla la muestra un momento. */
  tras?: string;
  /** Pistas usadas en jugadas anteriores de la misma línea. */
  pistasPrevias?: number;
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
const porTurnos = (ej: Ejercicio) => ej.objetivo.tipo === 'linea' || ej.objetivo.tipo === 'tecnica';
export const pistasUsadas = (r: PasoRun) => r.pistas + (r.pistasPrevias ?? 0);

/** Vuelve a la posición tras las jugadas dadas (propias y del rival). */
function rehacer(pos: Posicion, jugadas: string[]): Pick<PasoRun, 'fen' | 'ultima' | 'jugadas'> {
  const ini = inicioDe(pos);
  const c = abrir(ini.fen);
  for (const j of jugadas) intentar(c, deUci(j));
  return { fen: c.fen(), ultima: jugadas.length ? deUci(jugadas.at(-1)!) : ini.ultima, jugadas };
}

/** Pistas de la jugada actual. Después de la primera, se calculan: la pieza y luego su casilla. */
export function pistasDe(ej: Ejercicio, pos: Posicion, run: PasoRun): [string, string] {
  if (!porTurnos(ej) || run.jugadas.length === 0) return ej.pistas;
  const j = siguienteJugada(ej, pos, run);
  const p = j && abrir(run.fen).get(j.from as never);
  return p ? [`Ahora mueve ${p.type === 'q' || p.type === 'r' ? 'la' : 'el'} ${nombrePieza(p.type)}.`, 'La pieza está resaltada en el tablero.'] : ej.pistas;
}

export function avanzarPaso(ej: Ejercicio, pos: Posicion, run: PasoRun, a: AccionPaso): PasoRun {
  const o = ej.objetivo;
  const acierto = (extra: Partial<PasoRun> = {}, casilla?: string): PasoRun => ({
    ...run, ...extra, estado: 'resuelto', retro: { texto: ej.exito, flechas: [], ...(casilla ? { casilla } : {}) },
  });

  switch (a.tipo) {
    case 'mover': {
      if (run.estado !== 'activo' || !seMueve(o)) return run;
      const r = juzgarJugada(ej, pos, run, a.jugada);
      if (r.tipo === 'ilegal') return { ...run, retro: r.retro };
      const jugadas = [...run.jugadas, uci(a.jugada)];
      if (r.tipo === 'incorrecta')
        return { ...run, fen: r.fen, ultima: r.ultima, jugadas, estado: 'refutado', errores: run.errores + 1, retro: r.retro };
      if (r.sigue)
        return {
          ...run, fen: r.fen, ultima: r.sigue.respuesta, jugadas: [...jugadas, uci(r.sigue.respuesta)], tras: r.sigue.tras,
          retro: r.sigue.retro, pistas: 0, pistasPrevias: pistasUsadas(run),
        };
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
      if (a.opcion === o.correcta) return acierto({ opcion: a.opcion, fen: solucionDe(ej, pos).fen });
      return { ...run, opcion: a.opcion, estado: 'refutado', errores: run.errores + 1, retro: refutarOpcion(o.regla, run.fen, o.regla.valores[a.opcion]!) };
    }
    case 'pista':
      if (run.estado !== 'activo' || run.pistas >= 2) return run;
      return { ...run, pistas: (run.pistas + 1) as 1 | 2 };
    case 'revelar': {
      if (run.estado === 'resuelto') return run;
      if (porTurnos(ej)) {
        // Se muestra solo la jugada que toca; el resto lo sigue intentando quien aprende.
        const aqui = run.estado === 'refutado' ? { ...run, ...rehacer(pos, run.jugadas.slice(0, -1)), estado: 'activo' as const } : run;
        const j = siguienteJugada(ej, pos, aqui);
        if (!j) return run;
        const san = intentar(abrir(aqui.fen), j)?.san;
        const sig = { ...avanzarPaso(ej, pos, aqui, { tipo: 'mover', jugada: j }), revelado: true };
        const texto = `La jugada era {m:${san}}. ${sig.estado === 'resuelto' ? ej.exito : 'Ahora sigue.'}`;
        return { ...sig, retro: { ...sig.retro!, texto } };
      }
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
      // En una línea solo se deshace el error. Si se agotaron las jugadas de un final, se empieza de nuevo.
      const agotada = o.tipo === 'tecnica' && run.jugadas.length >= o.tope * 2 - 1;
      const { tras: _, ...quieto } = run;
      if (porTurnos(ej) && !agotada) return { ...quieto, ...rehacer(pos, run.jugadas.slice(0, -1)), estado: 'activo', retro: null };
      return { ...iniciarPaso(pos), errores: run.errores, pistas: run.pistas, revelado: run.revelado, ...(porTurnos(ej) ? { pistasPrevias: run.pistasPrevias ?? 0 } : {}) };
    }
  }
}

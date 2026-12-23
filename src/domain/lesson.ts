import type { Ejercicio, Leccion, Paso, Posicion } from './schema.ts';
import { avanzarPaso, iniciarPaso, pistasUsadas, type AccionPaso, type PasoRun } from './step.ts';

export interface Resultado {
  errores: number;
  pistas: number;
  revelado: boolean;
}

/** Sesión de lección. Se guarda en IndexedDB tras cada acción y permite volver al punto exacto. */
export interface LeccionRun {
  leccionId: string;
  version: string;
  indice: number;
  pasoId: string;
  paso: PasoRun;
  resultados: Record<string, Resultado>;
}

export interface CtxLeccion {
  leccion: Leccion;
  version: string;
  posiciones: Map<string, Posicion>;
}

export type AccionLeccion = AccionPaso | { tipo: 'siguiente' } | { tipo: 'anterior' };

const VACIO: PasoRun = {
  fen: '', ultima: null, jugadas: [], visitadas: [], marcadas: [], opcion: null,
  estado: 'resuelto', errores: 0, pistas: 0, revelado: false, retro: null,
};

export function ejercicioDe(p: Paso): Ejercicio | null {
  return p.tipo === 'ejercicio' || p.tipo === 'practica' ? p.ejercicio : null;
}

export function posicionDe(p: Paso): string | null {
  return p.tipo === 'explicacion' ? p.posicion : (ejercicioDe(p)?.posicion ?? null);
}

function pasoNuevo(ctx: CtxLeccion, indice: number): { indice: number; pasoId: string; paso: PasoRun } {
  const p = ctx.leccion.pasos[indice];
  if (!p) throw new Error(`Paso ${indice} inexistente en ${ctx.leccion.id}`);
  const pos = ctx.posiciones.get(posicionDe(p) ?? '');
  const base = pos ? iniciarPaso(pos) : VACIO;
  return { indice, pasoId: p.id, paso: ejercicioDe(p) ? base : { ...base, estado: 'resuelto' } };
}

export function iniciarLeccion(ctx: CtxLeccion): LeccionRun {
  return { leccionId: ctx.leccion.id, version: ctx.version, resultados: {}, ...pasoNuevo(ctx, 0) };
}

/** Retoma una sesión guardada. Si el contenido cambió, vuelve al mismo paso desde su inicio. */
export function retomarLeccion(ctx: CtxLeccion, guardada: LeccionRun | undefined): LeccionRun {
  if (!guardada || guardada.leccionId !== ctx.leccion.id) return iniciarLeccion(ctx);
  if (guardada.version === ctx.version) return guardada;
  const i = ctx.leccion.pasos.findIndex((p) => p.id === guardada.pasoId);
  return { ...iniciarLeccion(ctx), resultados: guardada.resultados, ...(i >= 0 ? pasoNuevo(ctx, i) : {}) };
}

export function avanzarLeccion(ctx: CtxLeccion, run: LeccionRun, a: AccionLeccion): LeccionRun {
  if (a.tipo === 'anterior') return run.indice === 0 ? run : { ...run, ...pasoNuevo(ctx, run.indice - 1) };
  if (a.tipo === 'siguiente') {
    if (run.paso.estado !== 'resuelto' || run.indice >= ctx.leccion.pasos.length - 1) return run;
    return { ...run, ...pasoNuevo(ctx, run.indice + 1) };
  }
  const p = ctx.leccion.pasos[run.indice];
  const ej = p ? ejercicioDe(p) : null;
  const pos = ej ? ctx.posiciones.get(ej.posicion) : undefined;
  if (!ej || !pos) return run;
  const paso = avanzarPaso(ej, pos, run.paso, a);
  if (paso === run.paso) return run;
  if (paso.estado !== 'resuelto' || run.resultados[ej.id]) return { ...run, paso };
  // Cuenta la primera vez que se resuelve: repetir una pantalla no borra ni mejora el resultado.
  return {
    ...run, paso,
    resultados: { ...run.resultados, [ej.id]: { errores: paso.errores, pistas: pistasUsadas(paso), revelado: paso.revelado } },
  };
}

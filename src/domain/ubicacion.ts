import { azar, barajar, responder, respuestaVista } from './exam.ts';
import type { Ejercicio, Examen, Posicion } from './schema.ts';
import { iniciarPaso, type PasoRun } from './step.ts';
import type { AccionExamen } from './exam.ts';

/** Preguntas por nivel, como máximo. Se pasa con cinco aciertos; el segundo error termina la prueba. */
export const POR_NIVEL = 6;
export const ERRORES = 2;

export interface UbicacionRun {
  version: string;
  semilla: number;
  nivel: number;
  orden: string[];
  indice: number;
  errores: number;
  paso: PasoRun;
  /** Niveles superados en esta prueba. */
  superados: number[];
  terminado: boolean;
}

export interface CtxUbicacion {
  /** Exámenes de los niveles que se pueden saltar, en orden. */
  examenes: Examen[];
  version: string;
  posiciones: Map<string, Posicion>;
}

export type AccionUbicacion = AccionExamen | { tipo: 'no-se' };

const examenDe = (ctx: CtxUbicacion, nivel: number) => ctx.examenes.find((x) => x.nivel === nivel);

/** Seis preguntas de seis temas distintos del nivel. */
export function sortearUbicacion(examen: Examen, semilla: number): string[] {
  const r = azar(semilla + examen.nivel * 7919);
  return barajar(examen.secciones, r).slice(0, POR_NIVEL).map((s) => s.ejercicios[Math.floor(r() * s.ejercicios.length)]!.id);
}

function actual(ctx: CtxUbicacion, run: Pick<UbicacionRun, 'nivel' | 'orden' | 'indice'>): { ej: Ejercicio; pos: Posicion } {
  const ej = examenDe(ctx, run.nivel)?.secciones.flatMap((s) => s.ejercicios).find((e) => e.id === run.orden[run.indice]);
  const pos = ej && ctx.posiciones.get(ej.posicion);
  if (!ej || !pos) throw new Error('Pregunta de ubicación inexistente');
  return { ej, pos };
}

function enNivel(ctx: CtxUbicacion, nivel: number, semilla: number): Pick<UbicacionRun, 'nivel' | 'orden' | 'indice' | 'errores' | 'paso'> {
  const orden = sortearUbicacion(examenDe(ctx, nivel)!, semilla);
  return { nivel, orden, indice: 0, errores: 0, paso: iniciarPaso(actual(ctx, { nivel, orden, indice: 0 }).pos) };
}

export const iniciarUbicacion = (ctx: CtxUbicacion, desde: number, semilla: number): UbicacionRun =>
  ({ version: ctx.version, semilla, superados: [], terminado: false, ...enNivel(ctx, desde, semilla) });

export const preguntaUbicacion = (ctx: CtxUbicacion, run: UbicacionRun): Ejercicio => actual(ctx, run).ej;

export function avanzarUbicacion(ctx: CtxUbicacion, run: UbicacionRun, a: AccionUbicacion): UbicacionRun {
  if (run.terminado) return run;
  if (a.tipo === 'siguiente') {
    if (run.paso.estado !== 'resuelto') return run;
    if (run.errores >= ERRORES) return { ...run, terminado: true };
    const contestadas = run.indice + 1;
    if (contestadas - run.errores > POR_NIVEL - ERRORES) {
      const superados = [...run.superados, run.nivel];
      if (!examenDe(ctx, run.nivel + 1)) return { ...run, superados, terminado: true };
      return { ...run, superados, ...enNivel(ctx, run.nivel + 1, run.semilla) };
    }
    return { ...run, indice: contestadas, paso: iniciarPaso(actual(ctx, { ...run, indice: contestadas }).pos) };
  }
  const { ej, pos } = actual(ctx, run);
  if (a.tipo === 'no-se') return run.paso.estado === 'activo' ? { ...run, paso: respuestaVista(ej, pos, run.paso), errores: run.errores + 1 } : run;
  const { paso, bien } = responder(ej, pos, run.paso, a);
  if (paso === run.paso) return run;
  return { ...run, paso, errores: run.errores + (bien === false ? 1 : 0) };
}

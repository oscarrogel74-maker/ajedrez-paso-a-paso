import { abrir, intentar } from './board.ts';
import { explicarOpcion, seMueve, siguienteJugada, solucionDe, type Retro } from './judge.ts';
import type { Ejercicio, Examen, Posicion } from './schema.ts';
import { avanzarPaso, iniciarPaso, type AccionPaso, type PasoRun } from './step.ts';

export interface ExamenRun {
  nivel: number;
  version: string;
  orden: string[];
  indice: number;
  paso: PasoRun;
  respuestas: Record<string, boolean>;
  terminado: boolean;
}

export interface CtxExamen {
  examen: Examen;
  version: string;
  posiciones: Map<string, Posicion>;
}

export type AccionExamen = Exclude<AccionPaso, { tipo: 'pista' } | { tipo: 'revelar' } | { tipo: 'reintentar' }> | { tipo: 'siguiente' };

export function azar(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function barajar<T>(xs: T[], r: () => number): T[] {
  const ys = [...xs];
  for (let i = ys.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [ys[i], ys[j]] = [ys[j]!, ys[i]!];
  }
  return ys;
}

/** Toma las preguntas previstas de cada tema, así ningún intento se queda sin un tema. */
export function sortear(examen: Examen, semilla: number): string[] {
  const r = azar(semilla);
  return examen.secciones.flatMap((s) => barajar(s.ejercicios.map((e) => e.id), r).slice(0, s.tomar));
}

export function ejerciciosDe(examen: Examen): Map<string, Ejercicio> {
  return new Map(examen.secciones.flatMap((s) => s.ejercicios.map((e) => [e.id, e] as const)));
}

function actual(ctx: CtxExamen, run: Pick<ExamenRun, 'orden' | 'indice'>): { ej: Ejercicio; pos: Posicion } {
  const ej = ejerciciosDe(ctx.examen).get(run.orden[run.indice] ?? '');
  const pos = ej && ctx.posiciones.get(ej.posicion);
  if (!ej || !pos) throw new Error('Pregunta de examen inexistente');
  return { ej, pos };
}

export function iniciarExamen(ctx: CtxExamen, semilla: number): ExamenRun {
  const orden = sortear(ctx.examen, semilla);
  const { pos } = actual(ctx, { orden, indice: 0 });
  return { nivel: ctx.examen.nivel, version: ctx.version, orden, indice: 0, paso: iniciarPaso(pos), respuestas: {}, terminado: false };
}

export function preguntaActual(ctx: CtxExamen, run: ExamenRun): Ejercicio {
  return actual(ctx, run).ej;
}

/** Un intento por pregunta. Una jugada ilegal solo avisa: no es una respuesta. */
export function avanzarExamen(ctx: CtxExamen, run: ExamenRun, a: AccionExamen): ExamenRun {
  if (run.terminado) return run;
  if (a.tipo === 'siguiente') {
    if (run.paso.estado !== 'resuelto') return run;
    if (run.indice >= run.orden.length - 1) return { ...run, terminado: true };
    const indice = run.indice + 1;
    return { ...run, indice, paso: iniciarPaso(actual(ctx, { ...run, indice }).pos) };
  }
  const { ej, pos } = actual(ctx, run);
  const { paso, bien } = responder(ej, pos, run.paso, a);
  if (paso === run.paso) return run;
  return { ...run, paso, ...(bien === null ? {} : { respuestas: { ...run.respuestas, [ej.id]: bien } }) };
}

/** Un solo intento: al fallar, la explicación ya puede decir cuál era la respuesta. `bien` es null mientras la pregunta sigue. */
export function responder(ej: Ejercicio, pos: Posicion, antes: PasoRun, a: AccionPaso): { paso: PasoRun; bien: boolean | null } {
  const paso = avanzarPaso(ej, pos, antes, a);
  if (paso.errores > antes.errores) {
    const opcion = ej.objetivo.tipo === 'opcion';
    const retro = ej.objetivo.tipo === 'opcion' ? explicarOpcion(ej.objetivo.regla, antes.fen) : conRespuesta(ej, pos, antes, paso.retro);
    return { paso: { ...paso, fen: opcion ? solucionDe(ej, pos).fen : paso.fen, retro, estado: 'resuelto' }, bien: false };
  }
  return { paso, bien: paso !== antes && paso.estado === 'resuelto' ? true : null };
}

/** Quien no sabe la respuesta la ve, y la pregunta cuenta como error. */
export function respuestaVista(ej: Ejercicio, pos: Posicion, antes: PasoRun): PasoRun {
  const o = ej.objetivo;
  const base = { ...antes, errores: antes.errores + 1, estado: 'resuelto' as const };
  if (o.tipo === 'opcion') return { ...base, opcion: o.correcta, fen: solucionDe(ej, pos).fen, retro: explicarOpcion(o.regla, antes.fen) };
  if (o.tipo === 'casillas') return { ...base, marcadas: o.correctas, retro: { texto: ej.exito, flechas: [] } };
  if (o.tipo === 'recorrido') return { ...base, retro: { texto: ej.exito, flechas: solucionDe(ej, pos).jugadas.map((j) => j.from + j.to) } };
  const j = siguienteJugada(ej, pos, antes);
  const m = j && intentar(abrir(antes.fen), j);
  return { ...base, retro: { texto: m ? `La respuesta era {m:${m.san}}.` : ej.exito, flechas: m ? [m.from + m.to] : [] } };
}

/** Agrega la jugada correcta a la explicación del error, para que fallar en el examen también enseñe. */
function conRespuesta(ej: Ejercicio, pos: Posicion, antes: PasoRun, retro: Retro | null): Retro | null {
  if (!retro || !seMueve(ej.objetivo) || ej.objetivo.tipo === 'recorrido') return retro;
  const j = siguienteJugada(ej, pos, antes);
  const san = j && intentar(abrir(antes.fen), j)?.san;
  return san ? { ...retro, texto: `${retro.texto} La respuesta era {m:${san}}.` } : retro;
}

export interface ResultadoExamen {
  aciertos: number;
  total: number;
  minimo: number;
  aprobado: boolean;
  /** Lecciones que conviene repasar, según los temas fallados. */
  repasar: string[];
}

export function calificar(examen: Examen, run: ExamenRun): ResultadoExamen {
  const total = run.orden.length;
  const aciertos = run.orden.filter((id) => run.respuestas[id]).length;
  const minimo = Math.ceil(total * examen.aprobar - 1e-9);
  const repasar = examen.secciones
    .filter((s) => s.ejercicios.some((e) => run.respuestas[e.id] === false))
    .map((s) => s.leccion);
  return { aciertos, total, minimo, aprobado: aciertos >= minimo, repasar: [...new Set(repasar)] };
}

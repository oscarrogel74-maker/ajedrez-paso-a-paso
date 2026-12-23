import { fsrs, Rating, State, type Card, type Grade } from 'ts-fsrs';
import type { Ejercicio, Leccion, Posicion } from './schema.ts';
import { avanzarPaso, iniciarPaso, pistasUsadas, type AccionPaso, type PasoRun } from './step.ts';

/** Máximo de repasos por día: unos cinco minutos. Lo que sobra espera sin acumular culpa. */
export const TOPE_DIARIO = 10;
const DIA = 86_400_000;

/** Sin pasos intradía: cada tarjeta vuelve, como pronto, al día siguiente. */
const planificador = fsrs({ enable_short_term: false, enable_fuzz: false, request_retention: 0.9, maximum_interval: 180 });

/** Memoria de una posición. Fechas en milisegundos para guardarla como JSON. */
export interface Tarjeta {
  perfilId: string;
  /** ejercicio:<id> | problema:<id de Lichess> */
  clave: string;
  /** De dónde salió: leccion:<id> o tactica. */
  grupo: string;
  vence: number;
  ultimo: number;
  estabilidad: number;
  dificultad: number;
  veces: number;
  fallos: number;
}

export interface Desempeno {
  errores: number;
  pistas: number;
  revelado: boolean;
}

/** La app califica por lo que pasó en el tablero; nadie tiene que evaluarse. */
export function nota(d: Desempeno): Grade {
  if (d.errores > 0 || d.revelado) return Rating.Again;
  return d.pistas > 0 ? Rating.Hard : Rating.Good;
}

const aCard = (t: Tarjeta): Card => ({
  due: new Date(t.vence), stability: t.estabilidad, difficulty: t.dificultad, elapsed_days: 0,
  scheduled_days: Math.max(0, Math.round((t.vence - t.ultimo) / DIA)), learning_steps: 0,
  reps: t.veces, lapses: t.fallos, state: State.Review, last_review: new Date(t.ultimo),
});

function desdeCard(base: Pick<Tarjeta, 'perfilId' | 'clave' | 'grupo'>, c: Card, ahora: number): Tarjeta {
  return { ...base, vence: c.due.getTime(), ultimo: ahora, estabilidad: c.stability, dificultad: c.difficulty, veces: c.reps, fallos: c.lapses };
}

export function crearTarjeta(base: Pick<Tarjeta, 'perfilId' | 'clave' | 'grupo'>, d: Desempeno, ahora: number): Tarjeta {
  const vacia: Card = { due: new Date(ahora), stability: 0, difficulty: 0, elapsed_days: 0, scheduled_days: 0, learning_steps: 0, reps: 0, lapses: 0, state: State.New };
  return desdeCard(base, planificador.next(vacia, new Date(ahora), nota(d)).card, ahora);
}

export function repasar(t: Tarjeta, d: Desempeno, ahora: number): Tarjeta {
  return desdeCard(t, planificador.next(aCard(t), new Date(ahora), nota(d)).card, ahora);
}

export function finDelDia(ahora: number): number {
  const f = new Date(ahora);
  f.setHours(23, 59, 59, 999);
  return f.getTime();
}

/** Tarjetas de hoy, primero las que más probablemente se olvidaron, sin pasar del tope del día. */
export function pendientes(tarjetas: Tarjeta[], ahora: number, hechasHoy: number): Tarjeta[] {
  const limite = finDelDia(ahora);
  const urgencia = (t: Tarjeta) => (ahora - t.ultimo) / DIA / Math.max(t.estabilidad, 0.1);
  return tarjetas.filter((t) => t.vence <= limite).sort((a, b) => urgencia(b) - urgencia(a) || a.clave.localeCompare(b.clave)).slice(0, Math.max(0, TOPE_DIARIO - hechasHoy));
}

interface IntentoPrevio extends Desempeno {
  ejercicioId: string;
  origen: string;
  fecha: number;
}

/**
 * Tarjetas que faltan para las lecciones terminadas. Entra lo que costó; si todo salió bien, solo el último
 * ejercicio, como muestra del tema. Sirve igual al terminar una lección y para el avance hecho antes de que existiera el repaso.
 */
export function tarjetasDeLecciones(
  perfilId: string, lecciones: Leccion[], terminadas: Map<string, number>, intentos: IntentoPrevio[], tarjetas: Pick<Tarjeta, 'grupo'>[],
): Tarjeta[] {
  const con = new Set(tarjetas.map((t) => t.grupo));
  return lecciones.flatMap((l) => {
    const grupo = `leccion:${l.id}`;
    const fecha = terminadas.get(l.id);
    if (fecha === undefined || con.has(grupo)) return [];
    const ejercicios = l.pasos.flatMap((p) => (p.tipo === 'ejercicio' ? [p.ejercicio] : []));
    const d = (e: Ejercicio): Desempeno => intentos.filter((i) => i.origen === 'leccion' && i.ejercicioId === e.id).sort((a, b) => a.fecha - b.fecha)[0] ?? { errores: 0, pistas: 0, revelado: false };
    const dificiles = ejercicios.filter((e) => nota(d(e)) !== Rating.Good);
    const elegidos = dificiles.length ? dificiles : ejercicios.slice(-1);
    return elegidos.map((e) => crearTarjeta({ perfilId, clave: `ejercicio:${e.id}`, grupo }, d(e), fecha));
  });
}

/* ---------- sesión de repaso ---------- */

export interface Pieza {
  ej: Ejercicio;
  pos: Posicion;
}

export interface RepasoRun {
  cola: string[];
  indice: number;
  paso: PasoRun | null;
  /** Desempeño de cada tarjeta ya resuelta. */
  hechas: Record<string, Desempeno>;
}

export type AccionRepaso = AccionPaso | { tipo: 'siguiente' };

export function iniciarRepaso(cola: string[], buscar: (clave: string) => Pieza | null): RepasoRun {
  const primera = cola[0] ? buscar(cola[0]) : null;
  return { cola, indice: 0, paso: primera ? iniciarPaso(primera.pos) : null, hechas: {} };
}

export function avanzarRepaso(run: RepasoRun, a: AccionRepaso, buscar: (clave: string) => Pieza | null): RepasoRun {
  const clave = run.cola[run.indice];
  if (!clave || !run.paso) return run;
  if (a.tipo === 'siguiente') {
    if (run.paso.estado !== 'resuelto') return run;
    const sig = run.cola[run.indice + 1];
    const p = sig ? buscar(sig) : null;
    return { ...run, indice: run.indice + 1, paso: p ? iniciarPaso(p.pos) : null };
  }
  const p = buscar(clave);
  if (!p) return run;
  const paso = avanzarPaso(p.ej, p.pos, run.paso, a);
  if (paso === run.paso) return run;
  if (paso.estado !== 'resuelto' || run.hechas[clave]) return { ...run, paso };
  return { ...run, paso, hechas: { ...run.hechas, [clave]: { errores: paso.errores, pistas: pistasUsadas(paso), revelado: paso.revelado } } };
}

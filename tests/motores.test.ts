import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { leerContenido } from '../scripts/validar/leer.ts';
import { avanzarExamen, calificar, ejerciciosDe, iniciarExamen, sortear, type AccionExamen, type CtxExamen } from '../src/domain/exam.ts';
import { siguienteJugada, solucionDe } from '../src/domain/judge.ts';
import { avanzarLeccion, ejercicioDe, iniciarLeccion, retomarLeccion, type CtxLeccion } from '../src/domain/lesson.ts';
import type { Contenido, Ejercicio } from '../src/domain/schema.ts';
import type { PasoRun } from '../src/domain/step.ts';

let c: Contenido;
beforeAll(() => { c = leerContenido(join(import.meta.dirname, '..', 'content')).contenido; });
const ctx = (id: string): CtxLeccion => ({ leccion: c.lecciones.find((l) => l.id === id)!, version: 'v1', posiciones: c.posiciones });

/** Acciones que haría un alumno que sabe la respuesta. */
type Respuesta = Exclude<AccionExamen, { tipo: 'siguiente' }>;
function resolver(ej: Ejercicio): Respuesta[] {
  const o = ej.objetivo;
  if (o.tipo === 'opcion') return [{ tipo: 'elegir', opcion: o.correcta }];
  if (o.tipo === 'casillas')
    return [...o.correctas.map((casilla) => ({ tipo: 'tocar', casilla }) as const), ...(o.correctas.length > 1 ? [{ tipo: 'comprobar' } as const] : [])];
  return solucionDe(ej, c.posiciones.get(ej.posicion)!).jugadas.map((jugada) => ({ tipo: 'mover', jugada }));
}
/** Resuelve la pantalla. En las líneas y los finales, cada jugada depende de lo que respondió el rival. */
function completar<R extends { paso: PasoRun }>(ej: Ejercicio, run: R, avanzar: (r: R, a: Respuesta) => R): R {
  if (ej.objetivo.tipo !== 'linea' && ej.objetivo.tipo !== 'tecnica') return resolver(ej).reduce(avanzar, run);
  const pos = c.posiciones.get(ej.posicion)!;
  for (let n = 0; n < 40 && run.paso.estado === 'activo'; n++) run = avanzar(run, { tipo: 'mover', jugada: siguienteJugada(ej, pos, run.paso)! });
  return run;
}

describe('motor de lecciones', () => {
  it('las 75 lecciones se completan resolviendo cada pantalla', () => {
    expect(c.lecciones).toHaveLength(75);
    for (const l of c.lecciones) {
      const x = ctx(l.id);
      let run = iniciarLeccion(x);
      for (const p of l.pasos) {
        const ej = ejercicioDe(p);
        if (ej) run = completar(ej, run, (r, a) => avanzarLeccion(x, r, a));
        expect(run.paso.estado, `${l.id}/${p.id}`).toBe('resuelto');
        run = avanzarLeccion(x, run, { tipo: 'siguiente' });
      }
      expect(run.pasoId).toBe('fin');
      expect(Object.values(run.resultados).every((r) => r.errores === 0)).toBe(true);
    }
  });
  it('"Ver solución" resuelve todos los ejercicios', () => {
    for (const l of c.lecciones) {
      const x = ctx(l.id);
      let run = iniciarLeccion(x);
      for (let i = 0; i < l.pasos.length; i++) {
        // En una línea, cada "Ver solución" muestra solo la jugada que toca.
        for (let n = 0; n < 40 && run.paso.estado !== 'resuelto'; n++) run = avanzarLeccion(x, run, { tipo: 'revelar' });
        expect(run.paso.estado, l.id).toBe('resuelto');
        run = avanzarLeccion(x, run, { tipo: 'siguiente' });
      }
    }
  });
  it('no avanza sin resolver y guarda el primer resultado', () => {
    const x = ctx('0-10-mate');
    let run = iniciarLeccion(x);
    expect(avanzarLeccion(x, run, { tipo: 'siguiente' })).toBe(run);
    run = avanzarLeccion(x, run, { tipo: 'mover', jugada: { from: 'd7', to: 'b7' } });
    expect(run.paso).toMatchObject({ estado: 'refutado', errores: 1 });
    run = avanzarLeccion(x, run, { tipo: 'reintentar' });
    expect(run.paso).toMatchObject({ estado: 'activo', errores: 1 });
    run = avanzarLeccion(x, run, { tipo: 'pista' });
    run = avanzarLeccion(x, run, { tipo: 'mover', jugada: { from: 'd7', to: 'd8' } });
    expect(run.resultados['l10-p1']).toEqual({ errores: 1, pistas: 1, revelado: false });
  });
  it('retoma a mitad de un ejercicio, tras pasar por JSON', () => {
    const x = ctx('0-02-torre');
    let run = iniciarLeccion(x);
    run = avanzarLeccion(x, run, { tipo: 'mover', jugada: { from: 'd4', to: 'd8' } });
    expect(run.paso.visitadas).toEqual(['d8']);
    const vuelta = retomarLeccion(x, JSON.parse(JSON.stringify(run)));
    expect(vuelta).toEqual(run);
    expect(avanzarLeccion(x, vuelta, { tipo: 'mover', jugada: { from: 'd8', to: 'h8' } }).paso.estado).toBe('resuelto');
  });
  it('si el contenido cambió, vuelve al mismo paso desde su inicio', () => {
    const x = ctx('0-02-torre');
    let run = iniciarLeccion(x);
    for (const a of resolver(ejercicioDe(x.leccion.pasos[0]!)!)) run = avanzarLeccion(x, run, a);
    run = avanzarLeccion(x, run, { tipo: 'siguiente' });
    const r = retomarLeccion({ ...x, version: 'v2' }, run);
    expect(r).toMatchObject({ version: 'v2', pasoId: run.pasoId, paso: { estado: 'activo' } });
    expect(r.resultados).toEqual(run.resultados);
  });
});

describe('examen', () => {
  const cx = (nivel = 0): CtxExamen => ({ examen: c.examenes.find((e) => e.nivel === nivel)!, version: 'v1', posiciones: c.posiciones });
  it('sortea 20 preguntas, reproducibles por semilla y con todos los temas', () => {
    const x = cx().examen;
    expect(sortear(x, 5)).toEqual(sortear(x, 5));
    expect(new Set(Array.from({ length: 30 }, (_, i) => sortear(x, i).join())).size).toBeGreaterThan(10);
    for (const s of x.secciones) expect(sortear(x, 9).filter((id) => id.startsWith(`x-${s.tema}-`))).toHaveLength(s.tomar);
  });
  it.each([[20, true], [16, true], [15, false]])('con %i aciertos de 20, aprobado = %s', (bien, aprobado) => {
    const x = cx();
    let run = iniciarExamen(x, 3);
    const ejs = ejerciciosDe(x.examen);
    for (let i = 0; i < 20; i++) {
      const ej = ejs.get(run.orden[i]!)!;
      if (i < bien) for (const a of resolver(ej)) run = avanzarExamen(x, run, a);
      else {
        run = { ...run, paso: { ...run.paso, estado: 'resuelto' }, respuestas: { ...run.respuestas, [ej.id]: false } };
      }
      expect(run.paso.estado).toBe('resuelto');
      run = avanzarExamen(x, run, { tipo: 'siguiente' });
    }
    expect(run.terminado).toBe(true);
    expect(calificar(x.examen, run)).toMatchObject({ aciertos: bien, total: 20, minimo: 16, aprobado });
  });
  it.each([0, 1, 2])('todas las preguntas del examen %i se pueden responder bien', (nivel) => {
    const x = cx(nivel);
    const vistas = new Set<string>();
    for (let semilla = 0; semilla < 12; semilla++) {
      let run = iniciarExamen(x, semilla);
      expect(run.orden).toHaveLength(20);
      while (!run.terminado) {
        const id = run.orden[run.indice]!;
        vistas.add(id);
        run = completar(ejerciciosDe(x.examen).get(id)!, run, (r, a) => avanzarExamen(x, r, a));
        expect(run.respuestas[id], id).toBe(true);
        run = avanzarExamen(x, run, { tipo: 'siguiente' });
      }
      expect(calificar(x.examen, run).aciertos).toBe(20);
    }
    expect(vistas.size).toBeGreaterThan(24);
  });
  it('un error cierra la pregunta; una jugada ilegal no', () => {
    const x = cx();
    let run = iniciarExamen(x, 1);
    const i = run.orden.findIndex((id) => id.startsWith('x-mate-'));
    const ej = ejerciciosDe(x.examen).get(run.orden[i]!)!;
    run = { ...run, indice: i, paso: { ...run.paso, ...{ fen: '6k1/3R2p1/8/3p2N1/r4n2/6K1/7P/8 w - - 0 37' } } };
    const ilegal = avanzarExamen(x, run, { tipo: 'mover', jugada: { from: 'd7', to: 'e8' } });
    expect(ilegal.respuestas[ej.id]).toBeUndefined();
    const mal = avanzarExamen(x, run, { tipo: 'mover', jugada: { from: 'h2', to: 'h4' } });
    expect(mal).toMatchObject({ respuestas: { [ej.id]: false }, paso: { estado: 'resuelto' } });
  });
});

import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { leerContenido } from '../scripts/validar/leer.ts';
import { crearMotor } from '../scripts/validar/motor.ts';
import { validar } from '../scripts/validar/reglas.ts';
import { abrir, deUci, inicioDe } from '../src/domain/board.ts';
import { responder } from '../src/domain/exam.ts';
import { juzgarJugada, refutarOpcion, siguienteJugada, solucionDe, valorOpcion } from '../src/domain/judge.ts';
import { amenazaDe } from '../src/domain/material.ts';
import { nivelAbierto, nivelActual } from '../src/domain/niveles.ts';
import type { Contenido, Ejercicio, Objetivo } from '../src/domain/schema.ts';
import { avanzarPaso, iniciarPaso } from '../src/domain/step.ts';
import { avanzarUbicacion, ERRORES, iniciarUbicacion, POR_NIVEL, preguntaUbicacion, sortearUbicacion, type CtxUbicacion, type UbicacionRun } from '../src/domain/ubicacion.ts';

let todo: Contenido;
beforeAll(() => { todo = leerContenido(join(import.meta.dirname, '..', 'content')).contenido; });
const ejercicio = (id: string): Ejercicio => [...todo.lecciones.flatMap((l) => l.pasos.flatMap((p) => ('ejercicio' in p ? [p.ejercicio] : []))), ...todo.examenes.flatMap((x) => x.secciones.flatMap((s) => s.ejercicios))].find((e) => e.id === id)!;
const de = (id: string) => { const ej = ejercicio(id); const pos = todo.posiciones.get(ej.posicion)!; return { ej, pos, run: iniciarPaso(pos) }; };

describe('preguntas de cálculo', () => {
  // Torre en a1 contra rey encerrado por sus peones: si las blancas jugaran, Ta8 sería mate.
  const PASILLO = '6k1/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 1';
  it('cuenta los jaques posibles', () => {
    expect(valorOpcion({ tipo: 'cuantos-jaques', valores: [] }, '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1')).toBe('1');
    expect(valorOpcion({ tipo: 'cuantos-jaques', valores: [] }, PASILLO)).toBe('0');
  });
  it('ve la amenaza del rival: mate, captura que gana o nada', () => {
    const regla = { tipo: 'amenaza' as const, valores: [] };
    expect(valorOpcion(regla, PASILLO)).toBe('mate');
    expect(valorOpcion(regla, '6k1/5pp1/7p/8/r7/7P/5PP1/R5K1 w - - 0 1')).toBe('a1');
    expect(valorOpcion(regla, '6k1/5pp1/7p/8/8/8/5PP1/6K1 w - - 0 1')).toBe('nada');
    expect(amenazaDe('6k1/5ppp/8/8/8/8/5PPP/r5K1 w - - 0 1')).toBeNull(); // En jaque no se pregunta.
  });
  it('responde por una línea sin moverla, y no revela la respuesta al fallar', () => {
    const { ej, pos, run } = de('n6l10-e3');
    const o = ej.objetivo as Extract<Objetivo, { tipo: 'opcion' }>;
    expect(valorOpcion(o.regla, pos.fen)).toBe('ahogado');
    const mal = avanzarPaso(ej, pos, run, { tipo: 'elegir', opcion: 0 });
    expect(mal).toMatchObject({ estado: 'refutado', fen: pos.fen });
    expect(mal.retro!.texto).not.toMatch(/ahogado/i);
    const bien = avanzarPaso(ej, pos, avanzarPaso(ej, pos, mal, { tipo: 'reintentar' }), { tipo: 'elegir', opcion: o.correcta });
    expect(abrir(bien.fen).isStalemate()).toBe(true);
    expect(solucionDe(ej, pos).fen).toBe(bien.fen);
  });
  it('al fallar el recuento de material dice qué se capturó, no quién gana', () => {
    const { ej, run } = de('n6l02-e1');
    const o = ej.objetivo as Extract<Objetivo, { tipo: 'opcion' }>;
    expect(refutarOpcion(o.regla, run.fen, 'b').texto).toMatch(/las blancas capturan el alfil y la torre; las negras capturan la torre/);
  });
  it('en el examen, una línea imaginada fallada explica la respuesta', () => {
    const { ej, pos, run } = de('x6-calcular-1');
    const o = ej.objetivo as Extract<Objetivo, { tipo: 'opcion' }>;
    const { paso, bien } = responder(ej, pos, run, { tipo: 'elegir', opcion: o.correcta === 0 ? 1 : 0 });
    expect([bien, paso.estado]).toEqual([false, 'resuelto']);
    expect(paso.retro!.texto).toMatch(/e2 queda vacía/);
  });
});

describe('mate en tres', () => {
  it('se resuelve jugada a jugada y la segunda equivocada muestra la defensa', () => {
    const { ej, pos, run } = de('n6l02-e4');
    let r = avanzarPaso(ej, pos, run, { tipo: 'mover', jugada: siguienteJugada(ej, pos, run)! });
    expect(r.jugadas).toHaveLength(2);
    const mala = abrir(r.fen).moves({ verbose: true }).find((m) => m.san !== 'Qh7+' && !m.san.endsWith('#'))!;
    const j = juzgarJugada(ej, pos, r, mala);
    expect(j.tipo).toBe('incorrecta');
    for (let n = 0; n < 2; n++) r = avanzarPaso(ej, pos, r, { tipo: 'mover', jugada: siguienteJugada(ej, pos, r)! });
    expect(r.estado).toBe('resuelto');
    expect(abrir(r.fen).isCheckmate()).toBe(true);
  });
  it('una primera jugada equivocada recibe una causa', () => {
    const { ej, pos, run } = de('n6l05-e4');
    const otra = abrir(run.fen).moves({ verbose: true }).filter((m) => m.san !== 'Rxg6+');
    for (const m of otra) {
      const j = juzgarJugada(ej, pos, run, m);
      expect(j.tipo === 'incorrecta' && j.retro.texto.length > 10, m.san).toBe(true);
    }
  });
});

describe('el validador detiene el build en el nivel 6 si…', () => {
  const motor = crearMotor(join(import.meta.dirname, '..', 'content', 'motor-cache.json'));
  const con = async (id: string, cambiar: (ej: Ejercicio) => void) => {
    const c = structuredClone(todo);
    const l = c.lecciones.find((x) => x.pasos.some((p) => 'ejercicio' in p && p.ejercicio.id === id))!;
    c.lecciones = [l]; c.examenes = []; c.tactica = []; c.partidas = []; c.aperturas = [];
    c.conceptos = c.conceptos.filter((x) => x.id === l.concepto);
    c.glosario = c.glosario.filter((t) => t.leccion === l.id);
    const usadas = new Set(JSON.stringify(l).match(/"posicion":"[^"]+"/g)!.map((u) => u.slice(12, -1)));
    c.posiciones = new Map([...c.posiciones].filter(([k]) => usadas.has(k)));
    c.respuestas = Object.fromEntries(Object.entries(c.respuestas).filter(([k]) => usadas.has(k)));
    for (const p of l.pasos) if ('ejercicio' in p && p.ejercicio.id === id) cambiar(p.ejercicio);
    return (await validar(c, motor.analizar)).errores.join('\n');
  };
  it('todo está bien, no dice nada', async () => expect(await con('n6l02-e4', () => {})).toBe(''));
  it('el "mate en 3" no es forzado', async () => {
    expect(await con('n6l02-e3', (e) => { if (e.objetivo.tipo === 'linea') e.objetivo.mate = 3; })).toMatch(/mate en 3/);
  });
  it('la respuesta de una línea imaginada es otra', async () => {
    expect(await con('n6l02-e1', (e) => { if (e.objetivo.tipo === 'opcion') e.objetivo.correcta = 2; })).toMatch(/marca como correcta "igual"; las reglas dan "w"/);
  });
  it('el enunciado no dice la línea que se imagina', async () => {
    expect(await con('n6l02-e1', (e) => { e.enunciado = e.enunciado.replace('{m:Ke6}', '{m:Kd8}'); })).toMatch(/el enunciado no dice Ke6/);
  });
  it('la amenaza es otra', async () => {
    expect(await con('n6l07-p1', (e) => { if (e.objetivo.tipo === 'opcion') e.objetivo.correcta = 2; })).toMatch(/las reglas dan "mate"/);
  });
  it('ninguna candidata es la solución, o el texto no la nombra', async () => {
    expect(await con('n6l04-p1', (e) => { e.flechas = e.flechas!.slice(0, 1); })).toMatch(/candidatas deben ser de 2 a 4[^]*ninguna candidata es la solución/);
    expect(await con('n6l04-p1', (e) => { e.enunciado = 'Compara tres jugadas.'; })).toMatch(/no nombra la candidata/);
  });
});

describe('prueba de ubicación', () => {
  let ctx: CtxUbicacion;
  beforeAll(() => { ctx = { examenes: todo.examenes.filter((x) => x.nivel < 6).sort((a, b) => a.nivel - b.nivel), version: 'v', posiciones: todo.posiciones }; });
  const acertar = (run: UbicacionRun): UbicacionRun => {
    const ej = preguntaUbicacion(ctx, run);
    const o = ej.objetivo;
    const nivel = run.nivel;
    for (let n = 0; n < 60 && run.paso.estado === 'activo'; n++) {
      if (o.tipo === 'opcion') run = avanzarUbicacion(ctx, run, { tipo: 'elegir', opcion: o.correcta });
      else if (o.tipo === 'casillas') {
        for (const casilla of o.correctas) run = avanzarUbicacion(ctx, run, { tipo: 'tocar', casilla });
        if (o.correctas.length > 1) run = avanzarUbicacion(ctx, run, { tipo: 'comprobar' });
      } else if (o.tipo === 'recorrido') for (const jugada of solucionDe(ej, todo.posiciones.get(ej.posicion)!).jugadas) run = avanzarUbicacion(ctx, run, { tipo: 'mover', jugada });
      else run = avanzarUbicacion(ctx, run, { tipo: 'mover', jugada: siguienteJugada(ej, todo.posiciones.get(ej.posicion)!, run.paso)! });
    }
    expect([run.nivel, run.paso.estado], ej.id).toEqual([nivel, 'resuelto']);
    return avanzarUbicacion(ctx, run, { tipo: 'siguiente' });
  };
  const fallar = (run: UbicacionRun) => avanzarUbicacion(ctx, avanzarUbicacion(ctx, run, { tipo: 'no-se' }), { tipo: 'siguiente' });

  it('sortea seis temas distintos de cada nivel', () => {
    for (const x of ctx.examenes) for (const semilla of [1, 2, 3]) {
      const ids = sortearUbicacion(x, semilla);
      expect(new Set(ids.map((id) => x.secciones.findIndex((s) => s.ejercicios.some((e) => e.id === id)))).size).toBe(Math.min(POR_NIVEL, x.secciones.length));
    }
  });
  it('quien sabe todo pasa todos los niveles con cinco preguntas en cada uno', () => {
    let run = iniciarUbicacion(ctx, 0, 7);
    let n = 0;
    while (!run.terminado && n < 100) { run = acertar(run); n++; }
    expect([run.superados, n]).toEqual([[0, 1, 2, 3, 4, 5], 30]);
  });
  it('perdona un error por nivel y termina en el segundo', () => {
    let run = iniciarUbicacion(ctx, 0, 11);
    run = fallar(run);
    for (let n = 0; n < 5; n++) run = acertar(run);
    expect([run.nivel, run.superados, run.errores]).toEqual([1, [0], 0]);
    for (let n = 0; n < ERRORES; n++) run = fallar(run);
    expect([run.terminado, run.nivel, run.superados]).toEqual([true, 1, [0]]);
  });
  it('"No lo sé" enseña la respuesta en cualquier tipo de pregunta', () => {
    for (const x of ctx.examenes) for (const s of x.secciones) for (const ej of s.ejercicios) {
      const run: UbicacionRun = { ...iniciarUbicacion(ctx, x.nivel, 1), orden: [ej.id], paso: iniciarPaso(todo.posiciones.get(ej.posicion)!) };
      const r = avanzarUbicacion(ctx, run, { tipo: 'no-se' });
      expect([r.errores, r.paso.estado], ej.id).toEqual([1, 'resuelto']);
      expect(r.paso.retro!.texto.length, ej.id).toBeGreaterThan(8);
    }
  });
  it('un nivel superado abre el siguiente sin contar como aprobado', () => {
    const avances = new Map([['ubicacion:0', { aprobado: true }], ['ubicacion:1', { aprobado: true }]]);
    expect([0, 1, 2, 3].map((n) => nivelAbierto(n, avances))).toEqual([true, true, true, false]);
    expect(nivelActual([0, 1, 2, 3], avances)).toBe(2);
    expect(nivelActual([0, 1, 2, 3], new Map())).toBe(0);
  });
  it('todas las posiciones del nivel 6 empiezan de verdad donde dice el turno', () => {
    for (const l of todo.lecciones.filter((x) => x.nivel === 6)) for (const p of l.pasos) if ('ejercicio' in p) {
      const { fen } = inicioDe(todo.posiciones.get(p.ejercicio.posicion)!);
      const t = /Juegan las (blancas|negras)|Las (blancas|negras) están en jaque/.exec(p.ejercicio.enunciado);
      const color = t && ((t[1] ?? t[2]) === 'blancas' ? 'w' : 'b');
      if (color) expect(fen.split(' ')[1], p.ejercicio.id).toBe(color);
      if (p.ejercicio.objetivo.tipo === 'linea') expect(abrir(fen).move(deUci(p.ejercicio.objetivo.jugadas[0]!))).toBeTruthy();
    }
  });
});

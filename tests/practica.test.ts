import { Chess } from 'chess.js';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { leerContenido } from '../scripts/validar/leer.ts';
import { deUci } from '../src/domain/board.ts';
import { defensa, jugadasParaMate, mejorFinal } from '../src/domain/finales.ts';
import { siguienteJugada } from '../src/domain/judge.ts';
import { atacadasPor, causaDelError, clavadas, colgadas, mejorCaptura, metodoSalvar } from '../src/domain/material.ts';
import { nivelAbierto, nivelActual } from '../src/domain/niveles.ts';
import { avanzarRepaso, crearTarjeta, iniciarRepaso, pendientes, repasar, tarjetasDeLecciones, TOPE_DIARIO, type Tarjeta } from '../src/domain/repaso.ts';
import type { Ejercicio, Posicion, Problema } from '../src/domain/schema.ts';
import { avanzarPaso, iniciarPaso, pistasDe } from '../src/domain/step.ts';
import { avanzarTactica, comoEjercicio, conProblema, elegirProblema, filtrar } from '../src/domain/tactica.ts';

const jugada = (fen: string, san: string) => new Chess(fen).move(san);
const DIA = 86_400_000;

describe('material', () => {
  it('una pieza defendida por un peón no está colgada; una sin defensa, sí', () => {
    // Torre blanca en d1; caballo negro en d5 (defendido por e6) y alfil negro en h5 sin defensa.
    const fen = '6k1/5ppp/4p3/3n3b/8/8/5PPP/3R2K1 w - - 0 1';
    expect(colgadas(fen, 'b')).toEqual([]);
    expect(causaDelError(jugada(fen, 'Rxd5'))).not.toBeNull();
    expect(mejorCaptura(fen)).toBeNull();
    // El alfil de h5 ataca la torre de d1: una jugada de rey la deja caer, y se dice.
    expect(causaDelError(jugada(fen, 'Kf1'))!.texto).toMatch(/d1/);
  });
  it('cuenta los objetivos de un ataque y las piezas clavadas', () => {
    expect(atacadasPor('4k3/2N5/8/8/8/8/8/r3K3 b - - 0 1', 'c7').sort()).toEqual(['e8']);
    expect(clavadas('4k3/8/4n3/8/8/8/8/4R1K1 b - - 0 1', 'b')).toEqual(['e6']);
    expect(clavadas('4k3/8/4n3/8/4P3/8/8/4R1K1 b - - 0 1', 'b')).toEqual([]);
  });
  it('distingue las tres maneras de salvar una pieza', () => {
    const torre = '4k3/8/8/2b5/3R4/8/4PP2/4K3 w - - 0 1';
    expect(metodoSalvar(torre, jugada(torre, 'Rd1'), 'd4')).toBe('mover');
    expect(metodoSalvar(torre, jugada(torre, 'e3'), 'd4')).toBe('defender');
    const alfil = '2k5/8/8/2b1R3/3R4/8/5PP1/4K3 w - - 0 1';
    expect(metodoSalvar(alfil, jugada(alfil, 'Rxc5'), 'd4')).toBe('capturar');
  });
});

describe('finales de dama y torre', () => {
  it.each([['dama', '8/8/8/3k4/8/8/8/KQ6 w - - 0 1', 10], ['torre', '8/8/8/3k4/8/8/8/KR6 w - - 0 1', 16]])('con %s, jugar bien siempre da mate a tiempo', (_n, fen, maximo) => {
    const c = new Chess(fen);
    const total = jugadasParaMate(fen)!;
    expect(total).toBeLessThanOrEqual(maximo);
    for (let quedan = total; quedan > 0; quedan--) {
      expect(jugadasParaMate(c.fen())).toBe(quedan);
      c.move(mejorFinal(c.fen())!);
      if (quedan > 1) c.move(defensa(c.fen())!);
    }
    expect(c.isCheckmate()).toBe(true);
  });
  const ej: Ejercicio = { id: 't', tema: 'dama-rey', posicion: 'p', enunciado: 'Da mate en 4 jugadas o menos.', objetivo: { tipo: 'tecnica', tope: 4 }, pistas: ['a', 'b'], exito: 'Listo.' };
  const pos: Posicion = { id: 'p', tipo: 'legal', fen: '3k4/8/4K3/8/8/8/8/6Q1 w - - 0 1', fuente: { tipo: 'construida' } };
  it('ahogar al rey o regalar la dama se refuta en el momento', () => {
    const run = iniciarPaso(pos);
    const regala = avanzarPaso(ej, { ...pos, fen: '3k4/8/8/4K3/8/8/8/2Q5 w - - 0 1' }, iniciarPaso({ ...pos, fen: '3k4/8/8/4K3/8/8/8/2Q5 w - - 0 1' }), { tipo: 'mover', jugada: deUci('c1c7') });
    expect(regala).toMatchObject({ estado: 'refutado', errores: 1 });
    expect(regala.retro!.texto).not.toBe('');
    expect(run.estado).toBe('activo');
  });
  it('si se acaban las jugadas, se empieza de nuevo', () => {
    let run = iniciarPaso(pos);
    for (let i = 0; i < 12 && run.estado === 'activo'; i++) {
      // Pasea la dama por la columna g sin acercar el mate.
      const c = new Chess(run.fen);
      const m = c.moves({ verbose: true }).filter((x) => x.piece === 'q' && !x.san.includes('#') && (jugadasParaMate(run.fen) ?? 0) > 0)
        .find((x) => { const t = new Chess(x.after); return !t.isStalemate() && !t.moves({ verbose: true }).some((y) => y.captured) && !x.san.includes('+'); })!;
      run = avanzarPaso(ej, pos, run, { tipo: 'mover', jugada: deUci(m.lan) });
    }
    expect(run.estado).toBe('refutado');
    const otra = avanzarPaso(ej, pos, run, { tipo: 'reintentar' });
    expect(otra).toMatchObject({ fen: pos.fen, jugadas: [], estado: 'activo', errores: 1 });
  });
});

const problemas = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'content', 'tactica.json'), 'utf8')) as Problema[];

describe('entrenador de táctica', () => {
  const largo = problemas.find((p) => p.jugadas.split(' ').length === 4 && p.tema === 'doble')!;
  it('la primera jugada es del rival; el alumno resuelve desde la segunda', () => {
    const { ej, pos } = comoEjercicio(largo);
    const run = iniciarPaso(pos);
    expect(run.fen).not.toBe(largo.fen);
    expect(run.ultima).toMatchObject({ from: largo.jugadas.slice(0, 2), to: largo.jugadas.slice(2, 4) });
    const [, j1, r1, j2] = largo.jugadas.split(' ') as [string, string, string, string];
    const medio = avanzarPaso(ej, pos, run, { tipo: 'mover', jugada: deUci(j1) });
    expect(medio).toMatchObject({ estado: 'activo', jugadas: [j1, r1], retro: { sigue: true } });
    expect(pistasDe(ej, pos, medio)[0]).toMatch(/^Ahora mueve/);
    // Sale a mitad de la línea y vuelve: sigue exactamente ahí.
    const vuelta = JSON.parse(JSON.stringify(medio));
    expect(avanzarPaso(ej, pos, vuelta, { tipo: 'mover', jugada: deUci(j2) })).toMatchObject({ estado: 'resuelto', errores: 0 });
  });
  it('un error a mitad de línea solo deshace ese error', () => {
    const { ej, pos } = comoEjercicio(largo);
    const [, j1, r1, j2] = largo.jugadas.split(' ') as [string, string, string, string];
    const medio = avanzarPaso(ej, pos, iniciarPaso(pos), { tipo: 'mover', jugada: deUci(j1) });
    const otra = new Chess(medio.fen).moves({ verbose: true }).find((m) => m.lan !== j2 && !m.san.includes('#'))!;
    const mal = avanzarPaso(ej, pos, medio, { tipo: 'mover', jugada: deUci(otra.lan) });
    expect(mal).toMatchObject({ estado: 'refutado', errores: 1 });
    expect(avanzarPaso(ej, pos, mal, { tipo: 'reintentar' })).toMatchObject({ estado: 'activo', fen: medio.fen, jugadas: [j1, r1] });
  });
  it('los 1.485 problemas se resuelven con su línea', () => {
    expect(problemas).toHaveLength(1485);
    for (const p of problemas) {
      const { ej, pos } = comoEjercicio(p);
      let run = iniciarPaso(pos);
      for (let i = 0; i < 6 && run.estado === 'activo'; i++) run = avanzarPaso(ej, pos, run, { tipo: 'mover', jugada: siguienteJugada(ej, pos, run)! });
      expect(run, p.id).toMatchObject({ estado: 'resuelto', errores: 0 });
    }
  });
  it('no repite hasta agotar el filtro y luego trae lo más antiguo', () => {
    const f = { tema: 'pasillo', dificultad: 'facil' } as const;
    const grupo = filtrar(problemas, f);
    const vistos = new Map<string, number>();
    for (let i = 0; i < grupo.length; i++) {
      const p = elegirProblema(problemas, f, vistos, () => 0.5)!;
      expect(vistos.has(p.id)).toBe(false);
      vistos.set(p.id, 100 - i);
    }
    expect(vistos.get(elegirProblema(problemas, f, vistos, () => 0.5)!.id)).toBe(100 - grupo.length + 1);
  });
  it('no salta un problema sin resolver', () => {
    const run = conProblema({ tema: 'doble', dificultad: 'facil' }, largo);
    expect(avanzarTactica(run, { tipo: 'siguiente', siguiente: problemas[0]! }, largo)).toBe(run);
  });
});

describe('repaso espaciado', () => {
  const base = { perfilId: '1', clave: 'ejercicio:a', grupo: 'g' };
  const bien = { errores: 0, pistas: 0, revelado: false };
  const mal = { errores: 2, pistas: 1, revelado: false };
  const t0 = new Date(2026, 0, 10, 20).getTime();
  it('lo que falla vuelve antes; lo que se domina se espacia cada vez más', () => {
    const buena = crearTarjeta(base, bien, t0);
    const mala = crearTarjeta(base, mal, t0);
    expect(mala.vence).toBeLessThan(buena.vence);
    expect(mala.vence - t0).toBeGreaterThanOrEqual(DIA);
    let t = buena;
    const saltos: number[] = [];
    for (let i = 0; i < 4; i++) { const ahora = t.vence; t = repasar(t, bien, ahora); saltos.push(t.vence - ahora); }
    expect(saltos).toEqual([...saltos].sort((a, b) => a - b));
    expect(repasar(t, mal, t.vence).vence - t.vence).toBeLessThan(saltos.at(-1)!);
  });
  it('respeta el tope del día aunque haya mucho atrasado', () => {
    const muchas: Tarjeta[] = Array.from({ length: 40 }, (_, i) => ({ ...crearTarjeta(base, mal, t0), clave: `ejercicio:${i}` }));
    const luego = t0 + 30 * DIA;
    expect(pendientes(muchas, luego, 0)).toHaveLength(TOPE_DIARIO);
    expect(pendientes(muchas, luego, 7)).toHaveLength(TOPE_DIARIO - 7);
    expect(pendientes(muchas, luego, TOPE_DIARIO)).toEqual([]);
    expect(pendientes(muchas, t0, 0)).toEqual([]);
  });
  it('de una lección entra lo que costó; si no costó nada, solo una muestra', () => {
    const { contenido } = leerContenido(join(import.meta.dirname, '..', 'content'));
    const l = contenido.lecciones.find((x) => x.id === '0-10-mate')!;
    const ids = l.pasos.flatMap((p) => (p.tipo === 'ejercicio' ? [p.ejercicio.id] : []));
    const intento = (ejercicioId: string, errores: number) => ({ ejercicioId, errores, pistas: 0, revelado: false, origen: 'leccion', fecha: 1 });
    const de = (is: ReturnType<typeof intento>[], previas: Pick<Tarjeta, 'grupo'>[] = []) => tarjetasDeLecciones('1', [l], new Map([[l.id, t0]]), is, previas).map((t) => t.clave);
    expect(de(ids.map((id, i) => intento(id, i === 0 ? 1 : 0)))).toEqual([`ejercicio:${ids[0]}`]);
    expect(de(ids.map((id) => intento(id, 0)))).toEqual([`ejercicio:${ids.at(-1)}`]);
    expect(de([], [{ grupo: `leccion:${l.id}` }])).toEqual([]);
  });
  it('una sesión sobrevive a una pausa y registra cada tarjeta una sola vez', () => {
    const ps = problemas.filter((p) => p.tema === 'mate-1').slice(0, 2);
    const buscar = (clave: string) => { const p = ps.find((x) => `problema:${x.id}` === clave); return p ? comoEjercicio(p, false) : null; };
    let run = iniciarRepaso(ps.map((p) => `problema:${p.id}`), buscar);
    expect(avanzarRepaso(run, { tipo: 'siguiente' }, buscar)).toBe(run);
    for (const p of ps) {
      run = JSON.parse(JSON.stringify(run));
      run = avanzarRepaso(run, { tipo: 'pista' }, buscar);
      run = avanzarRepaso(run, { tipo: 'mover', jugada: deUci(p.jugadas.split(' ')[1]!) }, buscar);
      expect(run.hechas[`problema:${p.id}`]).toEqual({ errores: 0, pistas: 1, revelado: false });
      run = avanzarRepaso(run, { tipo: 'siguiente' }, buscar);
    }
    expect(run).toMatchObject({ indice: 2, paso: null });
  });
});

describe('niveles', () => {
  const con = (...aprobados: number[]) => new Map(aprobados.map((n) => [`examen:${n}`, { aprobado: true }]));
  it('cada examen abre el nivel siguiente', () => {
    expect([0, 1, 2].map((n) => nivelAbierto(n, con()))).toEqual([true, false, false]);
    expect([0, 1, 2].map((n) => nivelAbierto(n, con(0)))).toEqual([true, true, false]);
    expect(nivelAbierto(1, new Map([['examen:0', { aprobado: false }]]))).toBe(false);
  });
  it('muestra el nivel que toca', () => {
    expect(nivelActual([0, 1, 2], con())).toBe(0);
    expect(nivelActual([0, 1, 2], con(0))).toBe(1);
    expect(nivelActual([0, 1, 2], con(0, 1, 2))).toBe(2);
  });
});

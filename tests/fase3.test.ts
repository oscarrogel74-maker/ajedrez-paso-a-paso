import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { leerContenido } from '../scripts/validar/leer.ts';
import { crearLector } from '../scripts/validar/motor.ts';
import { validar } from '../scripts/validar/reglas.ts';
import { abrir, deUci } from '../src/domain/board.ts';
import { aislados, alcance, columnaPara, doblados, oposicion, pasados, peonesQueEstorban, puestos } from '../src/domain/estructura.ts';
import { cumpleMeta, siguienteJugada } from '../src/domain/judge.ts';
import { avanzarLeccion, ejercicioDe, iniciarLeccion, retomarLeccion, type CtxLeccion } from '../src/domain/lesson.ts';
import { comoLeccion, reproducir, tramo } from '../src/domain/partida.ts';
import { casillasClave, defensaPeon, faltanParaCoronar, intentoPeon, mejorPeon } from '../src/domain/peones.ts';
import type { Contenido, Ejercicio, MetaPlan, Objetivo, Partida, Posicion } from '../src/domain/schema.ts';
import { avanzarPaso, iniciarPaso, type PasoRun } from '../src/domain/step.ts';

let c: Contenido;
beforeAll(() => { c = leerContenido(join(import.meta.dirname, '..', 'content')).contenido; });

describe('estructura de peones', () => {
  const fen = '4k3/pp3p2/3p4/2pPp3/2P1P3/P5P1/P4P2/4K3 w - - 0 1';
  it('peones pasados, aislados y doblados', () => {
    expect(pasados('4k3/8/8/1p6/8/P2P4/8/4K3 w - - 0 1', 'w')).toEqual(['d3']);
    expect(pasados('4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1', 'b')).toEqual([]);
    expect(aislados(fen, 'w')).toEqual(['a2', 'a3']);
    expect(aislados(fen, 'b')).toEqual([]);
    expect(doblados(fen, 'w')).toEqual(['a2', 'a3']);
  });
  it('la misma columna es distinta para cada bando', () => {
    const x = '4k3/pp4pp/8/8/8/8/PPP3PP/4K3 w - - 0 1';
    expect(columnaPara(x, 'e', 'w')).toBe('abierta');
    expect(columnaPara(x, 'c', 'w')).toBe('cerrada');
    expect(columnaPara(x, 'c', 'b')).toBe('semiabierta');
  });
  it('un puesto avanzado necesita un peón propio y ningún peón rival que lo ataque', () => {
    expect(puestos('4k3/pp3ppp/3p4/4p3/4P3/8/PPP2PPP/4K3 w - - 0 1', 'w')).toContain('d5');
    // Con el peón en c7, las negras todavía pueden echar a la pieza con c6.
    expect(puestos('4k3/ppp2ppp/3p4/4p3/4P3/8/PPP2PPP/4K3 w - - 0 1', 'w')).not.toContain('d5');
  });
  it('alfil bueno, alfil malo y alcance', () => {
    const x = '4k3/8/3b4/8/3P4/4P3/3B4/4K3 w - - 0 1';
    expect(peonesQueEstorban(x, 'w')).toBe(2);
    expect(peonesQueEstorban(x, 'b')).toBe(0);
    expect(alcance('4k3/8/8/8/8/8/8/N3K3 w - - 0 1', 'a1')).toBe(2);
    expect(alcance('4k3/8/8/8/3N4/8/8/4K3 w - - 0 1', 'd4')).toBe(8);
  });
  it('la oposición es de quien no debe mover', () => {
    expect(oposicion('8/8/4k3/8/4K3/8/8/8 b - - 0 1')).toBe('w');
    expect(oposicion('8/8/4k3/8/4K3/8/8/8 w - - 0 1')).toBe('b');
    expect(oposicion('8/4k3/8/8/4K3/8/8/8 w - - 0 1')).toBeNull();
    expect(oposicion('4k3/8/8/8/4K3/8/8/8 b - - 0 1')).toBe('w'); // a distancia: tres casillas en medio
  });
});

describe('rey y peón contra rey', () => {
  it('conoce los finales básicos', () => {
    expect(faltanParaCoronar('4k3/8/4K3/4P3/8/8/8/8 w - - 0 1')).toBeGreaterThan(0);
    expect(faltanParaCoronar('4k3/8/4K3/4P3/8/8/8/8 b - - 0 1')).toBeGreaterThan(0);
    expect(faltanParaCoronar('8/8/4k3/8/4K3/4P3/8/8 w - - 0 1')).toBe(0); // las negras tienen la oposición
    expect(faltanParaCoronar('k7/8/1K6/P7/8/8/8/8 w - - 0 1')).toBe(0); // peón de la orilla
    expect(faltanParaCoronar('4k3/8/8/8/8/8/3PP3/4K3 w - - 0 1')).toBeNull(); // no es este final
  });
  it('vale lo mismo con los colores cambiados', () => {
    expect(faltanParaCoronar('8/8/8/8/4p3/4k3/8/4K3 b - - 0 1')).toBe(faltanParaCoronar('4k3/8/4K3/4P3/8/8/8/8 w - - 0 1'));
  });
  it('jugar bien siempre corona en lo prometido, y la defensa correcta siempre hace tablas', () => {
    const g = abrir('4k3/8/8/8/4K3/8/4P3/8 w - - 0 1');
    for (let quedan = faltanParaCoronar(g.fen())!; quedan > 0; quedan--) {
      expect(faltanParaCoronar(g.fen())).toBe(quedan);
      g.move(quedan % 2 ? mejorPeon(g.fen())! : defensaPeon(g.fen())!);
    }
    expect(g.history().at(-1)).toMatch(/=Q/);
    const t = abrir('8/4k3/4P3/4K3/8/8/8/8 b - - 0 1');
    for (let n = 0; n < 12 && !t.isGameOver(); n++) {
      const j = t.turn() === 'b' ? defensaPeon(t.fen()) : intentoPeon(t.fen());
      if (!j) break;
      t.move(j);
      expect(faltanParaCoronar(t.fen()) ?? 0).toBe(0);
    }
  });
  it('corona torre cuando la dama ahoga', () => {
    expect(mejorPeon('8/k1P5/2K5/8/8/8/8/8 w - - 0 1')).toEqual({ from: 'c7', to: 'c8', promotion: 'r' });
    expect(mejorPeon('8/4P1k1/8/3K4/8/8/8/8 w - - 0 1')).toEqual({ from: 'e7', to: 'e8', promotion: 'q' });
  });
  it('conoce las casillas clave de un peón', () => {
    expect(casillasClave('e4')).toEqual(['d6', 'e6', 'f6']);
    expect(casillasClave('b4')).toEqual(['a6', 'b6', 'c6']);
  });
});

describe('practicar un final de peón', () => {
  const pos = (fen: string): Posicion => ({ id: 'p', tipo: 'legal', fen, fuente: { tipo: 'construida' } });
  const ej = (tope: number, meta: 'coronar' | 'tablas'): Ejercicio => ({ id: 't', tema: 'x', posicion: 'p', enunciado: '', objetivo: { tipo: 'tecnica', tope, meta }, pistas: ['a', 'b'], exito: 'Listo.' });
  const jugar = (e: Ejercicio, p: Posicion, run: PasoRun, uci: string) => avanzarPaso(e, p, run, { tipo: 'mover', jugada: deUci(uci) });
  it('una jugada que regala la victoria se refuta en el momento', () => {
    const p = pos('4k3/8/4K3/4P3/8/8/8/8 w - - 0 1');
    const r = jugar(ej(6, 'coronar'), p, iniciarPaso(p), 'e6d5');
    expect(r).toMatchObject({ estado: 'refutado', errores: 1 });
    expect(r.retro!.texto).toMatch(/la victoria se escapa/);
  });
  it('ahogar y coronar una pieza que no alcanza no cuentan como ganar', () => {
    const a = pos('4k3/4P3/8/3K4/8/8/8/8 w - - 0 1');
    expect(jugar(ej(3, 'coronar'), a, iniciarPaso(a), 'd5e6').retro!.texto).toMatch(/Ahogado/);
    const b = pos('8/4P1k1/8/3K4/8/8/8/8 w - - 0 1');
    expect(jugar(ej(3, 'coronar'), b, iniciarPaso(b), 'e7e8n').retro!.texto).toMatch(/no alcanzan para dar mate/);
    expect(jugar(ej(3, 'coronar'), b, iniciarPaso(b), 'e7e8q').estado).toBe('resuelto');
  });
  it('defender: solo la jugada que hace tablas sigue adelante', () => {
    const p = pos('8/4k3/4P3/4K3/8/8/8/8 b - - 0 1');
    expect(jugar(ej(4, 'tablas'), p, iniciarPaso(p), 'e7d8').retro!.texto).toMatch(/llega a coronar/);
    let run = iniciarPaso(p);
    for (let n = 0; n < 6 && run.estado === 'activo'; n++) run = avanzarPaso(ej(4, 'tablas'), p, run, { tipo: 'mover', jugada: siguienteJugada(ej(4, 'tablas'), p, run)! });
    expect(run).toMatchObject({ estado: 'resuelto', errores: 0 });
  });
});

describe('metas de estrategia', () => {
  const cumple = (meta: MetaPlan, fen: string, san: string) => {
    const m = abrir(fen).moves({ verbose: true }).find((x) => x.san === san)!;
    return cumpleMeta(meta, fen, m);
  };
  it('una ruptura ataca a un peón, y si se pide uno concreto, a ese', () => {
    const fen = '4k3/8/2p2p2/8/1P2P3/8/8/4K3 w - - 0 1';
    expect(cumple({ tipo: 'ruptura' }, fen, 'b5')).toBe(true);
    expect(cumple({ tipo: 'ruptura' }, fen, 'e5')).toBe(true);
    expect(cumple({ tipo: 'ruptura', contra: 'c6' }, fen, 'e5')).toBe(false);
    expect(cumple({ tipo: 'ruptura', contra: 'c6' }, fen, 'b5')).toBe(true);
  });
  it('columna abierta, séptima fila, bloqueo y peón pasado', () => {
    const fen = '4k3/pp4pp/8/8/3p4/8/PP2N1PP/3RK3 w - - 0 1';
    expect(cumple({ tipo: 'columna-abierta' }, fen, 'Rc1')).toBe(true);
    expect(cumple({ tipo: 'columna-abierta' }, fen, 'Rd2')).toBe(false);
    expect(cumple({ tipo: 'bloqueo' }, fen, 'Rd3')).toBe(true);
    expect(cumple({ tipo: 'septima' }, '4k3/pp4pp/8/8/8/8/PP4PP/2R1K3 w - - 0 1', 'Rc7')).toBe(true);
    expect(cumple({ tipo: 'crear-pasado' }, '4k3/1p6/8/2P5/2P5/8/8/4K3 w - - 0 1', 'c6')).toBe(false);
    expect(cumple({ tipo: 'crear-pasado' }, '4k3/8/1p6/2P5/8/8/8/4K3 w - - 0 1', 'cxb6')).toBe(true);
  });
});

describe('líneas de apertura y partidas modelo', () => {
  /** Recorre una lección o una partida como lo haría alguien que sabe la respuesta. */
  const recorrer = (x: CtxLeccion) => {
    let run = iniciarLeccion(x);
    for (const p of x.leccion.pasos) {
      const ej = ejercicioDe(p);
      if (ej) for (let n = 0; n < 40 && run.paso.estado === 'activo'; n++) run = avanzarLeccion(x, run, { tipo: 'mover', jugada: siguienteJugada(ej, x.posiciones.get(ej.posicion)!, run.paso)! });
      expect(run.paso.estado, `${x.leccion.id}/${p.id}`).toBe('resuelto');
      if (p.tipo !== 'conclusion') run = avanzarLeccion(x, run, { tipo: 'siguiente' });
    }
    return run;
  };
  it('las 10 partidas se recorren enteras y se retoman a mitad de una jugada', () => {
    expect(c.partidas).toHaveLength(10);
    expect(c.partidas.filter((p) => /Menchik|Gaprindashvili|Polgár/.test(p.blancas))).toHaveLength(3);
    for (const p of c.partidas) {
      const { leccion, posiciones } = comoLeccion(p);
      const x: CtxLeccion = { leccion, posiciones, version: '1' };
      expect(Object.values(recorrer(x).resultados).every((r) => r.errores === 0)).toBe(true);
      const medio = avanzarLeccion(x, iniciarLeccion(x), { tipo: 'siguiente' });
      expect(retomarLeccion(x, JSON.parse(JSON.stringify(medio)))).toEqual(medio);
    }
  });
  it('otra jugada buena no cuenta como error; una mala, sí', () => {
    for (const p of c.partidas) {
      const { leccion, posiciones } = comoLeccion(p);
      for (const paso of leccion.pasos) {
        const ej = ejercicioDe(paso);
        if (ej?.objetivo.tipo !== 'partida' || !ej.objetivo.tambien.length) continue;
        const pos = posiciones.get(ej.posicion)!;
        const run = iniciarPaso(pos);
        const m = abrir(run.fen).move(ej.objetivo.tambien[0]!);
        const r = avanzarPaso(ej, pos, run, { tipo: 'mover', jugada: deUci(m.lan) });
        expect(r).toMatchObject({ estado: 'activo', errores: 0, fen: run.fen });
        expect(r.retro!.texto).toMatch(/también es buena/);
      }
    }
  });
  it('en una apertura, una variante válida avisa sin contar error', () => {
    const ejs = c.lecciones.flatMap((l) => l.pasos.flatMap((p) => ejercicioDe(p) ?? []));
    const ej = ejs.find((e) => e.objetivo.tipo === 'linea' && e.objetivo.apertura && e.objetivo.tambien?.[0]?.length)!;
    const o = ej.objetivo as Extract<Objetivo, { tipo: 'linea' }>;
    const pos = c.posiciones.get(ej.posicion)!;
    const run = iniciarPaso(pos);
    const r = avanzarPaso(ej, pos, run, { tipo: 'mover', jugada: deUci(abrir(run.fen).move(o.tambien![0]![0]!).lan) });
    expect(r).toMatchObject({ estado: 'activo', errores: 0 });
    expect(r.retro!.texto).toMatch(/seguimos la línea principal/);
  });
  it('escribe el tramo entre dos paradas con su numeración', () => {
    const js = reproducir({ jugadas: 'e4 e5 Nf3 Nc6' });
    expect(tramo(js, 1, 3)).toBe('1. {m:e4} {m:e5} 2. {m:Nf3}');
    expect(tramo(js, 2, 4)).toBe('1… {m:e5} 2. {m:Nf3} {m:Nc6}');
    expect(() => reproducir({ jugadas: 'e4 e5 Ke3' })).toThrow();
  });
});

describe('el validador detiene el build si…', () => {
  const plano = async (fen: string) => abrir(fen).moves({ verbose: true }).map((m) => ({ uci: m.lan, valor: 0 }));
  const conPartida = async (cambiar: (p: Partida) => void) => {
    const x = structuredClone({ ...c, lecciones: [], examenes: [], tactica: [], glosario: [], aperturas: [], posiciones: new Map(), respuestas: {}, partidas: [c.partidas[0]!] });
    cambiar(x.partidas[0]!);
    return (await validar(x, plano)).errores.join('\n');
  };
  it('una partida tiene una jugada ilegal', async () =>
    expect(await conPartida((p) => { p.jugadas = p.jugadas.replace('Nf6', 'Nf5'); })).toMatch(/partida reti: jugada ilegal/));
  it('una partida no se comenta hasta el final', async () =>
    expect(await conPartida((p) => { p.paradas.pop(); })).toMatch(/la última parada debe llegar al final/));
  const conLeccion = async (id: string, cambiar: (es: Ejercicio[]) => void) => {
    const l = structuredClone(c.lecciones.find((x) => x.id === id)!);
    cambiar(l.pasos.flatMap((p) => ejercicioDe(p) ?? []));
    const usadas = new Set(JSON.stringify(l).match(/"posicion":"[^"]+"/g)!.map((u) => u.slice(12, -1)));
    const x: Contenido = { ...c, lecciones: [l], examenes: [], tactica: [], glosario: [], partidas: [], respuestas: {}, posiciones: new Map([...c.posiciones].filter(([k]) => usadas.has(k))) };
    return (await validar(x, plano)).errores.join('\n');
  };
  it('una línea de apertura no llega a la posición del catálogo', async () =>
    expect(await conLeccion('3-01-italiana', (es) => { const o = es.map((e) => e.objetivo).find((y) => y.tipo === 'linea' && y.apertura) as Extract<Objetivo, { tipo: 'linea' }>; o.jugadas = o.jugadas.slice(0, -2); })).toMatch(/no llega a la posición del catálogo/));
  it('un final de peón promete lo que no es', async () => {
    expect(await conLeccion('5-04-rey-y-peon', (es) => { const o = es.map((e) => e.objetivo).find((y) => y.tipo === 'opcion')!; if (o.tipo === 'opcion') o.correcta = 1 - o.correcta; })).toMatch(/las reglas dan "tablas"/);
    expect(await conLeccion('5-04-rey-y-peon', (es) => { const o = es.map((e) => e.objetivo).find((y) => y.tipo === 'tecnica')!; if (o.tipo === 'tecnica') o.tope = 2; })).toMatch(/permite 2|en 2/);
  });
  it('unas casillas clave están mal', async () =>
    expect(await conLeccion('5-03-casillas-clave', (es) => { const o = es.map((e) => e.objetivo).find((y) => y.tipo === 'casillas')!; if (o.tipo === 'casillas') o.correctas.pop(); })).toMatch(/las reglas dan d6 e6 f6/));
});

describe('lectura de Stockfish', () => {
  const l = (d: number, n: number, k: number, cp: number, uci: string) => `info depth ${d} seldepth 9 multipv ${k} score cp ${cp} nodes ${n} nps 1 time 1 pv ${uci} e7e5`;
  it('descarta la lista mezclada que Stockfish imprime al llegar al límite', () => {
    const x = crearLector(1000);
    [l(10, 500, 1, 30, 'e2e4'), l(10, 600, 2, 20, 'd2d4'), l(10, 700, 3, 10, 'c2c4')].forEach(x.linea);
    // A medias: la primera jugada ya es de la vuelta 11 y las demás, de la 10, con un valor truncado.
    [l(11, 1000, 1, 35, 'e2e4'), l(10, 1000, 2, -400, 'd2d4'), l(10, 1000, 3, 10, 'c2c4')].forEach(x.linea);
    expect(x.fin().map((y) => [y.uci, y.valor])).toEqual([['e2e4', 30], ['d2d4', 20], ['c2c4', 10]]);
  });
  it('un mate cercano vale más que uno lejano, y los dos más que cualquier ventaja', () => {
    const x = crearLector(1000);
    ['mate 3', 'mate 1', 'cp 900', 'mate -2'].forEach((s, i) => x.linea(`info depth 5 seldepth 9 multipv ${i + 1} score ${s} nodes 100 nps 1 time 1 pv a${i + 1}a${i + 2}`));
    expect(x.fin().map((y) => y.valor)).toEqual([99_999, 99_997, 900, -99_998]);
  });
});

import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { leerContenido } from '../scripts/validar/leer.ts';
import { validar } from '../scripts/validar/reglas.ts';
import { abrir } from '../src/domain/board.ts';
import type { Contenido, Ejercicio, Leccion } from '../src/domain/schema.ts';

/** Las pruebas rompen un nivel a la vez. El contenido completo lo revisa `npm run validate:content`, antes de cada build. */
let base: Contenido;
let todo: Contenido;
beforeAll(() => {
  todo = leerContenido(join(import.meta.dirname, '..', 'content')).contenido;
  base = soloNivel(0);
});
function soloNivel(n: number, lecciones?: string[]): Contenido {
  const c = structuredClone(todo);
  c.lecciones = c.lecciones.filter((l) => l.nivel === n && (!lecciones || lecciones.includes(l.id)));
  c.examenes = lecciones ? [] : c.examenes.filter((x) => x.nivel === n);
  const usadas = new Set(JSON.stringify([c.lecciones, c.examenes]).match(/"posicion":"[^"]+"/g)!.map((u) => u.slice(12, -1)));
  c.posiciones = new Map([...c.posiciones].filter(([id]) => usadas.has(id)));
  c.glosario = c.glosario.filter((t) => c.lecciones.some((l) => l.id === t.leccion));
  c.respuestas = n === 0 ? {} : Object.fromEntries(Object.entries(c.respuestas).filter(([id]) => usadas.has(id)));
  c.tactica = [];
  c.partidas = [];
  c.aperturas = [];
  return c;
}

/** Motor simulado: prefiere la coronación en torre de cada posición por `ventaja` centipeones. */
const simulado = (ventaja: number) => async (fen: string) =>
  [{ uci: fen.startsWith('8/1P6') ? 'b7b8r' : 'f7f8r', valor: ventaja }, { uci: 'a1a2', valor: 0 }];
const motor = simulado(9000);
const errores = async (cambiar: (c: Contenido) => void, analizar = motor) => {
  const c = structuredClone(base);
  cambiar(c);
  return (await validar(c, analizar)).errores.join('\n');
};
const leccion = (c: Contenido, id: string): Leccion => c.lecciones.find((l) => l.id === id)!;
const primer = (l: Leccion, tipo: Ejercicio['objetivo']['tipo']): Ejercicio =>
  l.pasos.flatMap((p) => (p.tipo === 'practica' || p.tipo === 'ejercicio' ? [p.ejercicio] : [])).find((e) => e.objetivo.tipo === tipo)!;

describe('el contenido real', () => {
  it('el Nivel 0 pasa todas las reglas', async () => expect(await errores(() => {})).toBe(''));
});

describe('el validador detiene el build si…', () => {
  it('un FEN es ilegal', async () => {
    const e = await errores((c) => { c.posiciones.get('jaque-torre')!.fen = '4k3/8/8/8/8/8/8/4R1K1 w - - 0 1'; });
    expect(e).toMatch(/jaque-torre: el rey del bando que no mueve está en jaque/);
  });
  it('una línea tiene una jugada ilegal', async () => {
    const e = await errores((c) => { c.posiciones.get('al-paso-e5')!.previa = 'd7d4'; });
    expect(e).toMatch(/jugada previa ilegal d7d4/);
  });
  it('un "mate en 1" no es mate', async () => {
    const e = await errores((c) => {
      const o = primer(leccion(c, '0-10-mate'), 'mate').objetivo;
      if (o.tipo === 'mate') o.soluciones = ['Rd1'];
    });
    expect(e).toMatch(/soluciones Rd1; las reglas dan Rd8#/);
  });
  it('Stockfish no prefiere claramente la solución', async () => {
    const e = await errores(() => {}, simulado(40));
    expect(e).toMatch(/no prefiere claramente b8=R: ventaja 40/);
  });
  it('una apertura no llega a su FEN', async () => {
    const e = await errores((c) => {
      const f = c.posiciones.get('italiana')!.fuente;
      if (f.tipo === 'apertura') f.pgn = '1. e4 e5 2. Nf3 Nc6 3. Bb5 Bc5';
    });
    expect(e).toMatch(/italiana: el PGN de la apertura llega a otra posición/);
  });
  it('la lista de casillas no coincide con las reglas', async () => {
    const e = await errores((c) => {
      const o = primer(leccion(c, '0-02-torre'), 'casillas').objetivo;
      if (o.tipo === 'casillas') o.correctas.pop();
    });
    expect(e).toMatch(/las reglas dan a2 b1 b3 c2/);
  });
  it('una respuesta de opción es falsa', async () => {
    const e = await errores((c) => {
      const o = primer(leccion(c, '0-11-ahogado'), 'opcion').objetivo;
      if (o.tipo === 'opcion') o.correcta = 0;
    });
    expect(e).toMatch(/marca como correcta "mate"; las reglas dan "ahogado"/);
  });
  it('una pantalla supera 60 palabras', async () => {
    const e = await errores((c) => {
      const p = leccion(c, '0-03-alfil').pasos[0]!;
      if (p.tipo === 'practica') p.texto = 'palabra '.repeat(61);
    });
    expect(e).toMatch(/palabras en pantalla \(máximo 60\)/);
  });
  it('una jugada aparece sin la marca de notación', async () => {
    const e = await errores((c) => {
      const p = leccion(c, '0-03-alfil').pasos[0]!;
      if (p.tipo === 'practica') p.texto = 'Mueve Af4 ahora.';
    });
    expect(e).toMatch(/"Af4" debe ir como \{m:…\}/);
  });
  it('un término se usa antes de definirse', async () => {
    const e = await errores((c) => {
      const p = leccion(c, '0-01-tablero').pasos[0]!;
      if (p.tipo === 'practica') p.texto = 'Cuidado con el ahogado.';
    });
    expect(e).toMatch(/primer uso de "Ahogado" sin su definición/);
  });
  it('el examen repite una posición de las lecciones', async () => {
    const e = await errores((c) => { c.examenes[0]!.secciones[5]!.ejercicios[0]!.posicion = 'mate-1jlwh'; });
    expect(e).toMatch(/la posición ya se vio en una lección/);
  });
});

describe('niveles 1 y 2: el validador detiene el build si…', () => {
  /** Rompe una lección y la valida sola. Sin Stockfish: los avisos que dependen de él se ignoran. */
  const roto = async (id: string, cambiar: (e: Ejercicio[], c: Contenido) => void) => {
    const c = soloNivel(Number(id[0]), [id]);
    cambiar(c.lecciones[0]!.pasos.flatMap((p) => (p.tipo === 'practica' || p.tipo === 'ejercicio' ? [p.ejercicio] : [])), c);
    return (await validar(c, async (fen) => abrir(fen).moves({ verbose: true }).map((m) => ({ uci: m.lan, valor: 0 })))).errores.join('\n');
  };
  const objetivo = <T extends Ejercicio['objetivo']['tipo']>(es: Ejercicio[], tipo: T) =>
    es.map((e) => e.objetivo).find((o): o is Extract<Ejercicio['objetivo'], { tipo: T }> => o.tipo === tipo)!;

  it('un "mate en 2" no lo es', async () =>
    expect(await roto('2-11-mate-2', (es) => { const o = objetivo(es, 'linea'); o.jugadas = o.jugadas.slice(0, 1); })).toMatch(/dice mate en 2, pero la línea tiene 1 jugadas/));
  it('una línea tiene una jugada ilegal', async () =>
    expect(await roto('2-05-enfilada', (es) => { objetivo(es, 'linea').jugadas[0] = 'a1a8'; })).toMatch(/jugada ilegal a1a8/));
  it('un final pide menos jugadas de las que hacen falta', async () =>
    expect(await roto('1-11-torre-rey', (es) => { const os = es.map((e) => e.objetivo).filter((o) => o.tipo === 'tecnica'); os.at(-1)!.tope = 3; })).toMatch(/el mate más corto es en \d+, pero permite 3/));
  it('una solución calculada no coincide', async () =>
    expect(await roto('1-03-salvar', (es) => { objetivo(es, 'a-salvo').soluciones.pop(); })).toMatch(/las reglas dan/));
  it('un texto nombra una pieza que no está ahí', async () =>
    expect(await roto('1-02-colgadas', (es) => { es[0]!.exito = 'La torre de h7 no tenía defensa.'; })).toMatch(/dice "torre de h7", pero no hay esa pieza ahí/));
  it('un problema del entrenador no es legal, se repite o ya salió en una lección', async () => {
    const [p] = todo.tactica;
    const enLeccion = [...todo.posiciones.values()].find((x) => x.fuente.tipo === 'lichess')!;
    const e = await roto('2-10-pasillo', (_es, c) => {
      const usada = [...c.posiciones.values()].find((x) => x.fuente.tipo === 'lichess') ?? enLeccion;
      c.tactica = [{ ...p!, id: 'malo1', jugadas: `${p!.jugadas.split(' ')[0]} a1a1` }, p!, p!, { ...p!, id: (usada.fuente as { id: string }).id }];
    });
    expect(e).toMatch(/malo1: jugada ilegal/);
    expect(e).toMatch(new RegExp(`${p!.id}: repetido`));
    expect(e).toMatch(/ya se usa en una lección o en un examen/);
  });
});

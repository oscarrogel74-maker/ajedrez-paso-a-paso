import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { conceptos, lecciones } from '../src/content/index.ts';
import type { Juego } from '../src/data/types.ts';
import { abrir, deUci, INICIAL, intentar } from '../src/domain/board.ts';
import { agrupar, pendiente, recomendar, reunir } from '../src/domain/diario.ts';
import { avanzarJuego, contarFin, pasosDe, tableroDe, tocaMaquina, type AccionJuego, type JugarRun } from '../src/domain/juego.ts';
import { elegirJugada, NIVELES_MAQUINA, pedidoDe } from '../src/domain/maquina.ts';
import { avisar, completar, diaDe, hecha, META, planDe, siguienteParte, sumar } from '../src/domain/plan.ts';
import { ataqueDoble, avanzarRevision, elegirMomentos, esperanza, explicar, iniciarRevision, lineaTexto, siguienteTarea, sospechosas, valorFinal, type Valor } from '../src/domain/revision.ts';
import { conversar, MATE, type Linea } from '../src/domain/uci.ts';

const lin = (uci: string, valor: number): Linea => ({ uci, valor });
const jugar = (acciones: AccionJuego[], inicio: JugarRun = { juego: null }) => acciones.reduce(avanzarJuego, inicio);
const nueva = (color: 'w' | 'b' = 'w'): AccionJuego => ({ tipo: 'empezar', id: 'x', nivel: 1, color, inicio: 1 });
const mia = (u: string, chequeo = false): AccionJuego => ({ tipo: 'mover', jugada: deUci(u), chequeo });
const suya = (jugada: string): AccionJuego => ({ tipo: 'maquina', jugada });

describe('conversación con Stockfish', () => {
  it('atiende los pedidos de uno en uno y solo cambia las opciones que hacen falta', async () => {
    const dicho: string[] = [];
    const { pedir, recibir } = conversar((l) => {
      dicho.push(l);
      // El motor siempre responde después, nunca dentro del mismo envío.
      queueMicrotask(() => {
        if (l === 'uci') recibir('uciok');
        if (l === 'isready') recibir('readyok');
        if (!l.startsWith('go')) return;
        recibir('info depth 3 seldepth 3 multipv 1 score cp 20 nodes 50 nps 1 time 1 pv e2e4 e7e5');
        recibir('bestmove e2e4');
      });
    });
    const [a, b] = await Promise.all([pedir({ fen: INICIAL, nodos: 100, elo: 1850 }), pedir({ fen: INICIAL, nodos: 200, lineas: 3 })]);
    expect(a).toMatchObject({ mejor: 'e2e4', lineas: [{ uci: 'e2e4', valor: 20, pv: ['e2e4', 'e7e5'] }] });
    expect(b.mejor).toBe('e2e4');
    expect(dicho.filter((l) => l.startsWith('go'))).toEqual(['go nodes 100', 'go nodes 200']);
    expect(dicho.join('\n')).toMatch(/UCI_Elo value 1850[\s\S]*go nodes 100[\s\S]*UCI_LimitStrength value false[\s\S]*go nodes 200/);
  });
});

describe('niveles de la máquina', () => {
  const lineas = [lin('a2a3', 50), lin('b2b3', 40), lin('c2c3', -200), lin('d2d3', -MATE + 2)];
  it('un descuido pierde material, pero nunca elige la jugada que recibe mate', () => {
    const vistos = new Set<string>();
    for (let i = 0; i < 100; i++) vistos.add(elegirJugada({ ...NIVELES_MAQUINA[0]!, descuido: 1 }, { lineas, mejor: 'a2a3' }, () => i / 100)!);
    expect([...vistos]).toEqual(['c2c3']);
  });
  it('sin descuido se queda cerca de la mejor', () => {
    const vistos = new Set<string>();
    for (let i = 0; i < 100; i++) vistos.add(elegirJugada({ ...NIVELES_MAQUINA[2]!, descuido: 0 }, { lineas, mejor: 'a2a3' }, () => i / 100)!);
    expect([...vistos].sort()).toEqual(['a2a3', 'b2b3']);
  });
  it('si no hay ningún descuido razonable, juega bien', () =>
    expect(elegirJugada({ ...NIVELES_MAQUINA[0]!, descuido: 1 }, { lineas: [lin('a2a3', 10)], mejor: 'a2a3' }, () => 0)).toBe('a2a3'));
  it('los dos niveles altos usan el limitador de Stockfish; los demás, todas las jugadas legales', () => {
    expect(NIVELES_MAQUINA.map((n) => pedidoDe(n, INICIAL).elo !== undefined)).toEqual([false, false, false, false, true, true]);
    expect(NIVELES_MAQUINA.map((n) => n.descuido)).toEqual([...NIVELES_MAQUINA.map((n) => n.descuido)].sort((a, b) => b - a));
  });
});

describe('partida contra la máquina', () => {
  it('con el chequeo, la jugada espera confirmación y se puede cambiar', () => {
    const a = jugar([nueva(), mia('e2e4', true)]);
    expect(a.juego).toMatchObject({ propuesta: 'e2e4', jugadas: [] });
    expect(jugar([mia('d2d4', true)], a)).toBe(a);
    expect(jugar([{ tipo: 'cambiar' }], a).juego).toMatchObject({ propuesta: null, jugadas: [] });
    expect(jugar([{ tipo: 'confirmar' }], a).juego).toMatchObject({ propuesta: null, jugadas: ['e2e4'] });
  });
  it('una jugada ilegal se explica y no cambia la partida', () => {
    const a = jugar([nueva(), mia('e2e5')]).juego!;
    expect(a.jugadas).toEqual([]);
    expect(a.retro?.texto).toBeTruthy();
  });
  it('cada bando mueve solo en su turno', () => {
    const negras = jugar([nueva('b')]);
    expect(tocaMaquina(negras.juego!)).toBe(true);
    expect(jugar([mia('e2e4')], negras)).toBe(negras);
    expect(jugar([suya('e2e4'), suya('d2d4'), mia('e7e5')], negras).juego!.jugadas).toEqual(['e2e4', 'e7e5']);
  });
  it('empezar no borra una partida a medias, y cerrar solo vale al terminar', () => {
    const a = jugar([nueva(), mia('e2e4')]);
    expect(jugar([nueva()], a)).toBe(a);
    expect(jugar([{ tipo: 'cerrar' }], a)).toBe(a);
    const fin = jugar([{ tipo: 'rendirse' }], a);
    expect(fin.juego!.fin).toEqual({ resultado: 'pierde', motivo: 'rendicion' });
    expect(jugar([{ tipo: 'cerrar' }], fin)).toEqual({ juego: null });
  });
  it('reconoce mate, ahogado y triple repetición', () => {
    const mate = jugar([nueva('b'), suya('f2f3'), mia('e7e5'), suya('g2g4'), mia('d8h4')]).juego!;
    expect(contarFin(mate.fin!)).toEqual({ titulo: 'Ganaste', detalle: 'Diste jaque mate.' });
    // Ahogado de Sam Loyd en diez jugadas: chess.js comprueba que cada una es legal y que termina en ahogado.
    const loyd = 'e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6'.split(' ');
    const ahogado = jugar([nueva(), ...loyd.map((u, i) => (i % 2 ? suya(u) : mia(u)))]).juego!;
    expect(ahogado.fin).toEqual({ resultado: 'tablas', motivo: 'ahogado' });
    const ida = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    const rep = jugar([nueva(), ...[...ida, ...ida].map((u, i) => (i % 2 ? suya(u) : mia(u)))]).juego!;
    expect(rep.fin).toEqual({ resultado: 'tablas', motivo: 'repeticion' });
  });
  it('el estado es JSON: guardar y recuperar no cambia nada', () => {
    const a = jugar([nueva(), mia('e2e4'), suya('e7e5'), mia('g1f3', true)]);
    expect(JSON.parse(JSON.stringify(a))).toEqual(a);
  });
});

/** Partidas cortas y su análisis real, para que las causas se prueben con lo que dice Stockfish y no con líneas supuestas. */
describe.skipIf(!existsSync('node_modules/stockfish/bin/stockfish-19-lite-single.js'))('revisión con Stockfish', () => {
  let motor: import('../scripts/torneo/proceso.ts').Proceso;
  beforeAll(async () => { motor = (await import('../scripts/torneo/proceso.ts')).abrirMotor(); });
  afterAll(() => motor.cerrar());
  const valor = async (fen: string, nodos = 100_000): Promise<Valor> => {
    const f = valorFinal(fen);
    if (f) return f;
    const l = (await motor.pedir({ fen, nodos })).lineas[0]!;
    return { valor: l.valor, pv: l.pv ?? [l.uci] };
  };
  const causa = async (fen: string, uci: string) => {
    const m = intentar(abrir(fen), deUci(uci))!;
    return explicar(m, await valor(m.before), await valor(m.after));
  };
  const tras = (...js: string[]) => tableroDe(js).fen();

  it('mate en una que no se dio', async () =>
    expect(await causa(tras('e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6'), 'h5h3')).toMatchObject({ tipo: 'mate-perdido', tema: 'mate-1', texto: expect.stringContaining('{m:Qxf7#}') }));
  it('permitir mate en una', async () =>
    expect(await causa(tras('f2f3', 'e7e5'), 'g2g4')).toMatchObject({ tipo: 'permite-mate', tema: 'mate-1' }));
  it('dejar la dama donde la capturan', async () =>
    expect(await causa(tras('e2e4', 'e7e5', 'd1h5', 'b8c6'), 'h5e5')).toMatchObject({ tipo: 'colgada', tema: 'segura' }));
  it('no salvar una pieza que ya estaba en peligro', async () => {
    const c = await causa(tras('e2e4', 'e7e5', 'g1f3', 'd7d6', 'f1c4', 'h7h6', 'b1c3', 'b7b5'), 'a2a3');
    expect(c).toMatchObject({ tipo: 'colgada', tema: 'salvar' });
    expect(c.texto).toContain('ya estaba en peligro');
  });
  it('pasar por alto una pieza sin defensa', async () =>
    expect(await causa(tras('e2e4', 'g8f6', 'b1c3', 'f6e4'), 'a2a3')).toMatchObject({ tipo: 'gratis', tema: 'colgadas', texto: '{m:Nxe4} ganaba el caballo de e4, que estaba sin defensa.' }));
  it('una jugada floja sin causa comprobable no recibe un motivo inventado', async () => {
    const c = await causa(tras('e2e4', 'e7e5'), 'e1e2');
    expect(c).toMatchObject({ tipo: 'sin-causa', tema: null });
    expect(c.texto).toContain('no puede comprobar un motivo');
  });
  it('un ataque doble exige que después se capture una de las piezas', async () => {
    // Tenedor de caballo en c7: ataca al rey y a la torre.
    const fen = 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1';
    const m = intentar(abrir(fen), deUci('d5c7'))!;
    expect(ataqueDoble(m, (await valor(fen)).pv)).toEqual(['e8', 'a8']);
    expect(ataqueDoble(m, ['d5c7', 'e8d7', 'c7b5'])).toBeNull();
    const c = await causa(fen, 'd5f4');
    expect(c).toMatchObject({ tipo: 'doble-perdido', tema: 'doble-caballo', texto: 'Había un ataque doble: {m:Nc7+} atacaba al rey y a la torre de a8.' });
  });
  it('revisa una partida completa por partes y se puede interrumpir en cualquier punto', async () => {
    const jugadas = 'e2e4 e7e5 d1h5 b8c6 h5e5 c6e5 f1c4 d8g5 g1f3 g5g2 h1g1 g2f3'.split(' ');
    let r = iniciarRevision('x');
    let pasos = 0;
    let avance = 0;
    for (let t = siguienteTarea(r, jugadas, 'w'); t; t = siguienteTarea(r, jugadas, 'w')) {
      expect(t.avance).toBeGreaterThanOrEqual(avance);
      avance = t.avance;
      r = JSON.parse(JSON.stringify(avanzarRevision(r, t.accion(await valor(t.fen, 30_000)))));
      pasos++;
    }
    expect(r.valores).toHaveLength(jugadas.length + 1);
    expect(pasos).toBe(r.valores.length + 2 * sospechosas(jugadas, 'w', r.valores).length);
    const ms = elegirMomentos(r, jugadas);
    expect(ms.length).toBeGreaterThan(0);
    expect(ms.length).toBeLessThanOrEqual(3);
    expect(ms.map((m) => m.i)).toEqual([...ms.map((m) => m.i)].sort((a, b) => a - b));
    expect(ms[0]).toMatchObject({ i: 4, san: 'Qxe5+', tipo: 'colgada' });
    for (const m of ms) for (const l of [m.mala, m.buena]) expect(lineaTexto(m.fen, l).match(/\{m:/g)?.length).toBe(l.length);
  }, 30_000);
});

describe('piezas de la revisión', () => {
  it('perder un peón pesa menos cuando la partida ya está ganada', () => {
    expect(esperanza(0)).toBe(0.5);
    expect(esperanza(0) - esperanza(-100)).toBeGreaterThan(esperanza(900) - esperanza(800));
    expect([esperanza(MATE - 2), esperanza(-MATE + 2)]).toEqual([1, 0]);
  });
  it('numera las líneas desde cualquier posición', () => {
    expect(lineaTexto(INICIAL, ['e2e4', 'e7e5', 'g1f3'])).toBe('1. {m:e4} {m:e5} 2. {m:Nf3}');
    expect(lineaTexto(tableroDe(['e2e4']).fen(), ['e7e5', 'g1f3'])).toBe('1… {m:e5} 2. {m:Nf3}');
  });
  it('una partida sin errores no inventa momentos', () => {
    const jugadas = ['e2e4', 'e7e5'];
    const r = { ...iniciarRevision('x'), valores: [30, -30, 30].map((valor) => ({ valor, pv: [] })) };
    expect(siguienteTarea(r, jugadas, 'w')).toBeNull();
    expect(elegirMomentos(r, jugadas)).toEqual([]);
  });
  it('en una partida ya decidida solo cuentan los errores que se pueden explicar', () => {
    // 1.e4 Nf6 2.Nc3 Nxe4 3.a3: deja pasar un caballo, con valores de una partida perdida por otro lado.
    const jugadas = ['e2e4', 'g8f6', 'b1c3', 'f6e4', 'a2a3'];
    const con = (pv: string[], valor = -1100) => {
      const valores = [-1100, 1100, -1100, 800, valor + 300, 1100].map((x) => ({ valor: x, pv: [] as string[] }));
      const r = { ...iniciarRevision('x'), valores, detalle: { 4: [{ valor: -800, pv }, { valor: 1100, pv: ['e4c3'] }] } };
      return elegirMomentos(r, jugadas).map((m) => m.tipo);
    };
    expect(con(['c3e4'])).toEqual(['gratis']);
    expect(con(['g1f3'])).toEqual([]);
  });
  it('conserva la posición de cada jugada', () => expect(pasosDe(['e2e4'])[0]).toMatchObject({ san: 'e4', antes: INICIAL }));
});

describe('diario de errores', () => {
  const ahora = Date.UTC(2026, 11, 20);
  const dia = 86_400_000;
  const i = (tema: string, errores: number, hace: number, origen = 'leccion') => ({ tema, origen, errores, revelado: false, fecha: ahora - hace * dia });
  const ver = (intentos: ReturnType<typeof i>[], juegos: Parameters<typeof reunir>[1] = []) => agrupar(reunir(intentos, juegos), conceptos, lecciones, 'adult', ahora);
  it('agrupa por tema, une los nombres equivalentes y suma las partidas', () => {
    const g = ver([i('colgada', 1, 1, 'tactica'), i('colgadas', 2, 2), i('torre', 0, 1)], [{ fecha: ahora - dia, momentos: [{ tema: 'colgadas' }, { tema: null }] }]);
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ tema: 'colgadas', errores: 3, leccion: { id: expect.any(String) } });
  });
  it('olvida lo de hace más de un mes y no cuenta las partidas modelo', () => expect(ver([i('torre', 1, 31), i('torre', 1, 1, 'partida')])).toEqual([]));
  it('los aciertos posteriores compensan', () => {
    const [g] = ver([i('torre', 1, 5), i('torre', 0, 6), i('torre', 0, 3)]);
    expect([g!.aciertosDespues, pendiente(g!)]).toEqual([1, 0]);
  });
  it('recomienda la lección del tema más pendiente, si está abierta y no se repitió después', () => {
    const g = ver([i('colgadas', 1, 5), i('colgadas', 1, 4), i('torre', 1, 3)]);
    expect(recomendar(g, () => true, () => undefined)?.tema).toBe('colgadas');
    expect(recomendar(g, () => true, (id) => (id === g[0]!.leccion!.id ? ahora : undefined))?.tema).toBe('torre');
    expect(recomendar(g, () => false, () => undefined)).toBeNull();
  });
  it('todos los temas que la revisión y el entrenador usan existen y tienen lección', () => {
    for (const t of ['mate-1', 'mate-2', 'segura', 'salvar', 'colgadas', 'doble', 'doble-caballo'])
      expect([t, conceptos.some((c) => c.id === t), lecciones.some((l) => l.concepto === t)]).toEqual([t, true, true]);
  });
});

describe('plan diario', () => {
  const t = new Date(2026, 11, 20, 10).getTime();
  it('cada parte se cumple con cinco minutos o al acabarse', () => {
    let p = planDe(undefined, t);
    expect(siguienteParte(p)).toBe('repaso');
    p = completar(p, 'repaso');
    p = sumar(p, 'leccion', META - 1);
    expect([hecha(p, 'repaso'), hecha(p, 'leccion')]).toEqual([true, false]);
    p = sumar(p, 'leccion', 1);
    expect(siguienteParte(p)).toBe('tactica');
    expect(siguienteParte(sumar(p, 'tactica', META))).toBeNull();
    expect(avisar(avisar(p, 'leccion'), 'leccion').avisadas).toEqual(['leccion']);
  });
  it('al día siguiente empieza limpio, sin deudas', () => {
    const p = { ...sumar(planDe(undefined, t), 'repaso', META), activo: true };
    expect(planDe(p, t + 3600_000)).toBe(p);
    expect(planDe(p, t + 24 * 3600_000)).toMatchObject({ dia: diaDe(t + 24 * 3600_000), activo: false, ms: { repaso: 0 } });
  });
});

describe('datos de la fase 4', () => {
  const juego = (id: string, extra: Partial<Juego> = {}): Juego => ({ id, perfilId: '1', fecha: 1, nivel: 1, color: 'w', jugadas: ['e2e4'], fin: { resultado: 'pierde', motivo: 'rendicion' }, ...extra });
  it('actualiza una base de la versión 2 sin perder nada y completa los ajustes nuevos', async () => {
    const v2 = await openDB('ajedrez-paso-a-paso', 2, { upgrade(b) {
      b.createObjectStore('perfiles', { keyPath: 'id' });
      b.createObjectStore('avances', { keyPath: ['perfilId', 'clave'] }).createIndex('perfil', 'perfilId');
      b.createObjectStore('intentos', { keyPath: 'id' }).createIndex('perfil', 'perfilId');
      b.createObjectStore('sesiones', { keyPath: ['perfilId', 'clave'] }).createIndex('perfil', 'perfilId');
      b.createObjectStore('repasos', { keyPath: ['perfilId', 'clave'] }).createIndex('perfil', 'perfilId');
      b.createObjectStore('meta');
    } });
    await v2.put('perfiles', { id: '1', nombre: 'Uno', avatar: { pieza: 'wN', color: 1 }, audience: 'adult', creado: 1, ajustes: { tema: 'oscuro', texto: 'normal', narracion: false, minutos: 10, notacion: 'en' } });
    await v2.put('avances', { perfilId: '1', clave: 'leccion:a', veces: 1, mejor: 1, aprobado: true, fecha: 1 });
    v2.close();
    const d = await import('../src/data/db.ts');
    const [p] = await d.listarPerfiles();
    expect(p!.ajustes).toMatchObject({ tema: 'oscuro', notacion: 'en', chequeo: true, nivelMaquina: 1 });
    expect(await d.listarAvances('1')).toHaveLength(1);

    await d.guardarJuego(juego('a'));
    await d.guardarJuego(juego('a', { momentos: [] }));
    await d.guardarJuego(juego('a'));
    expect((await d.leerJuego('a'))!.momentos).toEqual([]);

    const texto = JSON.stringify(await d.exportar());
    await d.borrarPerfil('1');
    expect(await d.listarJuegos('1')).toEqual([]);
    await d.importar((await d.revisarRespaldo(texto))!.respaldo);
    expect(await d.listarJuegos('1')).toHaveLength(1);
    const vieja = { ...JSON.parse(texto), version: 2 };
    delete vieja.juegos;
    delete vieja.perfiles[0].ajustes.chequeo;
    delete vieja.perfiles[0].ajustes.nivelMaquina;
    expect((await d.revisarRespaldo(JSON.stringify(vieja)))!.respaldo).toMatchObject({ juegos: [], perfiles: [{ ajustes: { chequeo: true } }] });
  });
});

/**
 * Partida contra la máquina, revisión, diario de errores y plan diario, en 390 px (toques) y 1280 px (arrastre).
 * Uso: node e2e/fase4.ts <carpeta-de-capturas> [partida|especiales|revision|plan|motor], con la app compilada en marcha.
 */
import { join } from 'node:path';
import { deUci, INICIAL } from '../src/domain/board.ts';
import { pasosDe, tableroDe } from '../src/domain/juego.ts';
import { abrirCaso, afirmar, aprobado, boton, casilla, chromium, crearPerfil, esperarFen, fallos, fenDe, informe, mover, sembrar, URL_APP, type Caso, type Pagina } from './comun.ts';

const salida = process.argv[2] ?? '.';
const navegador = await chromium.launch();

const sesion = (clave: string, datos: unknown) => ({ clave, datos, fecha: Date.now() });
const partida = (jugadas: string[], extra: object = {}) =>
  sesion('juego', { juego: { id: 'prueba', nivel: 1, color: 'w', inicio: Date.now(), jugadas, fen: tableroDe(jugadas).fen(), propuesta: null, retro: null, fin: null, ...extra } });
const teToca = (p: Pagina) => p.getByRole('heading', { name: 'Te toca' }).waitFor({ timeout: 20_000 });
const cabe = async (p: Pagina) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const leer = (p: Pagina, almacen: string): Promise<any[]> => p.evaluate(async (a: string) => {
  const q = indexedDB.open('ajedrez-paso-a-paso');
  const d: IDBDatabase = await new Promise((r) => { q.onsuccess = () => r(q.result); });
  const t = d.transaction(a).objectStore(a).getAll();
  const xs: any[] = await new Promise((r) => { t.onsuccess = () => r(t.result); });
  d.close();
  return xs;
}, almacen);
const enSesion = async (p: Pagina, clave: string) => (await leer(p, 'sesiones')).find((s) => s.clave === clave)?.datos;

/** Una partida normal: chequeo, respuesta de la máquina, salir y volver en cualquier momento. */
async function jugar(c: Caso) {
  const { p, v, foto, cerrar } = await abrirCaso(navegador, salida, c, 'Partida');
  await p.getByRole('link', { name: /^Jugar contra la máquina/ }).click();
  await p.locator('.niveles').waitFor();
  afirmar((await p.locator('.niveles input').count()) === 6, v('hay seis niveles'));
  afirmar(await p.getByLabel('Chequeo anti-errores').isChecked(), v('el chequeo empieza activado'));
  await foto('jugar-preparar', true);
  await boton(p, 'Empezar la partida').click();

  await mover(p, c, deUci('e2e4'));
  await boton(p, 'Pensar otra').waitFor();
  await foto('jugar-chequeo');
  await boton(p, 'colgado').click();
  await p.getByText('Pieza atacada que ninguna compañera defiende.').waitFor();
  await boton(p, 'Entendido').click();
  afirmar(true, v('«colgado» se puede consultar sin perder la jugada'));
  await p.reload();
  await boton(p, 'Pensar otra').waitFor();
  afirmar(true, v('la jugada propuesta sigue ahí al recargar'));
  await boton(p, 'Pensar otra').click();
  await esperarFen(p, INICIAL);
  await mover(p, c, deUci('d2d4'));
  await boton(p, 'Jugar').click();
  await p.getByRole('heading', { name: 'Juega la máquina' }).waitFor();
  await p.reload();
  await teToca(p);
  let datos = (await enSesion(p, 'juego')).juego;
  afirmar(datos.jugadas.length === 2 && datos.jugadas[0] === 'd2d4', v('recargar mientras piensa la máquina no pierde ni repite jugadas'));

  await mover(p, c, deUci('d1d8'));
  await p.locator('.retro-mal').waitFor();
  afirmar((await p.locator('.retro-mal').innerText()).length > 15, v('explica la jugada ilegal'));
  await p.getByLabel('Chequeo anti-errores').uncheck();
  // La primera jugada legal: con el chequeo apagado se juega sin preguntar.
  for (let i = 0; i < 3; i++) {
    const m = tableroDe((await enSesion(p, 'juego')).juego.jugadas).moves({ verbose: true }).find((x) => !x.captured && !x.promotion)!;
    await mover(p, c, { from: m.from, to: m.to });
    await p.getByRole('heading', { name: 'Juega la máquina' }).waitFor();
    await teToca(p);
  }
  datos = (await enSesion(p, 'juego')).juego;
  afirmar(datos.jugadas.length === 8, v(`sin chequeo se juega directo (${datos.jugadas.length})`));
  await p.waitForTimeout(300);
  await foto('jugar-partida');
  afirmar(await cabe(p), v('la partida no desborda'));
  const antes = await fenDe(p);
  await boton(p, 'Guardar y salir').click();
  await p.getByText('Tienes una partida a medias.').first().waitFor();
  await p.getByRole('link', { name: /^Jugar contra la máquina/ }).click();
  await teToca(p);
  afirmar((await fenDe(p)) === antes, v('al volver, la partida está igual'));

  await boton(p, 'Rendirme').first().click();
  await p.locator('dialog[open]').waitFor();
  await foto('jugar-rendirse');
  await boton(p, 'Seguir jugando').click();
  await teToca(p);
  await boton(p, 'Rendirme').first().click();
  await p.locator('dialog[open] .boton-peligro').click();
  await p.getByRole('heading', { name: 'Ganó la máquina' }).waitFor();
  await p.reload();
  await p.getByRole('heading', { name: 'Ganó la máquina' }).waitFor();
  afirmar((await leer(p, 'juegos')).length === 1, v('la partida terminada se guarda una sola vez'));
  await boton(p, 'Jugar otra').click();
  await p.getByRole('heading', { name: 'Tus partidas' }).waitFor();
  await foto('jugar-partidas-previas', true);

  // Con negras empieza la máquina y el tablero se gira. El nivel 6 usa el limitador de Stockfish.
  await p.locator('.niveles input').nth(5).check();
  await p.getByLabel('Negras').check();
  await boton(p, 'Empezar la partida').click();
  await teToca(p);
  const [a1, h8] = [await casilla(p, 'a1').boundingBox(), await casilla(p, 'h8').boundingBox()];
  afirmar(a1.y < h8.y, v('con negras, el tablero se ve desde su lado'));
  await cerrar();
}

/** Enroque, al paso, promoción, ahogado y mate dentro de una partida contra la máquina. */
async function especiales(c: Caso) {
  const { p, v, foto, cerrar } = await abrirCaso(navegador, salida, c, 'Especiales');
  const loyd = 'e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6'.split(' ');
  const pruebas: [string, string[], string, object, string | null][] = [
    ['enroque', 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5'.split(' '), 'e1g1', {}, null],
    ['al-paso', 'e2e4 a7a6 e4e5 d7d5'.split(' '), 'e5d6', {}, null],
    ['promocion', 'a2a4 b7b5 a4b5 a7a6 b5a6 e7e6 a6a7 e6e5'.split(' '), 'a7b8n', {}, null],
    ['ahogado', loyd, 'c8e6', {}, 'Tablas'],
    ['mate', 'f2f3 e7e5 g2g4'.split(' '), 'd8h4', { color: 'b' }, 'Ganaste'],
  ];
  for (const [n, jugadas, mia, extra, fin] of pruebas) {
    await sembrar(p, 'sesiones', [partida(jugadas, extra)]);
    await p.goto(`${URL_APP}#/jugar`);
    await teToca(p);
    await esperarFen(p, tableroDe(jugadas).fen());
    await mover(p, c, deUci(mia));
    await boton(p, 'Jugar').waitFor();
    const despues = tableroDe([...jugadas, mia]).fen();
    afirmar((await fenDe(p)) === despues, v(`${n}: el tablero muestra la jugada`));
    await p.waitForTimeout(350);
    if (!fin) await foto(`partida-${n}`);
    await boton(p, 'Jugar').click();
    if (fin) {
      await p.getByRole('heading', { name: fin, exact: true }).waitFor();
      await foto(`partida-${n}`);
      afirmar(true, v(`${n}: termina en ${fin}`));
    } else {
      await teToca(p);
      const { juego } = await enSesion(p, 'juego');
      afirmar(juego.jugadas.length === jugadas.length + 2 && juego.jugadas[jugadas.length] === mia, v(`${n}: la partida sigue`));
    }
    await p.goto(`${URL_APP}#/`);
  }
  await cerrar();
}

/** Revisión interrumpida a la mitad, sus momentos, y el diario que se alimenta de ella. */
async function revision(c: Caso) {
  const { p, v, foto, cerrar } = await abrirCaso(navegador, salida, c, 'Revision');
  // Partida floja a propósito: entrega la dama y deja pasar piezas.
  const jugadas = 'e2e4 e7e5 d1h5 b8c6 h5e5 c6e5 f1c4 g8f6 b1c3 f6e4 a2a3 e4c3 b2c3 e5c4 g1f3 d8e7 e1d1 c4b6'.split(' ');
  await sembrar(p, 'sesiones', [partida(jugadas, { fin: { resultado: 'pierde', motivo: 'rendicion' } })]);
  await p.goto(`${URL_APP}#/diario`);
  await p.getByText('Todavía no hay ninguno.').waitFor();
  await p.goto(`${URL_APP}#/jugar`);
  await boton(p, 'Revisar la partida').click();
  await p.locator('.barra').waitFor();
  await p.waitForFunction(() => (document.querySelector('.barra') as HTMLProgressElement | null)?.value! >= 15, null, { timeout: 40_000 });
  const previo = (await enSesion(p, 'revision:prueba')).valores.length;
  await foto('revision-avance');
  const inicio = Date.now();
  await p.reload();
  await p.waitForTimeout(500);
  const luego = (await enSesion(p, 'revision:prueba')).valores.length;
  afirmar(previo > 0 && luego >= previo, v(`la revisión sigue donde iba (${previo} y ${luego})`));
  await p.getByRole('heading', { name: /^Momento 1 de/ }).waitFor({ timeout: 90_000 });
  console.log(c.nombre, 'segundos de revisión desde la recarga:', Math.round((Date.now() - inicio) / 1000));
  const total = Number(/de (\d)/.exec(await p.locator('h1').innerText())![1]);
  afirmar(total >= 1 && total <= 3, v(`muestra ${total} momentos, tres como máximo`));
  const [juego] = await leer(p, 'juegos');
  afirmar(juego.momentos.length === total, v('los momentos quedan guardados'));
  for (let i = 0; i < total; i++) {
    const m = juego.momentos[i];
    await p.getByRole('heading', { name: `Momento ${i + 1} de ${total}` }).waitFor();
    for (const [nombre, linea] of [['Tu jugada', m.mala], ['La mejor', m.buena]] as const) {
      await p.getByLabel(nombre).check();
      await esperarFen(p, fenTras(m.fen, linea));
      afirmar(true, v(`momento ${i + 1}: ${nombre} llega al final de la línea`));
      await p.waitForTimeout(350);
      await foto(`revision-${i + 1}-${nombre === 'La mejor' ? 'buena' : 'mala'}`);
    }
    afirmar(await cabe(p), v(`momento ${i + 1} no desborda`));
    if (i === 0) {
      await p.reload();
      await p.getByRole('heading', { name: `Momento 1 de ${total}` }).waitFor();
    }
    await boton(p, 'Continuar').click();
  }
  await p.getByRole('heading', { name: 'Revisión terminada' }).waitFor();
  await foto('revision-cierre', true);
  await sembrar(p, 'avances', [aprobado(0), aprobado(1)]);
  await p.goto(`${URL_APP}#/diario`);
  await p.getByRole('heading', { name: 'Por tema' }).waitFor();
  await foto('diario', true);
  const temas = new Set(juego.momentos.map((m: any) => m.tema).filter(Boolean));
  afirmar((await p.locator('#activos-titulo + ol > li').count()) === temas.size, v(`el diario agrupa ${temas.size} temas de la partida`));
  await p.getByRole('link', { name: 'Abrir la lección' }).click();
  await p.locator('.avance').waitFor();
  afirmar(true, v('la lección recomendada se abre'));
  await cerrar();
}
function fenTras(fen: string, linea: string[]) {
  const c = tableroDe([]);
  c.load(fen);
  for (const u of linea) c.move(deUci(u));
  return c.fen();
}

/** Plan de 15 minutos con un reloj simulado. */
async function plan(c: Caso) {
  const contexto = await navegador.newContext({ viewport: { width: c.ancho, height: c.alto }, hasTouch: c.tactil, isMobile: c.tactil, deviceScaleFactor: 2, locale: 'es-MX' });
  const p = await contexto.newPage();
  const v = (t: string) => `${c.nombre} Plan: ${t}`;
  const foto = (n: string, completa = false) => p.screenshot({ path: join(salida, `${c.nombre}-${n}.png`), fullPage: completa });
  await p.clock.install({ time: new Date(2026, 11, 20, 10) });
  await crearPerfil(p, 'Plan');
  await p.getByRole('heading', { name: 'Plan de hoy' }).waitFor();
  await p.getByRole('link', { name: 'Empezar el plan' }).click();
  await p.locator('.avance').waitFor();
  afirmar((await p.evaluate(() => location.hash)).startsWith('#/leccion/'), v('sin repasos pendientes, empieza por la lección'));
  await p.waitForTimeout(300);
  await p.clock.runFor(4 * 60_000);
  afirmar((await p.getByText('Van 5 minutos de esta parte').count()) === 0, v('a los cuatro minutos no avisa'));
  await p.clock.runFor(70_000);
  await p.getByText('Van 5 minutos de esta parte').waitFor();
  await foto('plan-aviso');
  await boton(p, 'Pasar a la táctica').click();
  await p.waitForFunction(() => location.hash === '#/tactica');
  await p.waitForTimeout(400);
  await p.goto(`${URL_APP}#/`);
  await p.locator('.plan li[data-estado="hecha"]').waitFor();
  afirmar((await p.locator('.plan li').nth(1).innerText()).includes('Hecho'), v('la lección queda hecha'));
  await foto('plan-inicio', true);
  await p.reload();
  await p.locator('.plan li[data-estado="hecha"]').waitFor();
  await p.getByRole('link', { name: 'Seguir el plan' }).click();
  await p.locator('.tablero').waitFor();
  await p.clock.runFor(310_000);
  await p.goto(`${URL_APP}#/`);
  await p.getByText('Completaste el plan de hoy.').waitFor();
  afirmar(true, v('se completa sin repasos pendientes'));
  await p.clock.runFor(24 * 3600_000);
  await p.reload();
  await p.getByRole('link', { name: 'Empezar el plan' }).waitFor();
  afirmar((await p.locator('.plan li[data-estado="hecha"]').count()) === 0, v('al día siguiente empieza de cero'));
  await contexto.close();
}

/** Sin conexión, el motor sale de la caché; si nunca se pudo descargar, la app lo dice y deja reintentar. */
async function motor(c: Caso) {
  const { p, contexto, v, cerrar } = await abrirCaso(navegador, salida, c, 'SinConexion');
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
  await p.reload();
  await p.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await contexto.setOffline(true);
  await p.goto(`${URL_APP}#/jugar`);
  await p.reload();
  await p.getByLabel('Negras').check();
  await boton(p, 'Empezar la partida').click();
  await teToca(p);
  afirmar((await enSesion(p, 'juego')).juego.jugadas.length === 1, v('la máquina juega sin conexión'));
  await contexto.setOffline(false);
  await cerrar();

  const otro = await navegador.newContext({ viewport: { width: c.ancho, height: c.alto }, hasTouch: c.tactil, isMobile: c.tactil, deviceScaleFactor: 2, serviceWorkers: 'block' });
  const q = await otro.newPage();
  await q.route('**/motor/*.wasm', (r: any) => r.abort());
  await crearPerfil(q, 'Fallo');
  await q.goto(`${URL_APP}#/jugar`);
  await q.getByLabel('Negras').check();
  await boton(q, 'Empezar la partida').click();
  await boton(q, 'Reintentar').waitFor();
  await q.screenshot({ path: join(salida, `${c.nombre}-motor-fallo.png`) });
  await q.unroute('**/motor/*.wasm');
  await boton(q, 'Reintentar').click();
  await teToca(q);
  afirmar(pasosDe((await enSesion(q, 'juego')).juego.jugadas).length === 1, v('tras un fallo de descarga se puede reintentar'));
  await otro.close();
}

const casos: Caso[] = [
  { nombre: '390', ancho: 390, alto: 844, tactil: true },
  { nombre: '1280', ancho: 1280, alto: 800, tactil: false },
];
const solo = process.argv[3];
const trabajos: [string, (c: Caso) => Promise<void>][] = [['partida', jugar], ['especiales', especiales], ['revision', revision], ['plan', plan], ['motor', motor]];
const r = await Promise.allSettled(casos.flatMap((c) => trabajos.filter(([n]) => !solo || n === solo).map(([, f]) => f(c))));
for (const x of r) if (x.status === 'rejected') fallos.push(String(x.reason?.stack ?? x.reason).slice(0, 900));
await navegador.close();
informe();

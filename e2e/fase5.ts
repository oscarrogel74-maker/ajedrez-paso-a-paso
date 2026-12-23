/**
 * Nivel 6, prueba de ubicación, teclado, uso sin conexión y fluidez de los finales.
 * Uso: node e2e/fase5.ts <carpeta-de-capturas> [leccion|examen|ubicacion|teclado|sinred|finales|arrastre], con la app compilada en marcha.
 */
import { abrir, deUci, inicioDe } from '../src/domain/board.ts';
import { abrirCaso, afirmar, aprobado, boton, chromium, contenido, enunciados, esperarFen, fallos, fenDe, informe, mover, posiciones, preguntaDe, resolver, sembrar, URL_APP, type Caso, type Pagina } from './comun.ts';

const salida = process.argv[2] ?? '.';
const navegador = await chromium.launch();
const cabe = (p: Pagina): Promise<boolean> => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const enTitulo = (p: Pagina): Promise<string | null> => p.evaluate(() => (document.activeElement?.tagName === 'H1' ? document.activeElement.textContent : null));
const hasta5 = [0, 1, 2, 3, 4, 5].map(aprobado);

/** «Calcular» completa: una línea imaginada, un error con su explicación, las dos pistas y un mate en tres. */
async function leccion(c: Caso) {
  const { p, v, foto, cerrar } = await abrirCaso(navegador, salida, c, 'Lección 6');
  await sembrar(p, 'avances', hasta5);
  await p.goto(`${URL_APP}#/nivel/6`);
  await p.getByRole('heading', { level: 1 }).waitFor();
  await foto('nivel-6', true);
  const l = contenido.lecciones.find((x) => x.id === '6-02-calcular')!;
  await p.goto(`${URL_APP}#/leccion/${l.id}`);
  for (const [i, paso] of l.pasos.entries()) {
    if (!('ejercicio' in paso)) {
      await foto(`calcular-${paso.id}`);
      if (paso.tipo !== 'conclusion') await boton(p, 'Continuar').click();
      continue;
    }
    const ej = paso.ejercicio;
    const pos = posiciones.get(ej.posicion)!;
    await esperarFen(p, inicioDe(pos).fen);
    if (ej.id === 'n6l02-e1' && ej.objetivo.tipo === 'opcion') {
      await foto('calcular-imaginar');
      await p.locator('.opcion').nth((ej.objetivo.correcta + 1) % 3).click();
      await p.locator('.retro-mal').waitFor();
      afirmar((await fenDe(p)) === inicioDe(pos).fen, v('al fallar una línea imaginada, las piezas no se mueven'));
      await foto('calcular-error');
      await p.reload();
      await p.locator('.tablero').waitFor();
      afirmar((await p.locator('.retro-mal, .opcion').count()) > 0, v('recargar tras un error deja la pantalla igual'));
      if (await boton(p, 'Intentar de nuevo').count()) await boton(p, 'Intentar de nuevo').click();
    }
    if (ej.id === 'n6l02-e4') {
      await boton(p, 'Pista').click();
      await foto('calcular-pista');
    }
    await resolver(p, c, ej);
    if (ej.id === 'n6l02-e1' || ej.id === 'n6l02-e4') { await p.waitForTimeout(1200); await foto(`calcular-${ej.id}-resuelto`); }
    afirmar(await cabe(p), v(`${ej.id} no desborda`));
    await boton(p, 'Continuar').click();
    if (i + 1 < l.pasos.length) await p.waitForFunction(() => document.activeElement?.tagName === 'H1');
  }
  await p.getByText(`Terminaste «${l.titulo}».`).waitFor();
  afirmar(true, v('la lección «Calcular» se completa'));
  await p.goto(`${URL_APP}#/leccion/6-04-candidatas`);
  await p.locator('.tablero').waitFor();
  const cand = contenido.lecciones.find((x) => x.id === '6-04-candidatas')!;
  for (const paso of cand.pasos) {
    if ('ejercicio' in paso) { await esperarFen(p, inicioDe(posiciones.get(paso.ejercicio.posicion)!).fen); await p.waitForTimeout(300); await foto('candidatas'); break; }
    await boton(p, 'Continuar').click();
  }
  await cerrar();
}

/** Aprueba el último examen: la app no promete un nivel que no existe. */
async function examen(c: Caso) {
  const { p, v, foto, cerrar } = await abrirCaso(navegador, salida, c, 'Examen 6');
  const hechas = contenido.lecciones.filter((l) => l.nivel === 6).map((l) => ({ ...aprobado(0), clave: `leccion:${l.id}` }));
  await sembrar(p, 'avances', [...hasta5, ...hechas]);
  await p.goto(`${URL_APP}#/examen/6`);
  await p.locator('.tablero').waitFor();
  await p.waitForTimeout(300);
  for (let n = 0; n < 40; n++) {
    if (await p.locator('main.cierre').count()) break;
    const id = await preguntaDe(p, 6);
    await resolver(p, c, enunciados.get(id)!);
    const fen = await fenDe(p);
    await boton(p, 'Continuar').click();
    await p.waitForFunction((f: string) => document.querySelector('main.cierre') || document.querySelector('.tablero')?.getAttribute('data-fen') !== f, fen);
  }
  const t: string = await p.locator('main').innerText();
  afirmar(/Terminaste el último nivel/.test(t) && !/undefined/.test(t), v('el cierre del último examen dice qué sigue'));
  await foto('examen-6', true);
  // Sin tocar «Volver al inicio», como con el gesto Atrás de Android.
  await p.goto(`${URL_APP}#/`);
  await p.locator('.ahora').getByText(/Terminaste las lecciones/).waitFor({ timeout: 3000 }).then(() => afirmar(true, v('el inicio reconoce que el curso terminó')), () => afirmar(false, v('el inicio reconoce que el curso terminó')));
  await foto('inicio-curso-terminado', true);
  await cerrar();
}

/** Pasa el nivel 0, sale y vuelve, y se detiene al segundo error del nivel 1. */
async function ubicacion(c: Caso) {
  const { p, v, foto, cerrar } = await abrirCaso(navegador, salida, c, 'Ubicación');
  await foto('inicio-nuevo', true);
  await p.getByRole('link', { name: 'Haz la prueba de ubicación' }).click();
  await p.getByRole('heading', { name: 'Prueba de ubicación' }).waitFor();
  await foto('ubicacion-inicio');
  await boton(p, 'Empezar la prueba').click();
  const acertar = async () => {
    const id = await preguntaDe(p, 'ubicacion');
    await resolver(p, c, enunciados.get(id)!);
    await boton(p, 'Continuar').click();
    await boton(p, 'No lo sé').waitFor();
  };
  await boton(p, 'No lo sé').waitFor();
  await p.waitForTimeout(300);
  await foto('ubicacion-pregunta');
  await acertar();
  await acertar();
  const h = await p.locator('h1').innerText();
  await boton(p, 'Guardar y salir').click();
  await p.locator('.ahora').waitFor();
  afirmar(/Prueba de ubicación/.test(await p.locator('.ahora').innerText()), v('el inicio ofrece seguir con la prueba'));
  await p.reload();
  await p.locator('.ahora .boton').click();
  await boton(p, 'No lo sé').waitFor();
  afirmar((await p.locator('h1').innerText()) === h, v('la prueba sigue en la misma pregunta'));
  await boton(p, 'No lo sé').click();
  await boton(p, 'Continuar').waitFor();
  afirmar((await p.locator('.retro-mal, .retro-bien, [class*=retro]').first().innerText()).length > 8, v('«No lo sé» enseña la respuesta'));
  await foto('ubicacion-no-lo-se');
  await boton(p, 'Continuar').click();
  await boton(p, 'No lo sé').waitFor();
  for (let i = 0; i < 3; i++) await acertar();
  afirmar(/, pregunta 1$/.test(await p.locator('h1').innerText()), v('con cinco aciertos pasa al nivel siguiente'));
  for (let i = 0; i < 2; i++) {
    await boton(p, 'No lo sé').click();
    await boton(p, 'Continuar').click();
    await p.waitForTimeout(150);
  }
  await p.getByRole('heading', { name: /^Empieza en el nivel 1/ }).waitFor();
  await foto('ubicacion-resultado');
  await boton(p, 'Ir al inicio').click();
  await p.locator('.mapa').waitFor();
  const t: string = await p.locator('main').innerText();
  afirmar(/Lo superaste en la prueba de ubicación/.test(t), v('el nivel 0 queda abierto y dice por qué'));
  afirmar(!/¿Ya sabes jugar\?/.test(t), v('la invitación desaparece al terminar'));
  await foto('inicio-ubicado', true);
  await p.locator('.ahora .boton').click();
  await p.locator('.tablero').waitFor();
  afirmar(/#\/leccion\/1-/.test(p.url()), v('«Empezar» abre la primera lección del nivel 1'));
  await cerrar();
}

/** Sin ratón: el foco sigue a la pantalla y el tablero se maneja con flechas. */
async function teclado() {
  const c: Caso = { nombre: 'teclado', ancho: 1280, alto: 800, tactil: false };
  const { p, v, foto, cerrar } = await abrirCaso(navegador, salida, c, 'Teclado');
  const tabHasta = async (nombre: string) => {
    for (let n = 0; n < 60; n++) {
      await p.keyboard.press('Tab');
      if (await p.evaluate((t: string) => (document.activeElement as HTMLElement | null)?.innerText?.trim().startsWith(t) ?? false, nombre)) return true;
    }
    return false;
  };
  afirmar(await tabHasta('Haz la prueba de ubicación'), v('se llega a la prueba con el tabulador'));
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => document.activeElement?.tagName === 'H1');
  afirmar((await enTitulo(p)) === 'Prueba de ubicación', v('al cambiar de pantalla el foco va al título'));
  afirmar((await p.title()) === 'Prueba de ubicación – Ajedrez paso a paso', v(`la pestaña nombra la pantalla (${await p.title()})`));
  afirmar(await tabHasta('Empezar la prueba'), v('el botón de empezar es el siguiente paso'));
  await p.keyboard.press('Enter');
  await boton(p, 'No lo sé').waitFor();
  await p.waitForTimeout(200);
  for (let i = 0; i < 2; i++) {
    afirmar(await tabHasta('No lo sé'), v(`pregunta ${i + 1}: se puede responder con teclado`));
    await p.keyboard.press('Enter');
    await boton(p, 'Continuar').waitFor();
    afirmar(await tabHasta('Continuar'), v(`pregunta ${i + 1}: se puede continuar`));
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => document.activeElement?.tagName === 'H1');
  }
  afirmar(/^Empieza en el nivel 0/.test((await enTitulo(p)) ?? ''), v('el resultado recibe el foco'));
  await tabHasta('Ir al inicio');
  await p.keyboard.press('Enter');
  await p.locator('.mapa').waitFor();
  await p.goto(`${URL_APP}#/leccion/0-02-torre`);
  await p.locator('.tablero').waitFor();
  for (let n = 0; n < 20 && !(await p.evaluate(() => document.activeElement?.classList.contains('tablero'))); n++) await p.keyboard.press('Tab');
  await p.keyboard.press('ArrowUp');
  await p.waitForTimeout(150);
  await foto('tablero');
  afirmar((await p.locator('.es-cursor').count()) === 1, v('el tablero muestra la casilla del cursor'));
  const vivo: string = await p.locator('[aria-live], [role=status]').allInnerTexts().then((x: string[]) => x.join(' '));
  afirmar(/[a-h] [1-8]/.test(vivo), v('y la anuncia al lector de pantalla'));
  await cerrar();
}

/** Tras la primera visita, todo funciona sin red: también las partes que nunca se abrieron. */
async function sinred() {
  const c: Caso = { nombre: 'sinred', ancho: 390, alto: 844, tactil: true };
  const { p, contexto, v, foto, cerrar } = await abrirCaso(navegador, salida, c, 'Sin red');
  await sembrar(p, 'avances', hasta5);
  await p.evaluate(() => navigator.serviceWorker.ready);
  await contexto.setOffline(true);
  await p.reload();
  await p.locator('.mapa').waitFor();
  for (const [ruta, espera] of [['leccion/6-01-forzadas', '.tablero'], ['tactica', '.tablero'], ['partidas', '.lecciones, .partidas, h1'], ['glosario', 'h1'], ['ubicacion', 'h1'], ['ajustes', 'h1'], ['diario', 'h1'], ['coordenadas', 'h1'], ['examen/6', 'h1']]) {
    await p.goto(`${URL_APP}#/${ruta}`);
    await p.locator(espera).first().waitFor();
    afirmar((await p.getByText('No se pudo abrir esta pantalla').count()) === 0, v(`${ruta} abre sin conexión`));
  }
  await p.goto(`${URL_APP}#/jugar`);
  await boton(p, 'Empezar la partida').click();
  await p.getByLabel('Chequeo anti-errores').uncheck();
  await mover(p, c, deUci('e2e4'));
  await p.getByRole('heading', { name: 'Te toca' }).waitFor({ timeout: 20_000 });
  afirmar(true, v('la máquina juega sin conexión'));
  await foto('jugar');
  await cerrar();
}

/** Los finales con tabla exacta responden sin congelar la pantalla, y también si el navegador no permite workers. */
async function finales() {
  for (const conWorker of [true, false]) {
    const c: Caso = { nombre: conWorker ? 'finales' : 'finales-sin-worker', ancho: 390, alto: 844, tactil: true };
    const { p, v, cerrar } = await abrirCaso(navegador, salida, c, c.nombre);
    await sembrar(p, 'avances', hasta5);
    if (!conWorker) await p.addInitScript(() => { const W = window.Worker; (window as any).Worker = class extends W { constructor() { super('data:text/javascript,throw new Error(1)'); } }; });
    await p.addInitScript(() => { (window as any).__largas = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => (window as any).__largas.push(Math.round(e.duration)))).observe({ type: 'longtask', buffered: true }); });
    for (const id of ['1-10-dama-rey', '5-01-cuadrado']) {
      const l = contenido.lecciones.find((x) => x.id === id)!;
      await p.goto(`${URL_APP}#/leccion/${l.id}`);
      await p.reload();
      await p.locator('.tablero').waitFor();
      for (const paso of l.pasos) {
        if (!('ejercicio' in paso)) { await boton(p, 'Continuar').click(); continue; }
        await esperarFen(p, inicioDe(posiciones.get(paso.ejercicio.posicion)!).fen);
        await p.waitForTimeout(2500); // lo que se tarda en leer la consigna
        await p.evaluate(() => { (window as any).__largas = []; });
        await resolver(p, c, paso.ejercicio);
        const peor: number = await p.evaluate(() => Math.max(0, ...(window as any).__largas));
        if (conWorker) afirmar(peor < 150, v(`${paso.ejercicio.id}: la tarea más larga dura ${peor} ms`));
        else afirmar(true, v(`${paso.ejercicio.id} funciona sin worker (${peor} ms)`));
        console.log(c.nombre, paso.ejercicio.id, peor, 'ms');
        break;
      }
    }
    if (conWorker) await cerrar();
    else await p.context().close(); // aquí los errores del worker en la consola son los que se provocaron
  }
}

/** En un teléfono lento, un arrastre rápido cae donde se soltó la pieza y no en una casilla del camino. */
async function arrastre(c: Caso) {
  const { p, contexto, v, consola, cerrar } = await abrirCaso(navegador, salida, c, 'Arrastre');
  const cdp = await contexto.newCDPSession(p);
  const centro = async (s: string): Promise<[number, number]> => { const b = await p.locator(`[data-square="${s}"]`).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const arrastrar = async (de: string, a: string) => {
    const [x, y] = await centro(de);
    const [X, Y] = await centro(a);
    const camino = [...[4, 8, 12].map((d) => [x + d, y + d]), ...[1, 2, 3, 4].map((k) => [x + 12 + ((X - x - 12) * k) / 4, y + 12 + ((Y - y - 12) * k) / 4])] as [number, number][];
    if (c.tactil) {
      const dedo = (type: string, q: [number, number][]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: q.map(([qx, qy]) => ({ x: qx, y: qy })) });
      await dedo('touchStart', [[x, y]]);
      for (const q of camino) await dedo('touchMove', [q]);
      await dedo('touchEnd', []);
    } else {
      await p.mouse.move(x, y);
      await p.mouse.down();
      for (const [qx, qy] of camino) await p.mouse.move(qx, qy);
      await p.mouse.up();
    }
  };
  for (const [color, jugadas] of [['Blancas', [['e2', 'e4'], ['g1', 'f3'], ['b1', 'c3'], ['d2', 'd4'], ['a2', 'a3'], ['h2', 'h4']]], ['Negras', [['e7', 'e5'], ['g8', 'f6'], ['b8', 'c6'], ['a7', 'a6']]]] as const) {
    await p.goto(`${URL_APP}#/jugar`);
    await p.getByLabel(color).check();
    await boton(p, 'Empezar la partida').click();
    await p.getByRole('heading', { name: 'Te toca' }).waitFor({ timeout: 20_000 });
    await p.waitForTimeout(400);
    const antes = await fenDe(p);
    const arriba: number = await p.evaluate(() => scrollY);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    let bien = 0;
    for (const [de, a] of [...jugadas, ...jugadas]) {
      const t = abrir(antes);
      t.move(deUci(de + a));
      await arrastrar(de, a);
      await p.waitForFunction((f: string) => document.querySelector('.tablero')?.getAttribute('data-fen') === f, t.fen(), { timeout: 1500 }).then(() => { bien++; }, () => {});
      if (await boton(p, 'Pensar otra').count()) await boton(p, 'Pensar otra').click();
      await esperarFen(p, antes);
      await p.waitForTimeout(250);
    }
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    afirmar(bien === jugadas.length * 2, v(`${color}: ${bien} de ${jugadas.length * 2} arrastres rápidos caen en su casilla con procesador lento`));
    afirmar((await p.evaluate(() => scrollY)) === arriba, v(`${color}: arrastrar no desplaza la página`));
    await boton(p, 'Rendirme').first().click();
    await p.locator('dialog[open] .boton-peligro').click();
    await boton(p, 'Jugar otra').waitFor();
    await boton(p, 'Jugar otra').click();
  }
  // Con el procesador atrasado, Chrome avisa de que ya no puede cancelar el final del toque. No afecta: se comprobó que la página no se mueve.
  consola.splice(0, Infinity, ...consola.filter((m) => !m.startsWith('Ignored attempt to cancel a touchend')));
  await cerrar();
}

const casos: Caso[] = [{ nombre: '390', ancho: 390, alto: 844, tactil: true }, { nombre: '1280', ancho: 1280, alto: 800, tactil: false }];
const partes: Record<string, () => Promise<unknown>[]> = {
  leccion: () => casos.map(leccion), examen: () => casos.map(examen), ubicacion: () => casos.map(ubicacion),
  teclado: () => [teclado()], sinred: () => [sinred()], finales: () => [finales()], arrastre: () => casos.map(arrastre),
};
const pedidas = process.argv.slice(3);
for (const r of await Promise.allSettled((pedidas.length ? pedidas : Object.keys(partes)).flatMap((x) => partes[x]!())))
  if (r.status === 'rejected') { fallos.push(String(r.reason).slice(0, 700)); }
await navegador.close();
informe();

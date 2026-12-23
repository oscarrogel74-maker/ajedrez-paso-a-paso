/**
 * Niveles 1 y 2, entrenador de táctica y repaso, en 390 px (toques) y 1280 px (arrastre).
 * Uso: node e2e/fase2.ts <carpeta-de-capturas>, con la app compilada en marcha (ver recorrido.ts).
 */
import { join } from 'node:path';
import { abrir, deUci, inicioDe } from '../src/domain/board.ts';
import { comoEjercicio } from '../src/domain/tactica.ts';
import { afirmar, boton, chromium, contenido, crearPerfil, enunciados, fallos, fenDe, informe, mover, posiciones, preguntaDe, resolver, URL_APP, type Caso, type Pagina } from './comun.ts';

const salida = process.argv[2] ?? '.';
const navegador = await chromium.launch();

/** Escribe en la base de datos del navegador, como si el avance ya existiera. */
async function sembrar(p: Pagina, almacen: string, filas: object[]) {
  await p.evaluate(async ([a, xs]: [string, any[]]) => {
    const pedido = indexedDB.open('ajedrez-paso-a-paso');
    const d: IDBDatabase = await new Promise((r) => { pedido.onsuccess = () => r(pedido.result); });
    const leer = d.transaction('perfiles').objectStore('perfiles').getAll();
    const perfiles: any[] = await new Promise((r) => { leer.onsuccess = () => r(leer.result); });
    const tx = d.transaction(a, 'readwrite');
    for (const x of xs) tx.objectStore(a).put({ perfilId: perfiles[0].id, ...x });
    await new Promise((r) => { tx.oncomplete = r; });
    d.close();
  }, [almacen, filas]);
  await p.reload();
  await p.locator('.cabecera').waitFor();
}
const aprobado = (n: number) => ({ clave: `examen:${n}`, veces: 1, mejor: 1, aprobado: true, fecha: Date.now() });

async function abrirCaso(c: Caso, nombre: string) {
  const contexto = await navegador.newContext({ viewport: { width: c.ancho, height: c.alto }, hasTouch: c.tactil, isMobile: c.tactil, deviceScaleFactor: 2, locale: 'es-MX' });
  const p = await contexto.newPage();
  p.setDefaultTimeout(9000);
  const consola: string[] = [];
  p.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) consola.push(m.text()); });
  p.on('pageerror', (e: Error) => consola.push(e.message));
  await crearPerfil(p, nombre);
  const v = (t: string) => `${c.nombre} ${nombre}: ${t}`;
  return {
    p, contexto, v,
    foto: (n: string, completa = false) => p.screenshot({ path: join(salida, `${c.nombre}-${n}.png`), fullPage: completa }),
    cerrar: async () => { afirmar(consola.length === 0, v(`consola limpia ${consola.slice(0, 3).join(' | ')}`)); await contexto.close(); },
  };
}
const FOTOS: Record<string, string> = { 'n1l02-e1': 'colgadas', 'n1l07-p1': 'evitar-mate', 'n1l11-p1': 'torre-rey', 'n2l03-e1': 'clavada', 'n2l07-e1': 'jaque-doble', 'n2l11-e1': 'mate-en-dos' };

/** Todas las pantallas de unas lecciones, resueltas bien. */
async function lecciones(c: Caso, nivel: number, parte: 0 | 1) {
  const { p, v, foto, cerrar } = await abrirCaso(c, `N${nivel}${parte ? 'b' : 'a'}`);
  await sembrar(p, 'avances', Array.from({ length: nivel }, (_, i) => aprobado(i)));
  const suyas = contenido.lecciones.filter((l) => l.nivel === nivel).toSorted((a, b) => a.orden - b.orden).filter((l) => (l.orden > 6 ? 1 : 0) === parte);
  if (!parte) afirmar((await p.locator('.nivel-cabeza').innerText()).includes(`Nivel ${nivel}`), v('el inicio muestra el nivel recién abierto'));
  for (const l of suyas) {
    await p.goto(`${URL_APP}#/leccion/${l.id}`);
    for (const paso of l.pasos) {
      if (paso.tipo === 'conclusion') { await p.locator('.cierre').waitFor(); continue; }
      await p.locator('.pantalla h1').waitFor();
      const [ancho, vista] = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
      afirmar(ancho <= vista, v(`sin desborde en ${l.id}/${paso.id}`));
      if (paso.tipo === 'explicacion') { if (l.orden === 3 || l.orden === 10) await foto(`${l.id}-explicacion`); await boton(p, 'Continuar').click(); continue; }
      const ej = paso.ejercicio;
      if (FOTOS[ej.id]) { await p.waitForTimeout(900); await foto(`${FOTOS[ej.id]}-antes`); }
      try { await resolver(p, c, ej); } catch (e) {
        await foto(`fallo-${ej.id}`);
        throw new Error(`${ej.id} (${ej.objetivo.tipo}) en ${await fenDe(p)}: ${String(e).slice(0, 200)}`);
      }
      const o = ej.objetivo;
      if ('soluciones' in o) afirmar(o.soluciones.length > 0 && (await fenDe(p)) !== inicioDe(posiciones.get(ej.posicion)!).fen, v(`${ej.id} mueve la pieza`));
      if (FOTOS[ej.id]) { await p.waitForTimeout(300); await foto(`${FOTOS[ej.id]}-resuelto`); }
      await boton(p, 'Continuar').click();
    }
    afirmar(true, v(`${l.id} completa`));
  }
  await boton(p, 'Volver al inicio').click();
  await p.locator('.mapa').waitFor();
  afirmar((await p.locator('.nivel-cabeza').innerText()).includes(`${suyas.length} de 11`), v('las lecciones quedan registradas'));
  afirmar(/Mañana|para hoy|vuelve/.test(await p.locator('.herramientas').innerText()), v('las lecciones terminadas entran al repaso'));
  if (parte) await foto(`inicio-nivel-${nivel}`, true);
  await cerrar();
}

async function examen(c: Caso, nivel: number) {
  const { p, v, foto, cerrar } = await abrirCaso(c, `Examen${nivel}`);
  await sembrar(p, 'avances', Array.from({ length: nivel }, (_, i) => aprobado(i)));
  await p.goto(`${URL_APP}#/examen/${nivel}`);
  for (let n = 1; n <= 20; n++) {
    await p.getByRole('heading', { name: `Pregunta ${n} de 20` }).waitFor();
    if (n === 8) { await p.reload(); await p.getByRole('heading', { name: 'Pregunta 8 de 20' }).waitFor(); }
    const id = await preguntaDe(p, nivel);
    try { await resolver(p, c, enunciados.get(id)!); } catch (e) { await foto(`fallo-${id}`); throw new Error(`${id}: ${String(e).slice(0, 200)}`); }
    await boton(p, 'Continuar').click();
  }
  await p.locator('.cierre').waitFor();
  const texto = await p.locator('.cierre').innerText();
  afirmar(texto.includes('20 de 20') && texto.includes(`Abriste el nivel ${nivel + 1}`), v('20 de 20 y abre el siguiente'));
  afirmar(texto.includes('en preparación') === (nivel === 2), v('solo avisa "en preparación" si el nivel siguiente no existe'));
  await foto(`examen-${nivel}-resultado`);
  await cerrar();
}

async function practica(c: Caso) {
  const { p, contexto, v, foto, cerrar } = await abrirCaso(c, 'Practica');
  // Nivel cerrado: se dice cómo se abre, y ni la lección ni el examen se saltan el paso.
  for (const ruta of ['nivel/1', 'leccion/1-01-valor', 'examen/2']) {
    await p.goto(`${URL_APP}#/${ruta}`);
    await p.getByText('Se abre al aprobar el examen de').waitFor();
  }
  afirmar(true, v('los niveles cerrados explican cómo se abren'));
  await p.goto(`${URL_APP}#/nivel/0`);
  afirmar((await p.locator('.mapa li').count()) === 16, v('el nivel 0 se puede abrir desde la lista'));

  // Táctica: acertar, fallar, pedir pistas, cambiar el filtro y volver a mitad de un problema.
  await p.goto(`${URL_APP}#/tactica`);
  const actual = async () => {
    const id: string = await p.evaluate(async () => {
      const pedido = indexedDB.open('ajedrez-paso-a-paso');
      const d: IDBDatabase = await new Promise((r) => { pedido.onsuccess = () => r(pedido.result); });
      const q = d.transaction('sesiones').objectStore('sesiones').getAll();
      const s: any[] = await new Promise((r) => { q.onsuccess = () => r(q.result); });
      d.close();
      return s.find((x) => x.clave === 'tactica')?.datos.problema ?? '';
    });
    return comoEjercicio(contenido.tactica.find((x) => x.id === id)!);
  };
  await p.locator('.consigna').waitFor();
  await p.waitForTimeout(950);
  await foto('tactica', true);
  const uno = await actual();
  posiciones.set(uno.pos.id, uno.pos);
  await p.getByLabel('Tema').selectOption('doble');
  await p.waitForTimeout(950);
  let dos = await actual();
  for (let n = 0; dos.ej.objetivo.tipo === 'linea' && dos.ej.objetivo.jugadas.length < 3 && n < 20; n++) {
    await p.getByRole('radio', { name: n % 2 ? 'Fácil' : 'Media' }).check();
    await p.waitForTimeout(200);
    dos = await actual();
  }
  const linea = dos.ej.objetivo.tipo === 'linea' ? dos.ej.objetivo.jugadas : [];
  afirmar(linea.length >= 3, v('hay un problema de varias jugadas'));
  await p.waitForTimeout(900);
  await mover(p, c, deUci(linea[0]!));
  await p.waitForTimeout(900);
  await foto('tactica-sigue');
  const medio = await fenDe(p);
  await p.reload();
  await p.locator('.tablero').waitFor();
  await p.waitForTimeout(900);
  afirmar((await fenDe(p)) === medio, v('el problema se retoma a mitad de la línea'));
  const mala = abrir(medio).moves({ verbose: true }).find((m) => m.lan !== linea[2] && !m.san.includes('#') && !m.promotion)!;
  await mover(p, c, deUci(mala.lan));
  await boton(p, 'Intentar de nuevo').waitFor();
  await p.waitForTimeout(1000);
  afirmar((await p.locator('.retro-mal').innerText()).length > 20, v('el error explica por qué falla'));
  await foto('tactica-error');
  await boton(p, 'Intentar de nuevo').click();
  afirmar((await fenDe(p)) === medio, v('reintentar deshace solo el error'));
  await boton(p, 'Pista').click();
  await boton(p, 'Otra pista').click();
  await foto('tactica-pista');
  for (let n = 0; n < 4 && (await boton(p, 'Otro problema').count()) === 0; n++) {
    if (await boton(p, 'Ver solución').count()) await boton(p, 'Ver solución').click();
    else if (await boton(p, 'Pista').count()) { await boton(p, 'Pista').click(); await boton(p, 'Otra pista').click(); }
    await p.waitForTimeout(900);
  }
  await boton(p, 'Otro problema').waitFor();
  afirmar(await p.getByText('Este problema volverá en tu repaso.').isVisible(), v('lo que costó pasa al repaso'));
  afirmar((await p.locator('.filtros .ayuda').innerText()).includes('Has resuelto 1 de 45'), v('el contador avanza'));

  // Sin conexión, el entrenador y el repaso siguen.
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload();
  await p.locator('.tablero').waitFor();
  await contexto.setOffline(true);
  await p.reload();
  await p.locator('.tablero').waitFor();
  afirmar(true, v('la táctica abre sin conexión'));

  // Repaso: una tarjeta de lección y la del problema fallado, ya vencidas.
  const base = { vence: Date.now() - 1000, ultimo: Date.now() - 3 * 86_400_000, estabilidad: 2, dificultad: 5, veces: 1, fallos: 0 };
  await sembrar(p, 'repasos', [
    { clave: `ejercicio:l10-e1`, grupo: 'leccion:0-10-mate', ...base },
    { clave: `problema:${dos.ej.id}`, grupo: 'tactica', ...base, estabilidad: 1 },
  ]);
  await p.goto(`${URL_APP}#/`);
  await p.getByText('Tienes 2 posiciones para hoy.').waitFor();
  await foto('inicio-repaso', true);
  await p.goto(`${URL_APP}#/repaso`);
  await p.getByRole('heading', { name: 'Repaso 1 de 2' }).waitFor();
  posiciones.set(dos.pos.id, dos.pos);
  await resolver(p, c, dos.ej);
  await foto('repaso');
  await boton(p, 'Continuar').click();
  await p.getByRole('heading', { name: 'Repaso 2 de 2' }).waitFor();
  await p.reload();
  await p.getByRole('heading', { name: 'Repaso 2 de 2' }).waitFor();
  afirmar(true, v('el repaso se retoma en la misma tarjeta'));
  const l10 = contenido.lecciones.find((l) => l.id === '0-10-mate')!.pasos.flatMap((x) => (x.tipo === 'ejercicio' && x.ejercicio.id === 'l10-e1' ? [x.ejercicio] : []))[0]!;
  await p.waitForTimeout(900);
  const fen = await fenDe(p);
  const error = abrir(fen).moves({ verbose: true }).find((m) => !m.san.includes('#') && !m.promotion)!;
  await mover(p, c, deUci(error.lan));
  await boton(p, 'Intentar de nuevo').click();
  await mover(p, c, deUci(abrir(fen).moves({ verbose: true }).find((m) => m.san.includes('#'))!.lan));
  await boton(p, 'Terminar').click();
  await p.getByText('Repasaste 2 posiciones; 1 a la primera.').waitFor();
  await foto('repaso-fin');
  afirmar(l10.id === 'l10-e1', v('el repaso termina y resume'));
  await p.goto(`${URL_APP}#/`);
  await p.getByText('Mañana vuelve la próxima').waitFor();
  afirmar(true, v('la tarjeta fallada vuelve mañana'));
  await contexto.setOffline(false);
  await cerrar();
}

const casos: Caso[] = [
  { nombre: '390', ancho: 390, alto: 844, tactil: true },
  { nombre: '1280', ancho: 1280, alto: 800, tactil: false },
];
const solo = process.argv[3];
const trabajos: [string, (c: Caso) => Promise<void>][] = [
  ['practica', practica], ['nivel1', (c) => lecciones(c, 1, 0)], ['nivel1', (c) => lecciones(c, 1, 1)], ['nivel2', (c) => lecciones(c, 2, 0)], ['nivel2', (c) => lecciones(c, 2, 1)],
  ['examen', (c) => examen(c, 1)], ['examen', (c) => examen(c, 2)],
];
const r = await Promise.allSettled(casos.flatMap((c) => trabajos.filter(([n]) => !solo || n === solo).map(([, f]) => f(c))));
for (const x of r) if (x.status === 'rejected') fallos.push(String(x.reason?.stack ?? x.reason).slice(0, 700));
await navegador.close();
informe();

/**
 * Recorre la app compilada como lo haría una alumna, en 390 px (toques) y 1280 px (arrastre).
 * Uso: npm run build && npx vite preview --port 4173 &  node e2e/recorrido.ts <carpeta-de-capturas>
 * Necesita Playwright con Chromium instalado en el equipo; no es dependencia del proyecto.
 */
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { abrir, type Jugada } from '../src/domain/board.ts';
import { esDeJugada, solucionDe } from '../src/domain/judge.ts';
import type { Ejercicio } from '../src/domain/schema.ts';
import { leerContenido } from '../scripts/validar/leer.ts';

const { chromium } = createRequire(import.meta.url)('playwright');
const URL_APP = process.env['APP'] ?? 'http://localhost:4173/';
const salida = process.argv[2] ?? '.';
const { contenido } = leerContenido(join(import.meta.dirname, '../content'));
const { posiciones } = contenido;
const lecciones = contenido.lecciones.toSorted((a, b) => a.orden - b.orden);
const enunciados = new Map(contenido.examenes.flatMap((e) => e.secciones.flatMap((s) => s.ejercicios)).map((e) => [e.id, e]));

type Pagina = any;
interface Caso { nombre: string; ancho: number; alto: number; tactil: boolean }
const fallos: string[] = [];
const hechos: string[] = [];
function afirmar(ok: boolean, que: string) {
  (ok ? hechos : fallos).push(que);
  if (!ok) console.log('  FALLO', que);
}

const casilla = (p: Pagina, s: string) => p.locator(`[data-square="${s}"]`);
const fenDe = (p: Pagina): Promise<string> => p.locator('.tablero').getAttribute('data-fen');
const boton = (p: Pagina, n: string) => p.getByRole('button', { name: n, exact: true });

async function tocar(p: Pagina, c: Caso, s: string) {
  if (c.tactil) await casilla(p, s).tap();
  else await casilla(p, s).click();
}

async function mover(p: Pagina, c: Caso, j: Jugada, arrastrar = !c.tactil) {
  if (arrastrar) {
    const a = await casilla(p, j.from).boundingBox();
    const b = await casilla(p, j.to).boundingBox();
    await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await p.mouse.down();
    await p.mouse.move(a.x + a.width / 2 + 12, a.y + a.height / 2 + 12, { steps: 3 });
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
    await p.mouse.up();
    await p.waitForTimeout(80); // dnd-kit descarta los clics de los 50 ms posteriores al arrastre
  } else {
    await tocar(p, c, j.from);
    await tocar(p, c, j.to);
  }
  if (j.promotion) await p.getByRole('button', { name: { q: 'Dama', r: 'Torre', b: 'Alfil', n: 'Caballo' }[j.promotion], exact: true }).click();
}

async function resolver(p: Pagina, c: Caso, ej: Ejercicio) {
  const pos = posiciones.get(ej.posicion)!;
  const o = ej.objetivo;
  if (o.tipo === 'opcion') await p.locator('.opcion').nth(o.correcta).click();
  else if (o.tipo === 'casillas') {
    for (const s of o.correctas) await tocar(p, c, s);
    if (o.correctas.length > 1) await p.getByRole('button', { name: /^(Comprobar|Responder)$/ }).click();
  } else {
    if (pos.previa) await p.waitForTimeout(850);
    for (const j of solucionDe(ej, pos).jugadas) await mover(p, c, j);
  }
  await boton(p, 'Continuar').waitFor({ timeout: 5000 });
}

async function crearPerfil(p: Pagina, nombre: string) {
  await p.goto(URL_APP);
  await p.getByLabel('Tu nombre').fill(nombre);
  await boton(p, 'Crear perfil').click();
  await p.locator('.mapa').waitFor();
}

async function recorrer(navegador: any, c: Caso) {
  const contexto = await navegador.newContext({
    viewport: { width: c.ancho, height: c.alto }, hasTouch: c.tactil, isMobile: c.tactil, deviceScaleFactor: 2, locale: 'es-MX', acceptDownloads: true,
  });
  const p = await contexto.newPage();
  p.setDefaultTimeout(8000);
  const consola: string[] = [];
  p.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) consola.push(m.text()); });
  p.on('pageerror', (e: Error) => consola.push(e.message));
  const foto = (n: string, completa = false) => p.screenshot({ path: join(salida, `${c.nombre}-${n}.png`), fullPage: completa });
  const v = (t: string) => `${c.nombre}: ${t}`;

  await crearPerfil(p, 'Prueba');
  for (const l of lecciones) {
    await p.goto(`${URL_APP}#/leccion/${l.id}`);
    for (const [i, paso] of l.pasos.entries()) {
      if (paso.tipo === 'conclusion') {
        await p.locator('.cierre').waitFor();
        if (l.orden === 1) await foto('leccion-cierre');
        continue;
      }
      await p.locator('.pantalla h1').waitFor();
      const alto = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
      afirmar(alto[0] <= alto[1], v(`sin desborde horizontal en ${l.id}/${paso.id}`));
      if (paso.tipo === 'explicacion') {
        if (l.orden === 13) await foto('enroque-explicacion');
        await boton(p, 'Continuar').click();
        continue;
      }
      const ej = paso.ejercicio;
      const pos = posiciones.get(ej.posicion)!;

      if (l.orden === 2 && i === 0) {
        // Interrumpir a mitad del ejercicio y volver.
        await mover(p, c, { from: 'd4', to: 'd8' });
        const antes = await fenDe(p);
        await p.reload();
        await p.locator('.tablero').waitFor();
        afirmar((await fenDe(p)) === antes && antes.startsWith('3R4'), v('tras recargar a mitad del ejercicio, la torre sigue en d8'));
        await p.getByRole('button', { name: 'Guardar y salir' }).click();
        await p.locator('.mapa').waitFor();
        afirmar((await p.locator('.ahora').innerText()).includes('Lo dejaste en la pantalla 1'), v('inicio ofrece continuar donde quedó'));
        await p.getByRole('link', { name: 'Continuar' }).click();
        await mover(p, c, { from: 'd8', to: 'h8' });
        await boton(p, 'Continuar').click();
        continue;
      }
      if (l.orden === 10 && i === 2) {
        // Error, refutación, dos pistas y solución.
        await p.waitForTimeout(850);
        const fen = await fenDe(p);
        const buena = solucionDe(ej, pos).jugadas[0]!;
        const mala = abrir(fen).moves({ verbose: true }).find((m) => m.piece !== 'k' && !m.san.includes('#') && m.to !== buena.to)!;
        await mover(p, c, { from: mala.from, to: mala.to });
        await boton(p, 'Intentar de nuevo').waitFor();
        await p.waitForTimeout(1100);
        afirmar((await p.locator('.retro-mal').innerText()).length > 20, v('la jugada equivocada explica por qué falla'));
        await foto('error-refutacion');
        await boton(p, 'Intentar de nuevo').click();
        afirmar((await fenDe(p)) === fen, v('reintentar vuelve a la posición inicial'));
        await boton(p, 'Pista').click();
        afirmar((await boton(p, 'Ver solución').count()) === 0, v('no hay solución antes de la segunda pista'));
        await boton(p, 'Otra pista').click();
        afirmar((await boton(p, 'Ver solución').count()) === 1, v('la solución aparece tras dos pistas'));
        await p.waitForTimeout(300);
        await foto('pistas');
      }
      if (l.orden === 12 && i === 0) {
        const j = solucionDe(ej, pos).jugadas[0]!;
        await tocar(p, c, j.from); await tocar(p, c, j.to);
        await p.getByRole('dialog').waitFor();
        await foto('coronacion');
        await boton(p, 'Cancelar').click();
        afirmar((await fenDe(p)) === pos.fen, v('cancelar la coronación no mueve el peón'));
      }
      if (l.orden === 14 && i === 0) { await tocar(p, c, solucionDe(ej, pos).jugadas[0]!.from); await p.waitForTimeout(950); await tocar(p, c, solucionDe(ej, pos).jugadas[0]!.from); await p.waitForTimeout(100); await foto('al-paso-antes'); await tocar(p, c, solucionDe(ej, pos).jugadas[0]!.from); }
      if (l.orden === 1 && i === 0) await foto('leccion-inicio');

      try {
        await resolver(p, c, ej);
      } catch (e) {
        await foto('fallo');
        throw new Error(`${ej.id} (${ej.objetivo.tipo}) fen ${await fenDe(p)}: ${String(e).slice(0, 300)}`);
      }
      const fen = await fenDe(p);
      if (esDeJugada(ej.objetivo) || ej.objetivo.tipo === 'recorrido')
        afirmar(fen.split(' ')[0] === solucionDe(ej, pos).fen.split(' ')[0], v(`${ej.id} (${ej.objetivo.tipo}) deja el tablero esperado (${fen})`));
      if (i === 0) await p.waitForTimeout(300); // la animación termina antes de la captura
      if (l.orden === 1 && i === 0) await foto('leccion-resuelta');
      if (l.orden === 11 && i === 0) await foto('ahogado');
      if (l.orden === 12 && i === 0) await foto('coronacion-hecha');
      if (l.orden === 13 && i === 0) await foto('enroque-hecho');
      if (l.orden === 14 && i === 0) await foto('al-paso-hecho');
      await boton(p, 'Continuar').click();
    }
  }
  await p.getByRole('button', { name: 'Volver al inicio' }).click();
  await p.locator('.mapa').waitFor();
  afirmar((await p.locator('.nivel-cabeza').innerText()).includes('15 de 15'), v('las 15 lecciones quedan registradas'));
  await foto('inicio-completo', true);

  /* Examen: se sale a la mitad y se vuelve. */
  await p.goto(`${URL_APP}#/examen/0`);
  for (let n = 1; n <= 20; n++) {
    await p.getByRole('heading', { name: `Pregunta ${n} de 20` }).waitFor();
    if (n === 1) await foto('examen');
    if (n === 11) {
      await p.reload();
      await p.getByRole('heading', { name: 'Pregunta 11 de 20' }).waitFor();
      afirmar(true, v('el examen retoma la pregunta 11 al recargar'));
    }
    const id: string = await p.evaluate(async () => {
      const abrirDb = indexedDB.open('ajedrez-paso-a-paso');
      const d: IDBDatabase = await new Promise((r) => { abrirDb.onsuccess = () => r(abrirDb.result); });
      const q = d.transaction('sesiones').objectStore('sesiones').getAll();
      const s: any[] = await new Promise((r) => { q.onsuccess = () => r(q.result); });
      d.close();
      const e = s.find((x) => x.clave === 'examen:0');
      return e ? e.datos.orden[e.datos.indice] : '';
    });
    await resolver(p, c, enunciados.get(id)!);
    await boton(p, 'Continuar').click();
  }
  await p.locator('.cierre').waitFor();
  afirmar((await p.locator('.nota').innerText()).startsWith('20 de 20'), v('el examen perfecto da 20 de 20'));
  await foto('examen-resultado');

  /* Tema oscuro y texto muy grande. */
  await p.goto(`${URL_APP}#/ajustes`);
  await p.getByRole('radio', { name: 'Oscuro' }).check();
  await p.waitForTimeout(200);
  const bajada = p.waitForEvent('download');
  await boton(p, 'Guardar una copia').click();
  const copia = join(salida, `${c.nombre}-copia.json`);
  await (await bajada).saveAs(copia);
  await p.goto(`${URL_APP}#/leccion/0-05-caballo`);
  await p.locator('[data-square="a1"]').waitFor();
  await p.waitForTimeout(300);
  await foto('oscuro');

  /* Sin conexión: la app instalada abre y permite avanzar. */
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload();
  await contexto.setOffline(true);
  await p.reload();
  await p.locator('[data-square="a1"]').waitFor();
  const primero = lecciones[4]!.pasos[0]!;
  if (primero.tipo === 'practica') await resolver(p, c, primero.ejercicio);
  await p.reload();
  await boton(p, 'Continuar').waitFor();
  afirmar(true, v('sin conexión: abre, permite resolver y conserva el avance al recargar'));
  await contexto.setOffline(false);

  /* Restaurar la copia en un dispositivo vacío. */
  const otro = await navegador.newContext({ viewport: { width: c.ancho, height: c.alto } });
  const q = await otro.newPage();
  await q.goto(URL_APP);
  await q.locator('input[type=file]').setInputFiles(copia);
  await q.getByRole('dialog').waitFor();
  afirmar((await q.getByRole('dialog').innerText()).includes('15 lecciones'), v('la copia muestra un resumen antes de restaurar'));
  await q.getByRole('button', { name: 'Restaurar', exact: true }).click();
  await q.getByRole('button', { name: 'Prueba' }).click();
  await q.locator('.mapa').waitFor();
  afirmar((await q.locator('.nivel-cabeza').innerText()).includes('15 de 15'), v('la copia restaura el avance en otro navegador'));
  await otro.close();

  afirmar(consola.length === 0, v(`consola limpia${consola.length ? `: ${consola.slice(0, 3).join(' | ')}` : ''}`));
  await contexto.close();
}

/** Una lección completa solo con teclado. */
async function teclado(navegador: any) {
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await contexto.newPage();
  p.setDefaultTimeout(8000);
  await crearPerfil(p, 'Teclado');
  const l = lecciones[2]!;
  await p.goto(`${URL_APP}#/leccion/${l.id}`);
  const ira = async (s: string) => {
    let x = 'abcdefgh'.indexOf('e'), y = 4;
    await p.locator('.tablero').blur();
    await p.locator('.tablero').focus();
    await p.keyboard.press('ArrowUp'); // primer toque: muestra el cursor en e4
    const [tx, ty] = ['abcdefgh'.indexOf(s[0]!), Number(s[1])];
    while (x !== tx) { await p.keyboard.press(x < tx ? 'ArrowRight' : 'ArrowLeft'); x += x < tx ? 1 : -1; }
    while (y !== ty) { await p.keyboard.press(y < ty ? 'ArrowUp' : 'ArrowDown'); y += y < ty ? 1 : -1; }
    await p.keyboard.press('Enter');
  };
  for (const paso of l.pasos) {
    if (paso.tipo === 'conclusion') break;
    await p.locator('.pantalla h1').waitFor();
    if (paso.tipo !== 'explicacion') {
      const ej = paso.ejercicio;
      if (ej.objetivo.tipo === 'opcion') { await p.locator('.opcion').nth(ej.objetivo.correcta).focus(); await p.keyboard.press('Enter'); }
      else if (ej.objetivo.tipo === 'casillas') { for (const s of ej.objetivo.correctas) await ira(s); if (ej.objetivo.correctas.length > 1) { await boton(p, 'Comprobar').focus(); await p.keyboard.press('Enter'); } }
      else for (const j of solucionDe(ej, posiciones.get(ej.posicion)!).jugadas) { await ira(j.from); await ira(j.to); }
      if (paso.id === 'p1') await p.screenshot({ path: join(salida, 'teclado.png') });
    }
    await boton(p, 'Continuar').focus();
    await p.keyboard.press('Enter');
  }
  await p.locator('.cierre').waitFor();
  afirmar(true, 'teclado: una lección completa sin ratón');
  await contexto.close();
}

const navegador = await chromium.launch();
const casos: Caso[] = [
  { nombre: '390', ancho: 390, alto: 844, tactil: true },
  { nombre: '1280', ancho: 1280, alto: 800, tactil: false },
];
const r = await Promise.allSettled([...casos.map((c) => recorrer(navegador, c)), teclado(navegador)]);
for (const x of r) if (x.status === 'rejected') fallos.push(String(x.reason?.stack ?? x.reason).slice(0, 900));
await navegador.close();
console.log(`${hechos.length} comprobaciones correctas, ${fallos.length} fallos`);
for (const f of fallos) console.log('-', f);
process.exit(fallos.length ? 1 : 0);

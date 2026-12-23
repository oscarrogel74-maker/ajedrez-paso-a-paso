/** Lo que comparten las pruebas en navegador. Necesitan Playwright con Chromium instalado; no es dependencia del proyecto. */
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { inicioDe, type Jugada } from '../src/domain/board.ts';
import { siguienteJugada, solucionDe } from '../src/domain/judge.ts';
import type { Ejercicio, Posicion } from '../src/domain/schema.ts';
import { avanzarPaso, iniciarPaso } from '../src/domain/step.ts';
import { leerContenido } from '../scripts/validar/leer.ts';

export const { chromium } = createRequire(import.meta.url)('playwright');
export const URL_APP = process.env['APP'] ?? 'http://localhost:4173/';
export const { contenido } = leerContenido(join(import.meta.dirname, '../content'));
export const { posiciones } = contenido;
export const enunciados = new Map(contenido.examenes.flatMap((e) => e.secciones.flatMap((s) => s.ejercicios)).map((e) => [e.id, e]));

export type Pagina = any;
export interface Caso { nombre: string; ancho: number; alto: number; tactil: boolean }
export const fallos: string[] = [];
export const hechos: string[] = [];
export function afirmar(ok: boolean, que: string) {
  (ok ? hechos : fallos).push(que);
  if (!ok) console.log('  FALLO', que);
}

export const casilla = (p: Pagina, s: string) => p.locator(`[data-square="${s}"]`);
export const fenDe = (p: Pagina): Promise<string> => p.locator('.tablero').getAttribute('data-fen');
export const boton = (p: Pagina, n: string) => p.getByRole('button', { name: n, exact: true });

export async function tocar(p: Pagina, c: Caso, s: string) {
  if (c.tactil) await casilla(p, s).tap();
  else await casilla(p, s).click();
}

export async function mover(p: Pagina, c: Caso, j: Jugada, arrastrar = !c.tactil) {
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

/** Las jugadas del rival se muestran con una pausa: el tablero acepta la mía cuando ya está en esta posición. */
export const esperarFen = (p: Pagina, fen: string) =>
  p.waitForFunction((f: string) => document.querySelector('.tablero')?.getAttribute('data-fen') === f, fen, { timeout: 12_000 });

export async function resolver(p: Pagina, c: Caso, ej: Ejercicio, donde: Map<string, Posicion> = posiciones) {
  const pos = donde.get(ej.posicion)!;
  const o = ej.objetivo;
  await esperarFen(p, inicioDe(pos).fen);
  if (o.tipo === 'opcion') await p.locator('.opcion').nth(o.correcta).click();
  else if (o.tipo === 'casillas') {
    for (const s of o.correctas) await tocar(p, c, s);
    if (o.correctas.length > 1) await p.getByRole('button', { name: /^(Comprobar|Responder)$/ }).click();
  } else {
    if (o.tipo !== 'linea' && o.tipo !== 'tecnica') for (const j of solucionDe(ej, pos).jugadas) await mover(p, c, j);
    else
      for (let run = iniciarPaso(pos); run.estado === 'activo';) {
        const jugada = siguienteJugada(ej, pos, run)!;
        run = avanzarPaso(ej, pos, run, { tipo: 'mover', jugada });
        await mover(p, c, jugada);
        if (run.estado === 'activo') await esperarFen(p, run.fen);
      }
  }
  await boton(p, 'Continuar').waitFor({ timeout: 5000 });
}

export async function crearPerfil(p: Pagina, nombre: string) {
  await p.goto(URL_APP);
  await p.getByLabel('Tu nombre').fill(nombre);
  await boton(p, 'Crear perfil').click();
  await p.locator('.mapa').waitFor();
}

/** Escribe en la base de datos del navegador, como si el avance ya existiera. */
export async function sembrar(p: Pagina, almacen: string, filas: object[]) {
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
export const aprobado = (n: number) => ({ clave: `examen:${n}`, veces: 1, mejor: 1, aprobado: true, fecha: Date.now() });

export async function abrirCaso(navegador: any, salida: string, c: Caso, nombre: string) {
  const contexto = await navegador.newContext({ viewport: { width: c.ancho, height: c.alto }, hasTouch: c.tactil, isMobile: c.tactil, deviceScaleFactor: 2, locale: 'es-MX' });
  const p = await contexto.newPage();
  p.setDefaultTimeout(9000);
  const consola: string[] = [];
  p.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) consola.push(m.text()); });
  p.on('pageerror', (e: Error) => consola.push(e.message));
  await crearPerfil(p, nombre);
  const v = (t: string) => `${c.nombre} ${nombre}: ${t}`;
  return {
    p, contexto, v, consola,
    foto: (n: string, completa = false) => p.screenshot({ path: join(salida, `${c.nombre}-${n}.png`), fullPage: completa }),
    cerrar: async () => { afirmar(consola.length === 0, v(`consola limpia ${consola.slice(0, 3).join(' | ')}`)); await contexto.close(); },
  };
}

/** Pregunta en la que va el examen, o la prueba de ubicación, que está guardado. */
export const preguntaDe = (p: Pagina, nivel: number | 'ubicacion'): Promise<string> => p.evaluate(async (clave: string) => {
  const pedido = indexedDB.open('ajedrez-paso-a-paso');
  const d: IDBDatabase = await new Promise((r) => { pedido.onsuccess = () => r(pedido.result); });
  const q = d.transaction('sesiones').objectStore('sesiones').getAll();
  const s: any[] = await new Promise((r) => { q.onsuccess = () => r(q.result); });
  d.close();
  const e = s.find((x) => x.clave === clave);
  return e ? e.datos.orden[e.datos.indice] : '';
}, nivel === 'ubicacion' ? nivel : `examen:${nivel}`);

/** Termina con el resumen y el código de salida. */
export function informe(): never {
  console.log(`${hechos.length} comprobaciones correctas, ${fallos.length} fallos`);
  for (const f of fallos) console.log('-', f);
  process.exit(fallos.length ? 1 : 0);
}

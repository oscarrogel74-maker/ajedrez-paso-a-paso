/** Arrastre con el dedo, aviso de pausa, coordenadas, perfiles separados, notación y narración. */
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL_APP = process.env['APP'] ?? 'http://localhost:4173/';
let fallos = 0;
const afirmar = (ok: boolean, que: string) => { if (!ok) fallos++; console.log(ok ? 'bien ' : 'FALLO', que); };
const navegador = await chromium.launch();
async function nueva() {
  const p = await (await navegador.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage();
  p.setDefaultTimeout(6000);
  return p;
}
async function perfil(p: any, nombre: string) {
  await p.getByLabel('Tu nombre').fill(nombre);
  await p.getByRole('button', { name: 'Crear perfil', exact: true }).tap();
  await p.locator('.mapa').waitFor();
}
const fen = (p: any): Promise<string> => p.locator('.tablero').getAttribute('data-fen');

async function dedo() {
  const p = await nueva();
  await p.goto(URL_APP); await perfil(p, 'Uno');
  await p.goto(`${URL_APP}#/leccion/0-02-torre`);
  const cdp = await p.context().newCDPSession(p);
  const c = async (s: string) => { const b = await p.locator(`[data-square="${s}"]`).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const [a, b] = [await c('d4'), await c('d8')];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] });
  // Velocidad de una mano real (unos 160 ms): por debajo de 100 ms Chrome descarta el toque siguiente.
  for (let i = 1; i <= 8; i++) {
    await p.waitForTimeout(20);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x, y: a.y + ((b.y - a.y) * i) / 8 }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForTimeout(200);
  afirmar((await fen(p)).startsWith('3R4'), 'arrastrar con el dedo mueve la torre a d8');
  afirmar((await p.evaluate(() => scrollY)) === 0, 'arrastrar una pieza no desplaza la página');

  // Segundo perfil: progreso y ajustes propios.
  await p.goto(`${URL_APP}#/ajustes`);
  await p.getByRole('radio', { name: 'Inglés: Nf3' }).check();
  await p.getByRole('radio', { name: 'Muy grande' }).check();
  await p.getByRole('button', { name: 'Cambiar de perfil' }).tap();
  await p.getByRole('button', { name: 'Agregar perfil' }).tap();
  await perfil(p, 'Dos');
  afirmar(await p.getByRole('link', { name: 'Empezar', exact: true }).isVisible(), 'el segundo perfil empieza de cero');
  afirmar((await p.evaluate(() => document.documentElement.dataset['texto'])) === 'normal', 'el segundo perfil no hereda el tamaño de letra');
  await p.goto(`${URL_APP}#/leccion/0-15-notacion`);
  afirmar((await p.locator('.consigna').innerText()).includes('Cf3'), 'el segundo perfil lee en español (Cf3)');
  await p.goto(`${URL_APP}#/ajustes`);
  await p.getByRole('button', { name: 'Cambiar de perfil' }).tap();
  await p.getByRole('button', { name: 'Uno' }).tap();
  await p.locator('.mapa').waitFor();
  await p.goto(`${URL_APP}#/leccion/0-15-notacion`);
  afirmar((await p.locator('.consigna').innerText()).includes('Nf3'), 'el primer perfil conserva la notación en inglés (Nf3)');
  await p.goto(`${URL_APP}#/leccion/0-02-torre`);
  await p.locator('.tablero').waitFor();
  afirmar((await fen(p)).startsWith('3R4'), 'el primer perfil conserva su lección a medias');
}

async function pausa() {
  const p = await nueva();
  await p.clock.install();
  await p.goto(URL_APP); await perfil(p, 'Uno');
  await p.goto(`${URL_APP}#/leccion/0-02-torre`);
  await p.locator('.tablero').waitFor();
  await p.clock.runFor(9 * 60_000);
  afirmar((await p.getByText('Tu avance está guardado').count()) === 0, 'a los 9 minutos no hay aviso');
  await p.clock.runFor(70_000);
  afirmar(await p.getByText('Llevas 10 minutos').isVisible(), 'a los 10 minutos sugiere parar');
  await p.getByRole('button', { name: 'Seguir' }).tap();
  await p.clock.runFor(20 * 60_000);
  afirmar((await p.getByText('Llevas 10 minutos').count()) === 0, 'tras «Seguir» no insiste');
}

async function coordenadas() {
  const p = await nueva();
  await p.addInitScript(() => {
    const w = window as any; w.dicho = [];
    speechSynthesis.speak = (u: SpeechSynthesisUtterance) => { w.dicho.push(u.lang + '|' + u.text); };
  });
  await p.goto(URL_APP); await perfil(p, 'Uno');
  await p.goto(`${URL_APP}#/coordenadas`);
  for (let i = 0; i < 10; i++) {
    const s = await p.locator('.casilla-pedida').innerText();
    if (i === 0) {
      await p.locator(`[data-square="${s === 'a1' ? 'b2' : 'a1'}"]`).tap();
      afirmar((await p.locator('.retro').innerText()).includes(`columna ${s[0]}`), 'coordenadas: un error orienta y deja seguir');
    }
    if (i === 5) {
      await p.reload();
      afirmar((await p.getByText('Casilla 6 de 10').count()) === 1 || (await p.getByText('Casilla 6 de 10').waitFor().then(() => true)), 'coordenadas: retoma en la casilla 6');
    }
    await p.locator(`[data-square="${s}"]`).tap();
  }
  afirmar(await p.getByText('9 de 10 a la primera').isVisible(), 'coordenadas: cuenta 9 de 10');
  await p.goto(`${URL_APP}#/leccion/0-15-notacion`);
  await p.getByRole('button', { name: 'Escuchar esta pantalla' }).tap();
  const dicho: string[] = await p.evaluate(() => (window as any).dicho);
  afirmar(dicho.length === 1 && !/[{}]/.test(dicho[0]!) && /caballo/i.test(dicho[0]!), `narración: ${dicho[0]?.slice(0, 110)}…`);
}
const r = await Promise.allSettled([dedo(), pausa(), coordenadas()]);
for (const x of r) if (x.status === 'rejected') { fallos++; console.log('FALLO', String(x.reason).slice(0, 500)); }
await navegador.close();
process.exit(fallos ? 1 : 0);

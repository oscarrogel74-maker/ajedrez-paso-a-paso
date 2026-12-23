/** Mueve y recarga en el mismo instante, sin esperar a que termine la escritura. La jugada no debe perderse. */
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL_APP = process.env['APP'] ?? 'http://localhost:4173/';
const VECES = 24;
const navegador = await chromium.launch();
let perdidas = 0;
async function una() {
  const p = await (await navegador.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await p.goto(URL_APP);
  await p.getByLabel('Tu nombre').fill('Prueba');
  await p.getByRole('button', { name: 'Crear perfil', exact: true }).click();
  await p.locator('.mapa').waitFor();
  await p.goto(`${URL_APP}#/leccion/0-02-torre`);
  await p.locator('[data-square="d4"]').click();
  await p.locator('[data-square="d8"]').waitFor();
  await p.evaluate(() => {
    (document.querySelector('[data-square="d8"]') as HTMLElement).click();
    location.reload();
  });
  await p.waitForTimeout(400);
  await p.locator('.tablero').waitFor();
  if (!(await p.locator('.tablero').getAttribute('data-fen')).startsWith('3R4')) perdidas++;
  await p.context().close();
}
for (let i = 0; i < VECES; i += 6) await Promise.all(Array.from({ length: 6 }, una));
await navegador.close();
console.log(`${VECES} recargas inmediatas, ${perdidas} jugadas perdidas`);
process.exit(perdidas ? 1 : 0);

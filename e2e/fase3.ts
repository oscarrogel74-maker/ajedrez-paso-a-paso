/**
 * Niveles 3 a 5, sus exámenes y las partidas modelo, en 390 px (toques) y 1280 px (arrastre).
 * Uso: node e2e/fase3.ts <carpeta-de-capturas> [nivel3|nivel4|nivel5|examen|partidas], con la app compilada en marcha.
 */
import { abrir, deUci, inicioDe } from '../src/domain/board.ts';
import { siguienteJugada } from '../src/domain/judge.ts';
import { ejercicioDe } from '../src/domain/lesson.ts';
import { comoLeccion } from '../src/domain/partida.ts';
import { avanzarPaso, iniciarPaso } from '../src/domain/step.ts';
import { abrirCaso, afirmar, aprobado, boton, chromium, contenido, enunciados, esperarFen, fallos, fenDe, informe, mover, posiciones, preguntaDe, resolver, sembrar, URL_APP, type Caso } from './comun.ts';

const salida = process.argv[2] ?? '.';
const navegador = await chromium.launch();
/** Pantallas que se fotografían: antes de responder y resueltas. */
const FOTOS = new Set(['n3l01-p1', 'n3l02-e1', 'n4l04-e1', 'n4l08-p1', 'n5l03-p1', 'n5l04-p1', 'n5l06-e1']);

/** Una parte de las lecciones de un nivel, resueltas bien pantalla por pantalla. */
async function lecciones(c: Caso, nivel: number, parte: number, de: number) {
  const { p, v, foto, cerrar } = await abrirCaso(navegador, salida, c, `N${nivel}-${parte + 1}`);
  await sembrar(p, 'avances', Array.from({ length: nivel }, (_, i) => aprobado(i)));
  const todas = contenido.lecciones.filter((l) => l.nivel === nivel).toSorted((a, b) => a.orden - b.orden);
  const suyas = todas.filter((_, i) => i % de === parte);
  if (!parte) await foto(`inicio-nivel-${nivel}`, true);
  for (const l of suyas) {
    await p.goto(`${URL_APP}#/leccion/${l.id}`);
    for (const [i, paso] of l.pasos.entries()) {
      await p.locator(`.avance[aria-label="Pantalla ${i + 1} de ${l.pasos.length}"]`).waitFor();
      const [ancho, vista] = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
      afirmar(ancho <= vista, v(`sin desborde en ${l.id}/${paso.id}`));
      if (paso.tipo === 'conclusion') continue;
      const ej = ejercicioDe(paso);
      if (ej) {
        if (FOTOS.has(ej.id)) { await p.waitForTimeout(1100); await foto(`${ej.id}-antes`); }
        try { await resolver(p, c, ej); } catch (e) {
          await foto(`fallo-${ej.id}`);
          throw new Error(`${ej.id} (${ej.objetivo.tipo}) en ${await fenDe(p)}: ${String(e).slice(0, 200)}`);
        }
        if (FOTOS.has(ej.id)) { await p.waitForTimeout(300); await foto(`${ej.id}-resuelto`); }
      } else if (l.orden === 1) await foto(`${l.id}-${paso.id}`);
      await boton(p, 'Continuar').click();
    }
    afirmar(true, v(`${l.id} completa`));
  }
  await boton(p, 'Volver al inicio').click();
  await p.locator('.mapa').waitFor();
  afirmar((await p.locator('.nivel .nivel-cabeza').innerText()).includes(`${suyas.length} de ${todas.length}`), v('las lecciones quedan registradas'));
  await cerrar();
}

async function examen(c: Caso, nivel: number) {
  const { p, v, foto, cerrar } = await abrirCaso(navegador, salida, c, `Examen${nivel}`);
  await sembrar(p, 'avances', Array.from({ length: nivel }, (_, i) => aprobado(i)));
  await p.goto(`${URL_APP}#/examen/${nivel}`);
  for (let n = 1; n <= 20; n++) {
    await p.getByRole('heading', { name: `Pregunta ${n} de 20` }).waitFor();
    if (n === 8) { await p.reload(); await p.getByRole('heading', { name: 'Pregunta 8 de 20' }).waitFor(); }
    const id = await preguntaDe(p, nivel);
    try { await resolver(p, c, enunciados.get(id)!); } catch (e) { await foto(`fallo-${id}`); throw new Error(`${id} en ${await fenDe(p)}: ${String(e).slice(0, 200)}`); }
    await boton(p, 'Continuar').click();
  }
  await p.locator('.cierre').waitFor();
  const texto = await p.locator('.cierre').innerText();
  afirmar(texto.includes('20 de 20') && texto.includes(`Abriste el nivel ${nivel + 1}`), v('20 de 20 y abre el siguiente'));
  afirmar(texto.includes('en preparación') === (nivel === 5), v('solo avisa "en preparación" si el nivel siguiente no existe'));
  await cerrar();
}

/** Lo que cambia en esta fase cuando alguien se equivoca, prueba otra jugada buena o cierra a mitad de una línea. */
async function detalles(c: Caso) {
  const { p, contexto, v, foto, cerrar } = await abrirCaso(navegador, salida, c, 'Detalles');
  await sembrar(p, 'avances', Array.from({ length: 6 }, (_, i) => aprobado(i)));
  // Una apertura: otra jugada buena avisa sin contar error, y la línea se retoma a la mitad.
  const l = contenido.lecciones.find((x) => x.nivel === 3 && ejercicioDe(x.pasos[0]!)?.objetivo.tipo === 'linea')!;
  const ej = ejercicioDe(l.pasos[0]!)!;
  const pos = posiciones.get(ej.posicion)!;
  await p.goto(`${URL_APP}#/leccion/${l.id}`);
  await esperarFen(p, inicioDe(pos).fen);
  const tambien = ej.objetivo.tipo === 'linea' ? ej.objetivo.tambien?.[0]?.[0] : undefined;
  if (tambien) {
    await mover(p, c, deUci(abrir(inicioDe(pos).fen).move(tambien).lan));
    await p.getByText('también es buena, pero aquí seguimos la línea principal').waitFor();
    afirmar((await fenDe(p)) === inicioDe(pos).fen, v('otra jugada buena no se hace ni cuenta como error'));
    await foto('apertura-tambien');
  }
  let run = iniciarPaso(pos);
  const j = siguienteJugada(ej, pos, run)!;
  run = avanzarPaso(ej, pos, run, { tipo: 'mover', jugada: j });
  await mover(p, c, j);
  await p.reload();
  await esperarFen(p, run.fen);
  afirmar(true, v('la línea de apertura se retoma con la respuesta del rival ya hecha'));
  // Un final: ahogar al rey se refuta y se puede reintentar.
  const f = contenido.lecciones.find((x) => x.id === '5-04-rey-y-peon')!;
  const ef = ejercicioDe(f.pasos[0]!)!;
  await p.goto(`${URL_APP}#/leccion/${f.id}`);
  const ini = inicioDe(posiciones.get(ef.posicion)!).fen;
  await esperarFen(p, ini);
  await mover(p, c, deUci('e6d5'));
  await p.getByText('la victoria se escapa').waitFor();
  await p.waitForTimeout(1000);
  await foto('final-refutado');
  await boton(p, 'Intentar de nuevo').click();
  afirmar((await fenDe(p)) === ini, v('reintentar vuelve al inicio del final'));
  // Partidas: abrir, salir a la mitad, ver que quedó a medias y retomar sin conexión.
  await p.goto(`${URL_APP}#/partidas`);
  await p.locator('.partidas li').nth(9).waitFor();
  await foto('partidas', true);
  await p.goto(`${URL_APP}#/partida/morphy`);
  await boton(p, 'Continuar').click();
  await boton(p, 'Continuar').click();
  await p.getByRole('heading', { name: 'Adivina la jugada 1 de' }).waitFor();
  await boton(p, 'Guardar y salir').click();
  await p.getByText('A medias: sigue donde quedaste.').waitFor();
  await p.goto(`${URL_APP}#/`);
  await p.getByText('Tienes una partida a medias.').waitFor();
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload();
  await p.locator('.mapa').waitFor();
  await contexto.setOffline(true);
  await p.goto(`${URL_APP}#/partida/morphy`);
  await p.reload();
  await p.getByRole('heading', { name: 'Adivina la jugada 1 de' }).waitFor();
  afirmar(true, v('la partida se retoma en la misma pantalla, sin conexión'));
  await contexto.setOffline(false);
  await cerrar();
}

async function partidas(c: Caso, parte: number, de: number) {
  const { p, v, foto, cerrar } = await abrirCaso(navegador, salida, c, `Partidas-${parte + 1}`);
  for (const g of contenido.partidas.filter((_, i) => i % de === parte)) {
    const { leccion, posiciones: suyas } = comoLeccion(g);
    await p.goto(`${URL_APP}#/partida/${g.id}`);
    for (const [i, paso] of leccion.pasos.entries()) {
      await p.locator(`.avance[aria-label="Pantalla ${i + 1} de ${leccion.pasos.length}"]`).waitFor();
      const [ancho, vista] = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
      afirmar(ancho <= vista, v(`sin desborde en ${g.id}/${paso.id}`));
      if (paso.tipo === 'conclusion') continue;
      const ej = ejercicioDe(paso);
      try {
        // Las jugadas intermedias pasan solas; al final se ve la posición de la que habla el texto.
        await esperarFen(p, inicioDe(suyas.get(ej ? ej.posicion : (paso as { posicion: string }).posicion)!).fen);
        if (g.id === 'morphy' && (i === 4 || i === 8)) { await p.waitForTimeout(400); await foto(`partida-${i}`); }
        if (ej) await resolver(p, c, ej, suyas);
        if (g.id === 'morphy' && i === 8) { await p.waitForTimeout(300); await foto(`partida-${i}-resuelta`); }
      } catch (e) { await foto(`fallo-${g.id}`); throw new Error(`${g.id}/${paso.id} en ${await fenDe(p)}: ${String(e).slice(0, 200)}`); }
      await boton(p, 'Continuar').click();
    }
    await p.locator('.cierre').waitFor();
    afirmar(true, v(`${g.id} completa`));
  }
  await cerrar();
}

const casos: Caso[] = [
  { nombre: '390', ancho: 390, alto: 844, tactil: true },
  { nombre: '1280', ancho: 1280, alto: 800, tactil: false },
];
const solo = process.argv[3];
const partes = (n: number, f: (c: Caso, i: number, de: number) => Promise<void>) => Array.from({ length: n }, (_, i) => (c: Caso) => f(c, i, n));
const trabajos: [string, ((c: Caso) => Promise<void>)[]][] = [
  ['nivel3', partes(4, (c, i, de) => lecciones(c, 3, i, de))],
  ['nivel4', partes(3, (c, i, de) => lecciones(c, 4, i, de))],
  ['nivel5', [...partes(2, (c, i, de) => lecciones(c, 5, i, de)), detalles]],
  ['examen', [3, 4, 5].map((n) => (c: Caso) => examen(c, n))],
  ['partidas', partes(4, partidas)],
];
const r = await Promise.allSettled(casos.flatMap((c) => trabajos.filter(([n]) => !solo || n === solo).flatMap(([, fs]) => fs.map((f) => f(c)))));
for (const x of r) if (x.status === 'rejected') fallos.push(String(x.reason?.stack ?? x.reason).slice(0, 700));
await navegador.close();
informe();

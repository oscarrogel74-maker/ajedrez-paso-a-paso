import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { aUci, inicioDe } from '../src/domain/board.ts';
import { comoLeccion } from '../src/domain/partida.ts';
import type { Respuestas } from '../src/domain/schema.ts';
import { leerContenido } from './validar/leer.ts';
import { crearMotor } from './validar/motor.ts';
import { respuestaDe, sinCausa } from './validar/reglas.ts';

/** Escribe content/respuestas.json: la mejor respuesta del rival a cada error que no se castiga a simple vista. */
const dir = join(import.meta.dirname, '..', 'content');
const { contenido: c, errores } = leerContenido(dir);
if (errores.length) throw new Error(errores.join('\n'));
const motor = crearMotor(join(dir, 'motor-cache.json'));
const partidas = c.partidas.map(comoLeccion);
for (const p of partidas) for (const [id, pos] of p.posiciones) c.posiciones.set(id, pos);
const ejercicios = [
  ...partidas.flatMap(({ leccion }) => leccion.pasos.flatMap((p) => ('ejercicio' in p ? [p.ejercicio] : []))),
  ...c.lecciones.filter((l) => l.nivel > 0).flatMap((l) => l.pasos.flatMap((p) => ('ejercicio' in p ? [p.ejercicio] : []))),
  ...c.examenes.filter((x) => x.nivel > 0).flatMap((x) => x.secciones.flatMap((s) => s.ejercicios)),
];
const salida: Respuestas = {};
await Promise.all(ejercicios.map(async (ej) => {
  const pos = c.posiciones.get(ej.posicion)!;
  const { fen } = inicioDe(pos);
  const errores = sinCausa(ej, fen);
  if (!errores.length) return;
  const lineas = await motor.analizar(fen);
  for (const m of errores) {
    const r = respuestaDe(lineas.find((l) => l.uci === aUci(m)));
    if (r) (salida[pos.id] ??= {})[m.san] = r;
  }
}));
const orden = Object.keys(salida).sort();
writeFileSync(join(dir, 'respuestas.json'), '{\n' + orden.map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(salida[k])}`).join(',\n') + '\n}\n');
motor.guardar({ conservar: true });
console.log(`${orden.length} posiciones, ${Object.values(salida).reduce((a, r) => a + Object.keys(r).length, 0)} respuestas (${motor.nuevos()} análisis nuevos).`);

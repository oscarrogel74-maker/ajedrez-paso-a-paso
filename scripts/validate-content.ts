import { join } from 'node:path';
import { leerContenido } from './validar/leer.ts';
import { crearMotor } from './validar/motor.ts';
import { validar } from './validar/reglas.ts';

const dir = join(import.meta.dirname, '..', 'content');
const { contenido, errores } = leerContenido(dir);
const motor = crearMotor(join(dir, 'motor-cache.json'));
const r = errores.length ? { errores: [], resumen: {} } : await validar(contenido, motor.analizar);
motor.guardar();
const todos = [...errores, ...r.errores];
if (todos.length) {
  console.error(`Contenido con ${todos.length} problema(s):`);
  for (const e of todos) console.error(`  ✗ ${e}`);
  process.exit(1);
}
const s = r.resumen as Record<string, number>;
console.log(`Contenido válido: ${s.lecciones} lecciones, ${s.posiciones} posiciones, ${s.ejercicios} ejercicios.`);
console.log(`  ${s.calculadas} respuestas recalculadas con las reglas (${s.mates} mates en 1), ${s.motor} comparadas con Stockfish (${motor.nuevos()} análisis nuevos).`);
console.log(`  ${s.partidas} partidas modelo (${s.jugadasPartidas} medias jugadas) reproducidas.`);
console.log(`  ${s.problemas} problemas del entrenador y ${s.respuestas} respuestas guardadas, comprobados.`);

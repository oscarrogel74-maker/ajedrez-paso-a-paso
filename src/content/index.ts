import type { Concepto, Examen, Leccion, Posicion, Termino } from '../domain/schema.ts';

/* El contenido ya pasó por `validate:content` antes del build: aquí solo se carga. */
const lec = import.meta.glob<Leccion>('../../content/lecciones/**/*.json', { eager: true, import: 'default' });
const pos = import.meta.glob<Posicion[]>('../../content/posiciones/*.json', { eager: true, import: 'default' });
const exa = import.meta.glob<Examen>('../../content/examenes/*.json', { eager: true, import: 'default' });
import conceptosJson from '../../content/conceptos.json';
import glosarioJson from '../../content/glosario.json';

export const posiciones = new Map(Object.values(pos).flat().map((p) => [p.id, p]));
export const lecciones = Object.values(lec).sort((a, b) => a.nivel - b.nivel || a.orden - b.orden);
export const examenes = Object.values(exa);
export const conceptos = conceptosJson as Concepto[];
export const glosario = new Map((glosarioJson as Termino[]).map((t) => [t.id, t]));

/** Huella del contenido: si cambia, una sesión guardada vuelve al inicio de su pantalla. */
export function huella(x: Leccion | Examen): string {
  const usadas = JSON.stringify(x).match(/"posicion":"[^"]+"/g) ?? [];
  const s = JSON.stringify(x) + usadas.map((u) => JSON.stringify(posiciones.get(u.slice(12, -1)))).join('');
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export const NIVELES = [
  { n: 0, nombre: 'Fundamentos', resumen: 'Cómo se mueven las piezas y cómo termina una partida.' },
  { n: 1, nombre: 'Principiante', resumen: 'Valor de las piezas, capturas seguras y primeros mates.' },
  { n: 2, nombre: 'Táctica', resumen: 'Ataques dobles, clavadas y otros golpes.' },
  { n: 3, nombre: 'Aperturas', resumen: 'Las ideas detrás de las primeras jugadas.' },
  { n: 4, nombre: 'Estrategia', resumen: 'Cómo armar un plan según la posición.' },
  { n: 5, nombre: 'Finales', resumen: 'Ganar cuando quedan pocas piezas.' },
  { n: 6, nombre: 'Intermedio', resumen: 'Calcular, atacar y defender.' },
];

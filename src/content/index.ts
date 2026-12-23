import type { Concepto, Ejercicio, Examen, Leccion, Partida, Posicion, Problema, Respuestas, Termino } from '../domain/schema.ts';

/* El contenido ya pasó por `validate:content` antes del build: aquí solo se carga. */
const lec = import.meta.glob<Leccion>('../../content/lecciones/**/*.json', { eager: true, import: 'default' });
const pos = import.meta.glob<Posicion[]>('../../content/posiciones/*.json', { eager: true, import: 'default' });
const exa = import.meta.glob<Examen>('../../content/examenes/*.json', { eager: true, import: 'default' });
import conceptosJson from '../../content/conceptos.json';
import glosarioJson from '../../content/glosario.json';
import respuestasJson from '../../content/respuestas.json';

const respuestas = respuestasJson as Respuestas;
export const posiciones = new Map<string, Posicion>(Object.values(pos).flat().map((p) => [p.id, respuestas[p.id] ? { ...p, respuestas: respuestas[p.id]! } : p]));
export const lecciones = Object.values(lec).sort((a, b) => a.nivel - b.nivel || a.orden - b.orden);
export const examenes = Object.values(exa);
export const conceptos = conceptosJson as Concepto[];
export const glosario = new Map((glosarioJson as Termino[]).map((t) => [t.id, t]));

const deLecciones = new Map<string, Ejercicio>(lecciones.flatMap((l) => l.pasos.flatMap((p) => (p.tipo === 'ejercicio' ? [[p.ejercicio.id, p.ejercicio] as const] : []))));
/** Ejercicio de una lección con su posición, para repasarlo fuera de ella. */
export function ejercicioDeLeccion(id: string): { ej: Ejercicio; pos: Posicion } | null {
  const ej = deLecciones.get(id);
  const p = ej && posiciones.get(ej.posicion);
  return ej && p ? { ej, pos: p } : null;
}

/** Los problemas de táctica pesan más que el resto del contenido: se cargan al abrir una pantalla que los usa. */
export const cargarTactica = async (): Promise<Problema[]> => (await import('../../content/tactica.json')).default as Problema[];

/** Las partidas modelo también se cargan solo cuando se abren. */
const par = import.meta.glob<Partida[]>('../../content/partidas/todas.json', { import: 'default' });
export const cargarPartidas = async (): Promise<Partida[]> => (await Promise.all(Object.values(par).map((f) => f()))).flat();
export const respuestasDe = (id: string): Record<string, string> | undefined => respuestas[id];

/** Niveles que ya tienen lecciones y examen para este público. */
export const nivelesListos = (audience: Leccion['audience']): number[] => examenes.filter((x) => x.audience === audience).map((x) => x.nivel).sort((a, b) => a - b);

/** Huella del contenido: si cambia, una sesión guardada vuelve al inicio de su pantalla. */
export function huella(x: Leccion | Examen): string {
  const usadas = JSON.stringify(x).match(/"posicion":"[^"]+"/g) ?? [];
  // Sin las respuestas de Stockfish: solo cambian explicaciones, no invalidan una sesión a medias.
  const s = JSON.stringify(x) + usadas.map((u) => JSON.stringify({ ...posiciones.get(u.slice(12, -1)), respuestas: undefined })).join('');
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

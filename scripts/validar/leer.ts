import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { Apertura, Concepto, Examen, Leccion, Partida, Posicion, Problema, Respuestas, Termino, type Contenido } from '../../src/domain/schema.ts';

/** Lee /content y lo valida contra el esquema. Un archivo mal formado se reporta con su nombre y su campo. */
export function leerContenido(dir: string): { contenido: Contenido; errores: string[] } {
  const errores: string[] = [];
  const leer = <T>(ruta: string, esquema: z.ZodType<T>): T | null => {
    try {
      const r = esquema.safeParse(JSON.parse(readFileSync(join(dir, ruta), 'utf8')));
      if (r.success) return r.data;
      for (const i of r.error.issues) errores.push(`${ruta}: ${i.path.join('.')} ${i.message}`);
    } catch (e) {
      errores.push(`${ruta}: ${(e as Error).message}`);
    }
    return null;
  };
  const archivos = (sub: string) => readdirSync(join(dir, sub), { recursive: true }).map(String).filter((f) => f.endsWith('.json')).sort().map((f) => join(sub, f));
  const posiciones = new Map<string, Posicion>();
  for (const f of archivos('posiciones'))
    for (const p of leer(f, z.array(Posicion)) ?? []) {
      if (posiciones.has(p.id)) errores.push(`${f}: posición repetida ${p.id}`);
      posiciones.set(p.id, p);
    }
  const lista = <T>(sub: string, e: z.ZodType<T>) => archivos(sub).map((f) => leer(f, e)).filter((x): x is Awaited<T> => x !== null);
  return {
    errores,
    contenido: {
      posiciones,
      conceptos: leer('conceptos.json', z.array(Concepto)) ?? [],
      lecciones: lista('lecciones', Leccion) as Leccion[],
      examenes: lista('examenes', Examen) as Examen[],
      glosario: leer('glosario.json', z.array(Termino)) ?? [],
      tactica: leer('tactica.json', z.array(Problema)) ?? [],
      respuestas: leer('respuestas.json', Respuestas) ?? {},
      aperturas: leer('aperturas.json', z.array(Apertura)) ?? [],
      partidas: leer('partidas/todas.json', z.array(Partida)) ?? [],
    },
  };
}

import { lecciones } from '../content/index.ts';
import { agregarRepasos, listarIntentos, listarRepasos } from '../data/db.ts';
import type { Avance } from '../data/types.ts';
import { finDelDia, tarjetasDeLecciones, type Tarjeta } from '../domain/repaso.ts';

/** Tarjetas de repaso del perfil, con las que falten de lecciones ya terminadas. */
export async function cargarRepasos(perfilId: string, avances: Avance[]): Promise<{ tarjetas: Tarjeta[]; repasosHoy: number }> {
  const [previas, intentos] = await Promise.all([listarRepasos(perfilId), listarIntentos(perfilId)]);
  const terminadas = new Map(avances.filter((a) => a.clave.startsWith('leccion:')).map((a) => [a.clave.slice(8), a.fecha]));
  const nuevas = tarjetasDeLecciones(perfilId, lecciones, terminadas, intentos, previas);
  await agregarRepasos(nuevas);
  const hoy = finDelDia(Date.now()) - 86_400_000;
  return { tarjetas: [...previas, ...nuevas], repasosHoy: intentos.filter((i) => i.origen === 'repaso' && i.fecha > hoy).length };
}

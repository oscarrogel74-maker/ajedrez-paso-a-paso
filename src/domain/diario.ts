import type { Concepto, Leccion } from './schema.ts';

const DIA = 86_400_000;
/** Más atrás no cuenta: el diario habla de lo que cuesta ahora. */
export const VENTANA = 30;

/** Los temas del entrenador y de los exámenes que no se llaman igual que su concepto. */
const EQUIVALE: Record<string, string> = { colgada: 'colgadas', lineas: 'torre' };

export interface ErrorVisto {
  tema: string;
  fecha: number;
  /** false si salió bien: sirve para saber si el tema ya mejoró. */
  fallo: boolean;
}

export interface GrupoErrores {
  tema: string;
  nombre: string;
  nivel: number;
  errores: number;
  /** Veces seguidas que salió bien después del último error. */
  aciertosDespues: number;
  ultimo: number;
  leccion: Pick<Leccion, 'id' | 'titulo' | 'nivel'> | null;
}

interface IntentoVisto {
  tema: string;
  origen: string;
  errores: number;
  revelado: boolean;
  fecha: number;
}
interface JuegoVisto {
  fecha: number;
  momentos?: { tema: string | null }[] | undefined;
}

/** Junta lo que se falló en lecciones, exámenes, práctica y partidas contra la máquina. */
export function reunir(intentos: IntentoVisto[], juegos: JuegoVisto[]): ErrorVisto[] {
  return [
    // En las partidas modelo se adivina la jugada de otra persona: no acertar no es un error de tema.
    ...intentos.filter((i) => i.origen !== 'partida' && i.tema).map((i) => ({ tema: i.tema, fecha: i.fecha, fallo: i.errores > 0 || i.revelado })),
    ...juegos.flatMap((j) => (j.momentos ?? []).flatMap((m) => (m.tema ? [{ tema: m.tema, fecha: j.fecha, fallo: true }] : []))),
  ].map((e) => ({ ...e, tema: EQUIVALE[e.tema] ?? e.tema }));
}

/** Temas con errores recientes, del que más cuesta al que menos. */
export function agrupar(vistos: ErrorVisto[], conceptos: Concepto[], lecciones: Leccion[], audience: Leccion['audience'], ahora: number): GrupoErrores[] {
  const grupos = new Map<string, ErrorVisto[]>();
  for (const e of vistos) if (e.fecha > ahora - VENTANA * DIA) grupos.set(e.tema, [...(grupos.get(e.tema) ?? []), e]);
  return [...grupos].flatMap(([tema, es]) => {
    const c = conceptos.find((x) => x.id === tema);
    const fallos = es.filter((e) => e.fallo);
    if (!c || fallos.length === 0) return [];
    const ultimo = Math.max(...fallos.map((e) => e.fecha));
    const l = lecciones.find((x) => x.concepto === tema && x.audience === audience);
    return [{
      tema, nombre: c.nombre, nivel: c.nivel, errores: fallos.length, ultimo,
      aciertosDespues: es.filter((e) => !e.fallo && e.fecha > ultimo).length,
      leccion: l ? { id: l.id, titulo: l.titulo, nivel: l.nivel } : null,
    }];
  }).sort((a, b) => pendiente(b) - pendiente(a) || b.errores - a.errores || b.ultimo - a.ultimo);
}

/** Lo que falta por afianzar: cada acierto posterior compensa un error. */
export const pendiente = (g: Pick<GrupoErrores, 'errores' | 'aciertosDespues'>): number => Math.max(0, g.errores - g.aciertosDespues);

/** Lección que conviene repasar: la del tema más pendiente cuyo nivel esté abierto y no se haya repetido desde el último error. */
export function recomendar(grupos: GrupoErrores[], abierto: (nivel: number) => boolean, terminada: (leccionId: string) => number | undefined): GrupoErrores | null {
  return grupos.find((g) => g.leccion && pendiente(g) > 0 && abierto(g.leccion.nivel) && (terminada(g.leccion.id) ?? 0) < g.ultimo) ?? null;
}

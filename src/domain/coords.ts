/** Entrenador de coordenadas: diez casillas, sin reloj. */
export interface CoordRun {
  orden: string[];
  indice: number;
  aciertos: number;
  /** Última casilla equivocada en la pregunta actual. */
  error: string | null;
  negras: boolean;
  letras: boolean;
}

export type AccionCoord = { tipo: 'tocar'; casilla: string } | { tipo: 'girar' } | { tipo: 'letras' };

export const RONDA = 10;

export function iniciarCoord(azar: () => number, previo?: Pick<CoordRun, 'negras' | 'letras'>): CoordRun {
  const todas = Array.from({ length: 64 }, (_, i) => 'abcdefgh'[i % 8]! + (Math.floor(i / 8) + 1));
  for (let i = todas.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    [todas[i], todas[j]] = [todas[j]!, todas[i]!];
  }
  return { orden: todas.slice(0, RONDA), indice: 0, aciertos: 0, error: null, negras: previo?.negras ?? false, letras: previo?.letras ?? true };
}

export function avanzarCoord(r: CoordRun, a: AccionCoord): CoordRun {
  if (a.tipo === 'girar') return { ...r, negras: !r.negras };
  if (a.tipo === 'letras') return { ...r, letras: !r.letras };
  const meta = r.orden[r.indice];
  if (!meta) return r;
  if (a.casilla !== meta) return { ...r, error: a.casilla };
  return { ...r, indice: r.indice + 1, aciertos: r.aciertos + (r.error ? 0 : 1), error: null };
}

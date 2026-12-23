/** Plan de 15 minutos: 5 de repaso, 5 de lección y 5 de táctica. Cada día empieza de cero, sin rachas ni deudas. */
export const PARTES = ['repaso', 'leccion', 'tactica'] as const;
export type Parte = (typeof PARTES)[number];
export const META = 5 * 60_000;

export interface PlanDia {
  dia: string;
  /** Lo empezó con el botón del plan: solo entonces la app propone cambiar de parte. */
  activo: boolean;
  ms: Record<Parte, number>;
  /** Partes que se acabaron antes de los cinco minutos: ya no quedaba nada que hacer. */
  listas: Parte[];
  /** Partes en las que ya se propuso pasar a la siguiente. */
  avisadas: Parte[];
}

export function diaDe(ahora: number): string {
  const f = new Date(ahora);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
}

const nuevo = (dia: string): PlanDia => ({ dia, activo: false, ms: { repaso: 0, leccion: 0, tactica: 0 }, listas: [], avisadas: [] });
export const planDe = (guardado: PlanDia | undefined, ahora: number): PlanDia => (guardado?.dia === diaDe(ahora) ? guardado : nuevo(diaDe(ahora)));

export const hecha = (p: PlanDia, parte: Parte): boolean => p.listas.includes(parte) || p.ms[parte] >= META;
export const siguienteParte = (p: PlanDia): Parte | null => PARTES.find((x) => !hecha(p, x)) ?? null;
export const minutosDe = (p: PlanDia, parte: Parte): number => (hecha(p, parte) ? 5 : Math.floor(p.ms[parte] / 60_000));

export const sumar = (p: PlanDia, parte: Parte, ms: number): PlanDia => ({ ...p, ms: { ...p.ms, [parte]: p.ms[parte] + ms } });
export const completar = (p: PlanDia, parte: Parte): PlanDia => (p.listas.includes(parte) ? p : { ...p, listas: [...p.listas, parte] });
export const avisar = (p: PlanDia, parte: Parte): PlanDia => (p.avisadas.includes(parte) ? p : { ...p, avisadas: [...p.avisadas, parte] });

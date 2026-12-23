/** Un nivel se abre al aprobar el examen del anterior. El 0 siempre está abierto. */
type Avances = { get: (clave: string) => { aprobado: boolean } | undefined };

export const nivelAbierto = (n: number, avances: Avances): boolean => n === 0 || avances.get(`examen:${n - 1}`)?.aprobado === true;

/** El nivel que toca: el primero abierto sin aprobar o, si no queda ninguno, el último que existe. */
export function nivelActual(disponibles: number[], avances: Avances): number {
  return disponibles.find((n) => nivelAbierto(n, avances) && !avances.get(`examen:${n}`)?.aprobado) ?? disponibles.at(-1) ?? 0;
}

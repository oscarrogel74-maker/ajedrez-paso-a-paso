/** Un nivel se abre al aprobar el examen del anterior o al superarlo en la prueba de ubicación. El 0 siempre está abierto. */
type Avances = { get: (clave: string) => { aprobado: boolean } | undefined };

export const claveUbicacion = (n: number) => `ubicacion:${n}`;
const aprobado = (n: number, avances: Avances): boolean => avances.get(`examen:${n}`)?.aprobado === true;
export const ubicado = (n: number, avances: Avances): boolean => avances.get(claveUbicacion(n))?.aprobado === true;
const superado = (n: number, avances: Avances): boolean => aprobado(n, avances) || ubicado(n, avances);

export const nivelAbierto = (n: number, avances: Avances): boolean => n === 0 || superado(n - 1, avances);

/** El nivel que toca: el primero abierto sin superar o, si no queda ninguno, el último que existe. */
export function nivelActual(disponibles: number[], avances: Avances): number {
  return disponibles.find((n) => nivelAbierto(n, avances) && !superado(n, avances)) ?? disponibles.at(-1) ?? 0;
}

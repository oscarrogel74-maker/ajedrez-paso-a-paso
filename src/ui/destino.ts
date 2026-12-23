import { lecciones, NIVELES, nivelesListos } from '../content/index.ts';
import type { ExamenRun } from '../domain/exam.ts';
import type { LeccionRun } from '../domain/lesson.ts';
import { nivelActual } from '../domain/niveles.ts';
import type { UbicacionRun } from '../domain/ubicacion.ts';
import { useEstado, usePerfil } from './estado.tsx';

export interface Destino {
  ruta: string;
  titulo: string;
  detalle: string;
  boton: string;
}

/** Lo que toca ahora: primero lo que quedó a medias; si no hay nada, lo siguiente del nivel. */
export function useDestino(): Destino & { nivel: number } {
  const perfil = usePerfil();
  const { avances, sesiones } = useEstado();
  const nivel = nivelActual(nivelesListos(perfil.audience), avances);
  const con = (d: Destino) => ({ ...d, nivel });
  const suyas = lecciones.filter((l) => l.audience === perfil.audience);
  const ultima = [...sesiones.values()].filter((s) => s.clave.startsWith('leccion:') || s.clave.startsWith('examen:') || s.clave === 'ubicacion').sort((a, b) => b.fecha - a.fecha)[0];
  const enCurso = suyas.find((l) => ultima?.clave === `leccion:${l.id}`);
  if (enCurso) {
    const run = ultima!.datos as LeccionRun;
    return con({ ruta: `leccion/${enCurso.id}`, titulo: enCurso.titulo, detalle: `Lo dejaste en la pantalla ${run.indice + 1} de ${enCurso.pasos.length}.`, boton: 'Continuar' });
  }
  if (ultima?.clave.startsWith('examen:')) {
    const run = ultima.datos as ExamenRun;
    return con({ ruta: `examen/${run.nivel}`, titulo: `Examen de ${NIVELES[run.nivel]!.nombre}`, detalle: `Lo dejaste en la pregunta ${run.indice + 1} de ${run.orden.length}.`, boton: 'Continuar' });
  }
  if (ultima?.clave === 'ubicacion') {
    const run = ultima.datos as UbicacionRun;
    return con({ ruta: 'ubicacion', titulo: 'Prueba de ubicación', detalle: `La dejaste en ${NIVELES[run.nivel]!.nombre}, pregunta ${run.indice + 1}.`, boton: 'Continuar' });
  }
  const siguiente = suyas.find((l) => l.nivel === nivel && !avances.has(`leccion:${l.id}`));
  if (avances.get(`examen:${nivel}`)?.aprobado)
    return con({ ruta: 'tactica', titulo: 'Practica tu táctica', detalle: 'Terminaste las lecciones. Con la táctica, el repaso y tus partidas sigues mejorando.', boton: 'Practicar' });
  if (siguiente) return con({ ruta: `leccion/${siguiente.id}`, titulo: siguiente.titulo, detalle: `Unos ${siguiente.minutos} minutos.`, boton: suyas.some((l) => avances.has(`leccion:${l.id}`)) ? 'Seguir' : 'Empezar' });
  return con({ ruta: `examen/${nivel}`, titulo: `Examen de ${NIVELES[nivel]!.nombre}`, detalle: '20 preguntas. Puedes pausar y volver.', boton: 'Hacer el examen' });
}

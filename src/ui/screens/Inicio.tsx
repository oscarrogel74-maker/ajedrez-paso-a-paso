import { lecciones, NIVELES, nivelesListos } from '../../content/index.ts';
import type { ExamenRun } from '../../domain/exam.ts';
import type { LeccionRun } from '../../domain/lesson.ts';
import { nivelAbierto, nivelActual } from '../../domain/niveles.ts';
import { pendientes } from '../../domain/repaso.ts';
import { Mapa } from '../components/Mapa.tsx';
import { Marco } from '../components/Marco.tsx';
import { useEstado, usePerfil } from '../estado.tsx';
import { cuandoVuelve } from './Repaso.tsx';

interface Destino {
  ruta: string;
  titulo: string;
  detalle: string;
  boton: string;
}

/** Lo que toca ahora: primero lo que quedó a medias; si no hay nada, lo siguiente del nivel. */
function useDestino(nivel: number): Destino {
  const perfil = usePerfil();
  const { avances, sesiones } = useEstado();
  const suyas = lecciones.filter((l) => l.audience === perfil.audience);
  const ultima = [...sesiones.values()].filter((s) => s.clave.startsWith('leccion:') || s.clave.startsWith('examen:')).sort((a, b) => b.fecha - a.fecha)[0];
  const enCurso = suyas.find((l) => ultima?.clave === `leccion:${l.id}`);
  if (enCurso) {
    const run = ultima!.datos as LeccionRun;
    return { ruta: `leccion/${enCurso.id}`, titulo: enCurso.titulo, detalle: `Lo dejaste en la pantalla ${run.indice + 1} de ${enCurso.pasos.length}.`, boton: 'Continuar' };
  }
  if (ultima?.clave.startsWith('examen:')) {
    const run = ultima.datos as ExamenRun;
    return { ruta: `examen/${run.nivel}`, titulo: `Examen de ${NIVELES[run.nivel]!.nombre}`, detalle: `Lo dejaste en la pregunta ${run.indice + 1} de ${run.orden.length}.`, boton: 'Continuar' };
  }
  const siguiente = suyas.find((l) => l.nivel === nivel && !avances.has(`leccion:${l.id}`));
  if (avances.get(`examen:${nivel}`)?.aprobado)
    return { ruta: 'tactica', titulo: 'Practica tu táctica', detalle: 'Aprobaste todos los niveles listos. El siguiente está en preparación.', boton: 'Practicar' };
  if (siguiente) return { ruta: `leccion/${siguiente.id}`, titulo: siguiente.titulo, detalle: `Unos ${siguiente.minutos} minutos.`, boton: suyas.some((l) => avances.has(`leccion:${l.id}`)) ? 'Seguir' : 'Empezar' };
  return { ruta: `examen/${nivel}`, titulo: `Examen de ${NIVELES[nivel]!.nombre}`, detalle: '20 preguntas. Puedes pausar y volver.', boton: 'Hacer el examen' };
}

export function Inicio() {
  const perfil = usePerfil();
  const { avances, sesiones, tarjetas, repasosHoy } = useEstado();
  const partidaAMedias = [...sesiones.keys()].some((k) => k.startsWith('partida:'));
  const listos = nivelesListos(perfil.audience);
  const nivel = nivelActual(listos, avances);
  const destino = useDestino(nivel);
  const paraHoy = pendientes(tarjetas, Date.now(), repasosHoy).length;

  return (
    <Marco>
      <div className="inicio">
        <section className="ahora" aria-labelledby="ahora-titulo">
          <h1 id="ahora-titulo">{destino.titulo}</h1>
          <p>{destino.detalle}</p>
          <a className="boton" href={`#/${destino.ruta}`}>{destino.boton}</a>
        </section>

        <Mapa nivel={nivel} actual={destino.ruta} />

        <nav className="herramientas" aria-label="Práctica y consulta">
          <a href="#/repaso"><strong>Repaso</strong><span>{
            paraHoy > 0 ? `Tienes ${paraHoy} ${paraHoy === 1 ? 'posición' : 'posiciones'} para hoy.`
            : tarjetas.length === 0 ? 'Las posiciones de tus lecciones vuelven aquí antes de que las olvides.'
            : cuandoVuelve(tarjetas, repasosHoy)}</span></a>
          <a href="#/tactica"><strong>Entrenador de táctica</strong><span>Problemas de partidas reales, por tema y dificultad.</span></a>
          <a href="#/partidas"><strong>Partidas modelo</strong><span>{partidaAMedias ? 'Tienes una partida a medias.' : 'Diez partidas clásicas, explicadas. Adivina las jugadas clave.'}</span></a>
          <a href="#/coordenadas"><strong>Coordenadas</strong><span>Encuentra casillas por su nombre, sin reloj.</span></a>
          <a href="#/glosario"><strong>Glosario</strong><span>Cada término, explicado en una frase.</span></a>
          <a href="#/ajustes"><strong>Ajustes y copia de seguridad</strong><span>Tema, letra, voz, notación y perfiles.</span></a>
        </nav>

        <section className="proximos" aria-labelledby="proximos-titulo">
          <h2 id="proximos-titulo">Todos los niveles</h2>
          <ol>
            {NIVELES.map((n) => {
              const listo = listos.includes(n.n);
              const abierto = listo && nivelAbierto(n.n, avances);
              return (
                <li key={n.n}>
                  {abierto ? <a href={`#/nivel/${n.n}`}><strong>{n.nombre}</strong></a> : <strong>{n.nombre}</strong>}
                  <span>{avances.get(`examen:${n.n}`)?.aprobado ? 'Aprobado. Puedes volver a sus lecciones cuando quieras.'
                    : abierto ? n.resumen : listo ? `Se abre al aprobar el examen de ${NIVELES[n.n - 1]!.nombre}.` : `${n.resumen} En preparación.`}</span>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </Marco>
  );
}

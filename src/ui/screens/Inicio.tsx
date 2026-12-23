import { NIVELES, nivelesListos } from '../../content/index.ts';
import type { JugarRun } from '../../domain/juego.ts';
import { nivelAbierto, ubicado } from '../../domain/niveles.ts';
import { pendientes } from '../../domain/repaso.ts';
import { Mapa } from '../components/Mapa.tsx';
import { Marco } from '../components/Marco.tsx';
import { PlanHoy } from '../components/Plan.tsx';
import { useDestino } from '../destino.ts';
import { useEstado, usePerfil } from '../estado.tsx';
import { cuandoVuelve } from './Repaso.tsx';

export function Inicio() {
  const perfil = usePerfil();
  const { avances, sesiones, tarjetas, repasosHoy } = useEstado();
  const partidaAMedias = [...sesiones.keys()].some((k) => k.startsWith('partida:'));
  const listos = nivelesListos(perfil.audience);
  const destino = useDestino();
  const { nivel } = destino;
  const juego = (sesiones.get('juego')?.datos as JugarRun | undefined)?.juego;
  const paraHoy = pendientes(tarjetas, Date.now(), repasosHoy).length;

  return (
    <Marco>
      <div className="inicio">
        <section className="ahora" aria-labelledby="ahora-titulo">
          <h1 id="ahora-titulo">{destino.titulo}</h1>
          <p>{destino.detalle}</p>
          <a className="boton" href={`#/${destino.ruta}`}>{destino.boton}</a>
        </section>

        {avances.size === 0 && destino.ruta !== 'ubicacion' && (
          <p className="ayuda">¿Ya sabes jugar? <a href="#/ubicacion">Haz la prueba de ubicación</a> y empieza en tu nivel. Es opcional.</p>
        )}

        <PlanHoy />

        <Mapa nivel={nivel} actual={destino.ruta} />

        <nav className="herramientas" aria-label="Práctica y consulta">
          <a href="#/repaso"><strong>Repaso</strong><span>{
            paraHoy > 0 ? `Tienes ${paraHoy} ${paraHoy === 1 ? 'posición' : 'posiciones'} para hoy.`
            : tarjetas.length === 0 ? 'Las posiciones de tus lecciones vuelven aquí antes de que las olvides.'
            : cuandoVuelve(tarjetas, repasosHoy)}</span></a>
          <a href="#/tactica"><strong>Entrenador de táctica</strong><span>Problemas de partidas reales, por tema y dificultad.</span></a>
          <a href="#/jugar"><strong>Jugar contra la máquina</strong><span>{juego && !juego.fin ? 'Tienes una partida a medias.' : 'Seis niveles. Después, la app revisa la partida contigo.'}</span></a>
          <a href="#/diario"><strong>Diario de errores</strong><span>Lo que más te cuesta, por tema, y qué lección repasar.</span></a>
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
                    : ubicado(n.n, avances) ? 'Lo superaste en la prueba de ubicación. Sus lecciones siguen aquí.'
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

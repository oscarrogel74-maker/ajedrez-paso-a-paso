import { examenes, lecciones, NIVELES } from '../../content/index.ts';
import { Pieza } from '../board/Pieza.tsx';
import { useEstado, usePerfil } from '../estado.tsx';

/** El nivel es un tablero de cuatro columnas: cada lección es una casilla y, al terminarla, su pieza queda puesta. */
export function Mapa({ nivel, actual, titulo = true }: { nivel: number; actual?: string; titulo?: boolean }) {
  const perfil = usePerfil();
  const { avances, sesiones } = useEstado();
  const suyas = lecciones.filter((l) => l.audience === perfil.audience && l.nivel === nivel);
  const hecha = (id: string) => avances.has(`leccion:${id}`);
  const aprobado = avances.get(`examen:${nivel}`)?.aprobado;
  const tono = (i: number) => ((Math.floor(i / 4) + i) % 2 ? 'oscura' : 'clara');
  const cuenta = <p>{suyas.filter((l) => hecha(l.id)).length} de {suyas.length} lecciones</p>;
  return (
    <section className="nivel" aria-label={`Nivel ${nivel}: ${NIVELES[nivel]!.nombre}`}>
      {titulo ? <div className="nivel-cabeza"><h2>Nivel {nivel}: {NIVELES[nivel]!.nombre}</h2>{cuenta}</div> : cuenta}
      <ol className="mapa">
        {suyas.map((l, i) => {
          const lista = hecha(l.id);
          // El nombre hablado empieza por el visible: así también se abre con control por voz.
          const abierta = sesiones.has(`leccion:${l.id}`);
          return (
            <li key={l.id} data-tono={tono(i)} data-actual={(!lista && actual === `leccion/${l.id}`) || undefined}>
              <a href={`#/leccion/${l.id}`} aria-label={`${l.corto}. Lección ${l.orden}: ${l.titulo}${lista ? ', terminada' : abierta ? ', empezada' : ''}`}>
                <span className="mapa-pieza">{lista && <Pieza codigo={l.pieza} />}</span>
                <span className="mapa-nombre">{l.corto}</span>
              </a>
            </li>
          );
        })}
        {examenes.some((x) => x.nivel === nivel && x.audience === perfil.audience) && (
          <li data-tono={tono(suyas.length)} data-actual={actual === `examen/${nivel}` || undefined}>
            <a href={`#/examen/${nivel}`} aria-label={`Examen del nivel${aprobado ? ', aprobado' : ''}`}>
              <span className="mapa-pieza">{aprobado && <Pieza codigo="wK" />}</span>
              <span className="mapa-nombre">Examen</span>
            </a>
          </li>
        )}
      </ol>
      {!aprobado && <p className="ayuda">¿Ya sabes algo de esto? Puedes hacer el examen cuando quieras: con 16 de 20 pasas de nivel.</p>}
    </section>
  );
}

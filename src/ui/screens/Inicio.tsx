import { examenes, lecciones, NIVELES } from '../../content/index.ts';
import type { ExamenRun } from '../../domain/exam.ts';
import type { LeccionRun } from '../../domain/lesson.ts';
import { Pieza } from '../board/Pieza.tsx';
import { Marco } from '../components/Marco.tsx';
import { useEstado, usePerfil } from '../estado.tsx';

/** El nivel es un tablero de 4×4: cada lección es una casilla y, al terminarla, su pieza queda puesta. */
export function Inicio() {
  const perfil = usePerfil();
  const { avances, sesiones } = useEstado();
  const nivel = NIVELES[0]!;
  const suyas = lecciones.filter((l) => l.audience === perfil.audience && l.nivel === nivel.n);
  const hecha = (id: string) => avances.has(`leccion:${id}`);
  const examen = avances.get(`examen:${nivel.n}`);
  const hechas = suyas.filter((l) => hecha(l.id)).length;

  const ultima = [...sesiones.values()].filter((s) => s.clave.startsWith('leccion:') || s.clave.startsWith('examen:')).sort((a, b) => b.fecha - a.fecha)[0];
  const siguiente = suyas.find((l) => !hecha(l.id));
  const enCurso = ultima?.clave.startsWith('leccion:') ? suyas.find((l) => ultima.clave === `leccion:${l.id}`) : undefined;

  let destino: { href: string; titulo: string; detalle: string; boton: string };
  if (enCurso) {
    const run = ultima!.datos as LeccionRun;
    destino = { href: `#/leccion/${enCurso.id}`, titulo: enCurso.titulo, detalle: `Lo dejaste en la pantalla ${run.indice + 1} de ${enCurso.pasos.length}.`, boton: 'Continuar' };
  } else if (ultima?.clave.startsWith('examen:')) {
    const run = ultima.datos as ExamenRun;
    destino = { href: `#/examen/${run.nivel}`, titulo: `Examen de ${nivel.nombre}`, detalle: `Lo dejaste en la pregunta ${run.indice + 1} de ${run.orden.length}.`, boton: 'Continuar' };
  } else if (siguiente) {
    destino = { href: `#/leccion/${siguiente.id}`, titulo: siguiente.titulo, detalle: `Unos ${siguiente.minutos} minutos.`, boton: hechas === 0 ? 'Empezar' : 'Seguir' };
  } else if (!examen?.aprobado) {
    destino = { href: `#/examen/${nivel.n}`, titulo: `Examen de ${nivel.nombre}`, detalle: '20 preguntas. Puedes pausar y volver.', boton: 'Hacer el examen' };
  } else {
    destino = { href: '#/coordenadas', titulo: 'Entrena las coordenadas', detalle: 'Terminaste el nivel. El siguiente está en preparación.', boton: 'Entrenar' };
  }

  return (
    <Marco>
      <div className="inicio">
        <section className="ahora" aria-labelledby="ahora-titulo">
          <h1 id="ahora-titulo">{destino.titulo}</h1>
          <p>{destino.detalle}</p>
          <a className="boton" href={destino.href}>{destino.boton}</a>
        </section>

        <section className="nivel" aria-labelledby="nivel-titulo">
          <div className="nivel-cabeza">
            <h2 id="nivel-titulo">Nivel {nivel.n}: {nivel.nombre}</h2>
            <p>{hechas} de {suyas.length} lecciones</p>
          </div>
          <ol className="mapa">
            {suyas.map((l, i) => {
              const lista = hecha(l.id);
              const abierta = sesiones.has(`leccion:${l.id}`);
              const actual = !lista && destino.href.endsWith(l.id);
              return (
                <li key={l.id} data-tono={(Math.floor(i / 4) + i) % 2 ? 'oscura' : 'clara'} data-actual={actual || undefined}>
                  <a href={`#/leccion/${l.id}`} aria-label={`Lección ${l.orden}: ${l.titulo}${lista ? ', terminada' : abierta ? ', empezada' : ''}`}>
                    <span className="mapa-pieza">{lista && <Pieza codigo={l.pieza} />}</span>
                    <span className="mapa-nombre">{l.corto}</span>
                  </a>
                </li>
              );
            })}
            {examenes.some((x) => x.nivel === nivel.n && x.audience === perfil.audience) && (
              <li data-tono="clara" data-actual={destino.href.includes('examen') || undefined}>
                <a href={`#/examen/${nivel.n}`} aria-label={`Examen del nivel${examen?.aprobado ? ', aprobado' : ''}`}>
                  <span className="mapa-pieza">{examen?.aprobado && <Pieza codigo="wK" />}</span>
                  <span className="mapa-nombre">Examen</span>
                </a>
              </li>
            )}
          </ol>
          <p className="ayuda">¿Ya sabes algo de esto? Puedes hacer el examen cuando quieras: con 16 de 20 pasas de nivel.</p>
        </section>

        <nav className="herramientas" aria-label="Práctica y consulta">
          <a href="#/coordenadas"><strong>Coordenadas</strong><span>Encuentra casillas por su nombre, sin reloj.</span></a>
          <a href="#/glosario"><strong>Glosario</strong><span>Cada término, explicado en una frase.</span></a>
          <a href="#/ajustes"><strong>Ajustes y copia de seguridad</strong><span>Tema, letra, voz, notación y perfiles.</span></a>
        </nav>

        <section className="proximos" aria-labelledby="proximos-titulo">
          <h2 id="proximos-titulo">Los siguientes niveles</h2>
          <ol start={1}>
            {NIVELES.slice(1).map((n) => <li key={n.n}><strong>{n.nombre}</strong><span>{n.resumen}</span></li>)}
          </ol>
          <p className="ayuda">Están en preparación.</p>
        </section>
      </div>
    </Marco>
  );
}

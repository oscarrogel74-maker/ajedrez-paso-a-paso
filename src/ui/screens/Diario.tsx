import { useEffect, useState } from 'react';
import { conceptos, lecciones, NIVELES } from '../../content/index.ts';
import { listarIntentos, listarJuegos } from '../../data/db.ts';
import { agrupar, pendiente, recomendar, reunir, VENTANA, type GrupoErrores } from '../../domain/diario.ts';
import { nivelAbierto } from '../../domain/niveles.ts';
import { Marco } from '../components/Marco.tsx';
import { useEstado, usePerfil } from '../estado.tsx';

const veces = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export function Diario() {
  const perfil = usePerfil();
  const { avances } = useEstado();
  const [grupos, setGrupos] = useState<GrupoErrores[] | null>(null);
  useEffect(() => {
    let vivo = true;
    void Promise.all([listarIntentos(perfil.id), listarJuegos(perfil.id)]).then(([intentos, juegos]) => {
      if (vivo) setGrupos(agrupar(reunir(intentos, juegos), conceptos, lecciones, perfil.audience, Date.now()));
    });
    return () => { vivo = false; };
  }, [perfil.id, perfil.audience]);
  if (!grupos) return <main className="contenido" aria-busy="true" />;
  const abierto = (n: number) => nivelAbierto(n, avances);
  const consejo = recomendar(grupos, abierto, (id) => avances.get(`leccion:${id}`)?.fecha);
  const activos = grupos.filter((g) => pendiente(g) > 0);
  const mejoraron = grupos.filter((g) => pendiente(g) === 0);
  const fila = (g: GrupoErrores) => (
    <li key={g.tema}>
      {g.leccion && abierto(g.leccion.nivel) ? <a href={`#/leccion/${g.leccion.id}`}>{g.nombre}</a> : <strong>{g.nombre}</strong>}
      <p className="ayuda">{veces(g.errores, 'error', 'errores')}{g.aciertosDespues > 0 && ` y, después, ${veces(g.aciertosDespues, 'acierto', 'aciertos')}`}.
        {g.leccion && !abierto(g.leccion.nivel) && ` Lo verás en el nivel ${g.nivel}, ${NIVELES[g.nivel]!.nombre}.`}</p>
    </li>
  );
  return (
    <Marco titulo="Diario de errores">
      <div className="ajustes">
        {grupos.length === 0
          ? <p>Aquí se juntan por tema los errores de tus lecciones, tu práctica y tus partidas de los últimos {VENTANA} días. Todavía no hay ninguno.</p>
          : <p>Lo que más te costó en los últimos {VENTANA} días. Un acierto posterior compensa un error.</p>}
        {consejo && (
          <section className="partidas-seccion" aria-labelledby="consejo-titulo">
            <h2 id="consejo-titulo">Te conviene repasar: {consejo.leccion!.titulo}</h2>
            <div className="acciones"><a className="boton" href={`#/leccion/${consejo.leccion!.id}`}>Abrir la lección</a></div>
          </section>
        )}
        {activos.length > 0 && <section className="partidas-seccion" aria-labelledby="activos-titulo"><h2 id="activos-titulo">Por tema</h2><ol className="partidas">{activos.map(fila)}</ol></section>}
        {mejoraron.length > 0 && <section className="partidas-seccion" aria-labelledby="mejor-titulo"><h2 id="mejor-titulo">Ya van mejor</h2><ol className="partidas">{mejoraron.map(fila)}</ol></section>}
      </div>
    </Marco>
  );
}

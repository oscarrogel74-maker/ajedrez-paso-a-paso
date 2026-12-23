import { useMemo, useState } from 'react';
import { examenes, huella, NIVELES, posiciones } from '../../content/index.ts';
import { registrarAvance, registrarIntento } from '../../data/db.ts';
import { claveUbicacion, nivelActual } from '../../domain/niveles.ts';
import type { AccionPaso } from '../../domain/step.ts';
import { avanzarUbicacion, iniciarUbicacion, POR_NIVEL, preguntaUbicacion, type AccionUbicacion, type CtxUbicacion, type UbicacionRun } from '../../domain/ubicacion.ts';
import { Ejercitar } from '../components/Ejercitar.tsx';
import { Cerrar, Marco } from '../components/Marco.tsx';
import { useEnfoque } from '../enfoque.ts';
import { useEstado, useMotor, usePerfil } from '../estado.tsx';
import { ir } from '../ruta.ts';

/** Prueba opcional: sube de nivel en nivel y se detiene donde conviene empezar. */
export function Ubicacion() {
  const perfil = usePerfil();
  const { avances, sesiones } = useEstado();
  const [empezada, setEmpezada] = useState(sesiones.has('ubicacion'));
  // El último nivel no se salta: es a donde lleva la prueba.
  const ctx = useMemo<CtxUbicacion>(() => {
    const suyos = examenes.filter((x) => x.audience === perfil.audience).sort((a, b) => a.nivel - b.nivel).slice(0, -1);
    return { examenes: suyos, version: suyos.map(huella).join('-'), posiciones };
  }, [perfil.audience]);
  // Se fija al entrar: al terminar, los avances nuevos no deben mover el punto de partida.
  const [desde] = useState(() => nivelActual([...ctx.examenes.map((x) => x.nivel), ctx.examenes.length], avances));
  if (!ctx.examenes.some((x) => x.nivel === desde))
    return <Marco titulo="Prueba de ubicación"><p>Ya abriste todos los niveles: no te hace falta.</p></Marco>;
  if (!empezada)
    return (
      <Marco titulo="Prueba de ubicación">
        <p>Sirve para empezar en el nivel que te conviene. Hay hasta {POR_NIVEL} preguntas por nivel y termina en tu segundo error de un mismo nivel.</p>
        <p>Si algo no lo sabes, dilo: es mejor que adivinar. Puedes pausar cuando quieras.</p>
        <div className="acciones">
          <button type="button" className="boton" onClick={() => setEmpezada(true)}>Empezar la prueba</button>
          <a className="boton boton-suave" href="#/">Mejor desde el principio</a>
        </div>
      </Marco>
    );
  return <Reproductor ctx={ctx} desde={desde} />;
}

function Reproductor({ ctx, desde }: { ctx: CtxUbicacion; desde: number }) {
  const perfil = usePerfil();
  const { recargar } = useEstado();
  const { run, despachar } = useMotor<UbicacionRun, AccionUbicacion>({
    clave: 'ubicacion',
    guardarInicio: true,
    iniciar: (g) => (g && g.version === ctx.version ? g : iniciarUbicacion(ctx, desde, Date.now())),
    reducir: (r, a) => avanzarUbicacion(ctx, r, a),
    alCambiar: (antes, despues) => {
      if (antes.paso.estado !== 'resuelto' && despues.paso.estado === 'resuelto') {
        const ej = preguntaUbicacion(ctx, despues);
        void registrarIntento({ perfilId: perfil.id, ejercicioId: ej.id, tema: ej.tema, origen: 'examen', errores: despues.errores - antes.errores, pistas: 0, revelado: false });
      }
      // Cada nivel superado queda abierto aunque la prueba se deje a medias.
      for (const n of despues.superados) if (!antes.superados.includes(n)) void registrarAvance(perfil.id, claveUbicacion(n), 1, true);
      return !despues.terminado;
    },
  });
  useEnfoque(run ? (run.terminado ? 'fin' : `${run.nivel}-${run.indice}`) : undefined);
  if (!run) return <main className="contenido" aria-busy="true" />;
  const salir = () => void recargar().then(() => ir(''));

  if (run.terminado) {
    const llega = NIVELES[run.superados.length ? run.superados.at(-1)! + 1 : run.nivel]!;
    return (
      <main className="cierre">
        <h1>Empieza en el nivel {llega.n}: {llega.nombre}</h1>
        <p>{run.superados.length === 0
          ? 'Es el mejor lugar para ti ahora mismo. Las lecciones son cortas y avanzas a tu ritmo.'
          : 'Los niveles anteriores quedan abiertos, por si quieres repasar algo.'}</p>
        <div className="acciones"><button type="button" className="boton" onClick={salir}>Ir al inicio</button></div>
      </main>
    );
  }

  const ej = preguntaUbicacion(ctx, run);
  const r = run.paso;
  const o = ej.objetivo;
  return (
    <>
      <header className="cabecera cabecera-leccion">
        <button type="button" className="volver" onClick={salir}><Cerrar />Guardar y salir</button>
        <progress max={POR_NIVEL} value={run.indice + (r.estado === 'resuelto' ? 1 : 0)} aria-label={`Avance en ${NIVELES[run.nivel]!.nombre}`} />
        <span />
      </header>
      <main>
        <Ejercitar key={ej.id} examen ej={ej} pos={posiciones.get(ej.posicion)!} run={r}
          despachar={(a: AccionPaso) => { if (a.tipo !== 'pista' && a.tipo !== 'revelar' && a.tipo !== 'reintentar') despachar(a); }}
          titulo={<h1>{NIVELES[run.nivel]!.nombre}, pregunta {run.indice + 1}</h1>}
          pie={
            <div className="acciones">
              {r.estado === 'resuelto' && <button type="button" className="boton" onClick={() => despachar({ tipo: 'siguiente' })}>Continuar</button>}
              {r.estado !== 'resuelto' && o.tipo === 'casillas' && o.correctas.length > 1 && (
                <button type="button" className="boton" disabled={r.marcadas.length === 0} onClick={() => despachar({ tipo: 'comprobar' })}>Responder</button>
              )}
              {r.estado === 'activo' && <button type="button" className="boton boton-suave" onClick={() => despachar({ tipo: 'no-se' })}>No lo sé</button>}
            </div>
          } />
      </main>
    </>
  );
}

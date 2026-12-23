import { useMemo } from 'react';
import { examenes, huella, lecciones, NIVELES, nivelesListos, posiciones } from '../../content/index.ts';
import { registrarAvance, registrarIntento } from '../../data/db.ts';
import { avanzarExamen, calificar, ejerciciosDe, iniciarExamen, preguntaActual, type AccionExamen, type CtxExamen, type ExamenRun } from '../../domain/exam.ts';
import type { Examen as TExamen } from '../../domain/schema.ts';
import type { AccionPaso } from '../../domain/step.ts';
import { Ejercitar } from '../components/Ejercitar.tsx';
import { Cerrar } from '../components/Marco.tsx';
import { AvisoPlan, SeguirPlan, usePlan } from '../components/Plan.tsx';
import { useEnfoque } from '../enfoque.ts';
import { useEstado, useMotor, usePerfil } from '../estado.tsx';
import { ir } from '../ruta.ts';
import { SiAbierto } from './Nivel.tsx';

export function Examen({ nivel }: { nivel: number }) {
  const perfil = usePerfil();
  const examen = examenes.find((x) => x.nivel === nivel && x.audience === perfil.audience);
  return <SiAbierto nivel={nivel}>{examen && <Reproductor key={nivel} examen={examen} />}</SiAbierto>;
}

function Reproductor({ examen }: { examen: TExamen }) {
  const perfil = usePerfil();
  const { recargar } = useEstado();
  const clave = `examen:${examen.nivel}`;
  const ctx = useMemo<CtxExamen>(() => ({ examen, version: huella(examen), posiciones }), [examen]);
  const { run, despachar } = useMotor<ExamenRun, AccionExamen | { tipo: 'repetir' }>({
    clave,
    guardarInicio: true,
    iniciar: (g) => (g && g.version === ctx.version ? g : iniciarExamen(ctx, Date.now())),
    reducir: (r, a) => (a.tipo === 'repetir' ? iniciarExamen(ctx, Date.now()) : avanzarExamen(ctx, r, a)),
    alCambiar: (antes, despues) => {
      for (const [ejercicioId, bien] of Object.entries(despues.respuestas))
        if (antes.respuestas[ejercicioId] === undefined)
          void registrarIntento({ perfilId: perfil.id, ejercicioId, tema: ejerciciosDe(examen).get(ejercicioId)?.tema ?? '', origen: 'examen', errores: bien ? 0 : 1, pistas: 0, revelado: false });
      if (despues.terminado && !antes.terminado) {
        const c = calificar(examen, despues);
        void registrarAvance(perfil.id, clave, c.aciertos / c.total, c.aprobado);
      }
      return !despues.terminado;
    },
  });
  // El examen ocupa el lugar de la lección cuando ya no quedan lecciones en el nivel.
  const plan = usePlan(run && !run.terminado ? 'leccion' : null);
  useEnfoque(run && !run.terminado ? String(run.indice) : run ? 'fin' : undefined);
  if (!run) return <main className="contenido" aria-busy="true" />;
  const salir = () => void recargar().then(() => ir(''));

  if (run.terminado) {
    const c = calificar(examen, run);
    const siguiente = NIVELES[examen.nivel + 1];
    const listo = nivelesListos(examen.audience).includes(examen.nivel + 1);
    return (
      <main className="cierre">
        <p className="nota"><strong>{c.aciertos}</strong> de {c.total}</p>
        <h1>{c.aprobado ? `Aprobaste ${NIVELES[examen.nivel]!.nombre}` : `Te faltaron ${c.minimo - c.aciertos} para aprobar`}</h1>
        <p>{c.aprobado
          ? siguiente ? `Abriste el nivel ${siguiente.n}: ${siguiente.nombre}.${listo ? '' : ' Sus lecciones todavía están en preparación.'}`
            : 'Terminaste el último nivel. Ahora mejoras jugando: revisa tus partidas y sigue con el repaso y la táctica.'
          : `Se aprueba con ${c.minimo}. Repasa estos temas y vuelve cuando quieras: las preguntas cambian.`}</p>
        {c.repasar.length > 0 && (
          <>
            <h2>Para repasar</h2>
            <ul className="lista-enlaces">
              {c.repasar.map((id) => <li key={id}><a href={`#/leccion/${id}`}>{lecciones.find((l) => l.id === id)?.titulo}</a></li>)}
            </ul>
          </>
        )}
        <div className="acciones">
          <SeguirPlan vivo={plan} parte="leccion" salir={recargar} />
          <button type="button" className="boton" onClick={salir}>Volver al inicio</button>
          {!c.aprobado && <button type="button" className="boton boton-suave" onClick={() => despachar({ tipo: 'repetir' })}>Intentar otra vez</button>}
        </div>
      </main>
    );
  }

  const ej = preguntaActual(ctx, run);
  const r = run.paso;
  const o = ej.objetivo;
  return (
    <>
      <header className="cabecera cabecera-leccion">
        <button type="button" className="volver" onClick={salir}><Cerrar />Guardar y salir</button>
        <progress max={run.orden.length} value={run.indice + (r.estado === 'resuelto' ? 1 : 0)} aria-label="Avance del examen" />
        <span />
      </header>
      <main>
        <Ejercitar key={ej.id} examen ej={ej} pos={posiciones.get(ej.posicion)!} run={r}
          despachar={(a: AccionPaso) => { if (a.tipo !== 'pista' && a.tipo !== 'revelar' && a.tipo !== 'reintentar') despachar(a); }}
          titulo={<h1>Pregunta {run.indice + 1} de {run.orden.length}</h1>}
          pie={<>
            <AvisoPlan vivo={plan} parte="leccion" salir={recargar} />
            <div className="acciones">
              {r.estado === 'resuelto' && <button type="button" className="boton" onClick={() => despachar({ tipo: 'siguiente' })}>Continuar</button>}
              {r.estado !== 'resuelto' && o.tipo === 'casillas' && o.correctas.length > 1 && (
                <button type="button" className="boton" disabled={r.marcadas.length === 0} onClick={() => despachar({ tipo: 'comprobar' })}>Responder</button>
              )}
            </div>
          </>} />
      </main>
    </>
  );
}

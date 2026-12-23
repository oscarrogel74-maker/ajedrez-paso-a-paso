import type { ReactNode } from 'react';
import type { Ejercicio } from '../../domain/schema.ts';
import type { AccionPaso, PasoRun } from '../../domain/step.ts';

/** Botones de un ejercicio según su estado: comprobar, pistas, solución o intentar de nuevo. */
export function BotonesEjercicio({ ej, run, despachar, resuelto, children }: {
  ej: Ejercicio;
  run: PasoRun;
  despachar: (a: AccionPaso) => void;
  /** Botón para seguir, una vez resuelto. */
  resuelto: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="acciones">
      {run.estado === 'resuelto' && resuelto}
      {run.estado === 'refutado' && <button type="button" className="boton" onClick={() => despachar({ tipo: 'reintentar' })}>Intentar de nuevo</button>}
      {run.estado === 'activo' && ej.objetivo.tipo === 'casillas' && ej.objetivo.correctas.length > 1 && (
        <button type="button" className="boton" disabled={run.marcadas.length === 0} onClick={() => despachar({ tipo: 'comprobar' })}>Comprobar</button>
      )}
      {run.estado === 'activo' && (run.pistas < 2
        ? <button type="button" className="boton boton-suave" onClick={() => despachar({ tipo: 'pista' })}>{run.pistas === 0 ? 'Pista' : 'Otra pista'}</button>
        : <button type="button" className="boton boton-suave" onClick={() => despachar({ tipo: 'revelar' })}>Ver solución</button>)}
      {children}
    </div>
  );
}

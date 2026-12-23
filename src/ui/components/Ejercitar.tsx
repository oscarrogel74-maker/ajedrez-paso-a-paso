import { useEffect, useState, type ReactNode } from 'react';
import { inicioDe, turnoDe } from '../../domain/board.ts';
import { esDeJugada, solucionDe } from '../../domain/judge.ts';
import type { Ejercicio, Posicion } from '../../domain/schema.ts';
import type { AccionPaso, PasoRun } from '../../domain/step.ts';
import { Sello, Tablero } from '../board/Tablero.tsx';
import { Texto } from './Texto.tsx';

const PAUSA = 750;

/**
 * Posición que se ve. Las jugadas del rival (la previa y la refutación) se muestran con una pausa
 * para que se note qué cambió; el estado guardado ya es el final, así que nada se pierde al salir.
 */
function useFenVisible(pos: Posicion, run: PasoRun): { fen: string; enPausa: boolean } {
  const antes = run.estado === 'refutado' && run.retro?.fenError ? run.retro.fenError
    : pos.previa && run.estado === 'activo' && run.jugadas.length === 0 && run.errores === 0 && run.pistas === 0 && !run.retro ? pos.fen : null;
  const clave = `${antes}|${run.fen}`;
  const [lista, setLista] = useState<string | null>(null);
  useEffect(() => {
    if (!antes) return;
    const t = setTimeout(() => setLista(clave), PAUSA);
    return () => clearTimeout(t);
  }, [antes, clave]);
  return antes && lista !== clave ? { fen: antes, enPausa: true } : { fen: run.fen, enPausa: false };
}

export function Ejercitar({ ej, pos, run, despachar, titulo, texto, pie, examen = false }: {
  ej: Ejercicio;
  pos: Posicion;
  run: PasoRun;
  despachar: (a: AccionPaso) => void;
  titulo: ReactNode;
  texto?: string;
  pie: ReactNode;
  examen?: boolean;
}) {
  const { fen, enPausa } = useFenVisible(pos, run);
  const o = ej.objetivo;
  const activo = run.estado === 'activo' && !enPausa;
  // Se mira desde el bando que mueve el alumno; si solo observa, siempre desde las blancas.
  const juega = o.tipo === 'recorrido' || esDeJugada(o);
  const orientacion = juega && turnoDe(inicioDe(pos).fen) === 'b' ? 'black' : 'white';
  const modo = !activo ? 'ver' : o.tipo === 'casillas' ? 'tocar' : juega ? 'mover' : 'ver';
  const pista = run.pistas === 2 && activo && !examen ? (run.jugadas.at(-1)?.slice(2, 4) ?? solucionDe(ej, pos).jugadas[0]?.from ?? null) : null;
  const metas = o.tipo === 'recorrido' && run.estado !== 'resuelto' ? o.metas.filter((s) => !run.visitadas.includes(s)) : [];
  const fallo = run.retro !== null && run.estado !== 'resuelto';
  const bien = run.estado === 'resuelto' && !(examen && run.errores > 0);
  const flechas = enPausa ? [] : [...(run.retro?.flechas ?? []), ...(run.retro ? [] : (ej.flechas ?? []))].map((f) => f.slice(0, 4));

  return (
    <div className="pantalla">
      <div className="pantalla-tablero">
        <Tablero
          fen={fen}
          orientacion={orientacion}
          modo={modo}
          etiqueta={ej.enunciado.replace(/\{.:([^}|]+)[^}]*\}/g, '$1')}
          ultima={enPausa ? null : run.ultima}
          metas={metas}
          marcadas={run.marcadas}
          pista={pista}
          flechas={flechas}
          tonoFlechas={fallo ? 'error' : 'idea'}
          coordenadas
          resultado={!enPausa && run.retro?.casilla && run.estado !== 'activo' || (o.tipo === 'casillas' && run.retro?.casilla)
            ? { casilla: run.retro!.casilla!, bien } : null}
          onMover={(jugada) => despachar({ tipo: 'mover', jugada })}
          onTocar={(casilla) => despachar({ tipo: 'tocar', casilla })}
        />
      </div>
      <div className="pantalla-panel">
        {titulo}
        {texto && <p className="explicacion"><Texto>{texto}</Texto></p>}
        <p className="consigna"><Texto plano>{ej.enunciado}</Texto></p>
        {o.tipo === 'opcion' && (
          <div className="opciones" role="group" aria-label="Respuestas">
            {o.opciones.map((t, i) => {
              const elegida = run.opcion === i;
              const correcta = run.estado === 'resuelto' && i === o.correcta;
              return (
                <button key={t} type="button" className="opcion" data-estado={correcta ? 'bien' : elegida ? 'mal' : undefined}
                  disabled={run.estado !== 'activo'} onClick={() => despachar({ tipo: 'elegir', opcion: i })}>
                  <Texto plano>{t}</Texto>
                  {(correcta || elegida) && <Sello bien={correcta} />}
                </button>
              );
            })}
          </div>
        )}
        {!examen && run.pistas > 0 && run.estado !== 'resuelto' && (
          <ul className="pistas" aria-live="polite">
            {ej.pistas.slice(0, run.pistas).map((t) => <li key={t}><Texto plano>{t}</Texto></li>)}
          </ul>
        )}
        <div className={run.retro ? 'pie pie-fijo' : 'pie'}>
        <div className="retro" aria-live="polite">
          {run.retro && !enPausa && (
            <p className={bien ? 'retro-bien' : 'retro-mal'}>
              <Sello bien={bien} />
              <span><Texto plano>{run.retro.texto}</Texto></span>
            </p>
          )}
        </div>
        {pie}
        </div>
      </div>
    </div>
  );
}

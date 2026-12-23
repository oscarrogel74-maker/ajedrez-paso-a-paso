import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { inicioDe, turnoDe } from '../../domain/board.ts';
import { seMueve, siguienteJugada, trasJugadas } from '../../domain/judge.ts';
import type { Ejercicio, Posicion } from '../../domain/schema.ts';
import { pistasDe, type AccionPaso, type PasoRun } from '../../domain/step.ts';
import { Sello, Tablero } from '../board/Tablero.tsx';
import { prepararTablas } from '../tablas.ts';
import { Texto } from './Texto.tsx';

const PAUSA = 750;
const PASO = 450;
/** Una línea que se calculó sin mover se repasa despacio. */
const RITMO_LINEA = 900;
/** Un tramo largo de una partida pasa más rápido, para no hacer esperar. */
const CAMINO_MAXIMO = 8000;

/** Muestra una por una las jugadas que llevan hasta esta pantalla. Devuelve null cuando ya se vieron. */
export function useCamino(antes: string[] | undefined, ritmo = PASO): string | null {
  const [i, setI] = useState(0);
  const n = antes?.length ?? 0;
  useEffect(() => {
    if (i >= n) return;
    const t = setTimeout(() => setI(i + 1), Math.min(ritmo, CAMINO_MAXIMO / n));
    return () => clearTimeout(t);
  }, [i, n, ritmo]);
  return i < n ? antes![i]! : null;
}

/**
 * Posición que se ve. Las jugadas del rival (la previa, su respuesta y la refutación) se muestran con una pausa
 * para que se note qué cambió; el estado guardado ya es el final, así que nada se pierde al salir.
 */
function useFenVisible(pos: Posicion, run: PasoRun): { fen: string; enPausa: boolean } {
  const intacto = run.estado === 'activo' && run.jugadas.length === 0 && run.errores === 0 && run.pistas === 0 && !run.retro;
  const camino = useCamino(intacto ? pos.antes : undefined);
  const antes = run.estado === 'refutado' && run.retro?.fenError ? run.retro.fenError
    : run.estado === 'activo' && run.retro?.sigue && run.tras ? run.tras
    : pos.previa && intacto ? pos.fen : null;
  const clave = `${antes}|${run.fen}`;
  const [lista, setLista] = useState<string | null>(null);
  useEffect(() => {
    if (!antes || camino) return;
    const t = setTimeout(() => setLista(clave), PAUSA);
    return () => clearTimeout(t);
  }, [antes, clave, camino]);
  if (camino) return { fen: camino, enPausa: true };
  return antes && lista !== clave ? { fen: antes, enPausa: true } : { fen: run.fen, enPausa: false };
}

export function Ejercitar({ ej, pos, run, despachar, titulo, texto, pie, despues, examen = false, bando }: {
  ej: Ejercicio;
  pos: Posicion;
  run: PasoRun;
  despachar: (a: AccionPaso) => void;
  titulo: ReactNode;
  texto?: string;
  pie: ReactNode;
  /** Contenido que va debajo de los botones, como los filtros del entrenador. */
  despues?: ReactNode;
  examen?: boolean;
  /** Lado de quien aprende cuando la pantalla no se responde moviendo. */
  bando?: 'w' | 'b' | undefined;
}) {
  const visible = useFenVisible(pos, run);
  useEffect(() => prepararTablas(inicioDe(pos).fen), [pos]);
  const { enPausa } = visible;
  const o = ej.objetivo;
  const linea = useMemo(() => {
    if (run.estado !== 'resuelto' || o.tipo !== 'opcion' || o.regla.tipo !== 'tras') return undefined;
    const { fen } = inicioDe(pos);
    return [fen, ...trasJugadas(fen, o.regla.jugadas).slice(0, -1).map((m) => m.after)];
  }, [run.estado, o, pos]);
  const fen = useCamino(linea, RITMO_LINEA) ?? visible.fen;
  const activo = run.estado === 'activo' && !enPausa;
  // Se mira desde el bando que mueve el alumno; si solo observa, siempre desde las blancas.
  const juega = seMueve(o);
  const orientacion = (juega ? turnoDe(inicioDe(pos).fen) : bando) === 'b' ? 'black' : 'white';
  const modo = !activo ? 'ver' : o.tipo === 'casillas' ? 'tocar' : juega ? 'mover' : 'ver';
  const pista = run.pistas === 2 && activo && !examen ? ((o.tipo === 'recorrido' ? run.jugadas.at(-1)?.slice(2, 4) : null) ?? siguienteJugada(ej, pos, run)?.from ?? null) : null;
  const metas = o.tipo === 'recorrido' && run.estado !== 'resuelto' ? o.metas.filter((s) => !run.visitadas.includes(s)) : [];
  const fallo = run.retro !== null && !run.retro.sigue && !run.retro.desvio && run.estado !== 'resuelto';
  const bien = run.retro?.sigue === true || run.retro?.desvio === true || (run.estado === 'resuelto' && !(examen && run.errores > 0));
  const flechas = enPausa ? [] : [...(run.retro?.flechas ?? []), ...(run.retro || (juega && run.jugadas.length) ? [] : (ej.flechas ?? []))].map((f) => f.slice(0, 4));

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
        {o.tipo === 'linea' && o.apertura && run.estado !== 'resuelto' && <p className="ayuda">Jugada {Math.floor(run.jugadas.length / 2) + 1} de {(o.jugadas.length + 1) / 2} de la línea.</p>}
        {o.tipo === 'tecnica' && <p className="ayuda">Llevas {Math.ceil(run.jugadas.length / 2)} de {o.tope} jugadas.</p>}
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
            {pistasDe(ej, pos, run).slice(0, run.pistas).map((t) => <li key={t}><Texto plano>{t}</Texto></li>)}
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
        {despues}
      </div>
    </div>
  );
}

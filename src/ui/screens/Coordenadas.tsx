import { registrarAvance, registrarIntento } from '../../data/db.ts';
import { avanzarCoord, iniciarCoord, RONDA, type AccionCoord, type CoordRun } from '../../domain/coords.ts';
import { Tablero } from '../board/Tablero.tsx';
import { Marco } from '../components/Marco.tsx';
import { useMotor, usePerfil } from '../estado.tsx';

const VACIO = '8/8/8/8/8/8/8/8 w - - 0 1';

export function Coordenadas() {
  const perfil = usePerfil();
  const { run, despachar } = useMotor<CoordRun, AccionCoord | { tipo: 'nueva' }>({
    clave: 'coordenadas',
    iniciar: (g) => g ?? iniciarCoord(Math.random),
    reducir: (r, a) => (a.tipo === 'nueva' ? iniciarCoord(Math.random, r) : avanzarCoord(r, a)),
    alCambiar: (antes, despues) => {
      if (despues.indice > antes.indice)
        void registrarIntento({ perfilId: perfil.id, ejercicioId: `coord-${antes.orden[antes.indice]}`, tema: 'tablero', origen: 'coordenadas', errores: antes.error ? 1 : 0, pistas: 0, revelado: false });
      if (despues.indice === RONDA && antes.indice < RONDA) void registrarAvance(perfil.id, 'coordenadas', despues.aciertos / RONDA, false);
      return despues.indice < RONDA;
    },
  });
  if (!run) return null;
  const fin = run.indice >= RONDA;
  const meta = run.orden[run.indice];
  return (
    <Marco titulo="Coordenadas">
      <div className="pantalla pantalla-suelta">
        <div className="pantalla-tablero">
          <Tablero fen={VACIO} modo={fin ? 'ver' : 'tocar'} orientacion={run.negras ? 'black' : 'white'} coordenadas={run.letras}
            etiqueta={fin ? 'Ronda terminada' : `Toca ${meta}`} resultado={run.error ? { casilla: run.error, bien: false } : null}
            onTocar={(casilla) => despachar({ tipo: 'tocar', casilla })} />
        </div>
        <div className="pantalla-panel">
          {fin ? (
            <>
              <h2>{run.aciertos} de {RONDA} a la primera</h2>
              <div className="acciones"><button type="button" className="boton" onClick={() => despachar({ tipo: 'nueva' })}>Otra ronda</button></div>
            </>
          ) : (
            <>
              <h2 aria-live="polite">Toca <span className="casilla-pedida">{meta}</span></h2>
              <p>Casilla {run.indice + 1} de {RONDA}.</p>
              <div className="retro" aria-live="polite">{run.error && <p>Esa es {run.error}. Busca la columna {meta![0]} y la fila {meta![1]}.</p>}</div>
              <fieldset className="grupo">
                <legend>Tablero</legend>
                <label><input type="checkbox" checked={run.letras} onChange={() => despachar({ tipo: 'letras' })} /> Mostrar letras y números</label>
                <label><input type="checkbox" checked={run.negras} onChange={() => despachar({ tipo: 'girar' })} /> Ver desde el lado de las negras</label>
              </fieldset>
            </>
          )}
        </div>
      </div>
    </Marco>
  );
}

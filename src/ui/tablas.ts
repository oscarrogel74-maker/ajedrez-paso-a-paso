import { leerFinal, ponerTablaFinal, type TablaFinal } from '../domain/finales.ts';
import { leerPeon, ponerTablaPeon } from '../domain/peones.ts';

type Tabla = 'q' | 'r' | 'p';
const pedidas = new Set<Tabla>();

function pedir(t: Tabla) {
  if (pedidas.has(t)) return;
  pedidas.add(t);
  const w = new Worker(new URL('./tablas.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = ({ data }: MessageEvent<TablaFinal>) => {
    if (t === 'p') ponerTablaPeon(data);
    else ponerTablaFinal(t, data);
    w.terminate();
  };
  w.onerror = () => w.terminate(); // Sin worker, la tabla se calcula al mover: tarda más, pero funciona.
  w.postMessage(t);
}

/** Si la posición es un final con tabla exacta, la prepara mientras se lee la consigna. */
export function prepararTablas(fen: string) {
  const f = leerFinal(fen);
  if (f) pedir(f.fuerte);
  // Al coronar, la partida pasa a rey y dama contra rey.
  else if (leerPeon(fen)) { pedir('p'); pedir('q'); }
}

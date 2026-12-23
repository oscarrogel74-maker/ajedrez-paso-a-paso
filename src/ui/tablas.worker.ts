import { tablaFinal } from '../domain/finales.ts';
import { tablaPeon } from '../domain/peones.ts';

/** Calcula una tabla de finales fuera del hilo que dibuja. */
self.onmessage = ({ data }: MessageEvent<'q' | 'r' | 'p'>) => {
  const { fuerte, solo } = data === 'p' ? tablaPeon() : tablaFinal(data);
  self.postMessage({ fuerte, solo }, { transfer: [fuerte.buffer, solo.buffer] });
};

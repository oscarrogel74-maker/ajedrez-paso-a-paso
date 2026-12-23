import guion from 'stockfish/bin/stockfish-19-lite-single.js?url';
import binario from 'stockfish/bin/stockfish-19-lite-single.wasm?url';
import { conversar, type Pedir } from '../domain/uci.ts';

/*
 * Stockfish vive en un Worker aparte: pensar no congela la pantalla. Se carga la primera vez que hace falta y queda
 * abierto mientras la app siga abierta.
 *
 * El guion busca su .wasm en su misma dirección, con el mismo nombre (ver `assetFileNames` en vite.config.ts). También
 * admite la dirección después de un #, pero esa parte se pierde cuando el guion sale de la caché sin conexión.
 */
let motor: Promise<Pedir> | null = null;

/** Un análisis tarda segundos incluso en un teléfono lento. Pasado esto, el motor se da por caído. */
const LIMITE = 60_000;

async function abrir(): Promise<Pedir> {
  // Un fallo de red dentro del Worker no avisa. Se comprueba antes; después el archivo ya está en la caché.
  const r = await fetch(binario);
  if (!r.ok) throw new Error(`motor: ${r.status}`);
  await r.arrayBuffer();
  const w = new Worker(guion);
  let caer: (e: Error) => void = () => {};
  const caido = new Promise<never>((_, reject) => { caer = (e) => { motor = null; w.terminate(); reject(e); }; });
  caido.catch(() => {});
  w.onerror = () => caer(new Error('motor detenido'));
  const { pedir, recibir } = conversar((l) => w.postMessage(l));
  w.onmessage = (e: MessageEvent<unknown>) => { if (typeof e.data === 'string') e.data.split('\n').forEach(recibir); };
  return (p) => {
    const reloj = setTimeout(() => caer(new Error('el motor no responde')), LIMITE);
    return Promise.race([pedir(p), caido]).finally(() => clearTimeout(reloj));
  };
}

/** Pide un análisis. Si el motor falla, el siguiente pedido abre uno nuevo. */
export const analizar: Pedir = async (p) => {
  motor ??= abrir();
  try {
    return await (await motor)(p);
  } catch (e) {
    motor = null;
    throw e;
  }
};

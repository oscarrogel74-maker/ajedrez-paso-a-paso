/** Conversación con Stockfish, igual en el navegador (Worker) y en Node (proceso). */

export interface Linea {
  uci: string;
  /** Centipeones desde el lado que juega. El mate se expresa como ±(100000 − distancia). */
  valor: number;
  /** Mejor respuesta del rival a esta jugada, si la partida sigue. */
  respuesta?: string;
  /** Línea completa, empezando por `uci`. */
  pv?: string[];
}

export const MATE = 100_000;
/** Jugadas que faltan para el mate: positivo si lo da quien juega, negativo si lo recibe. null si no hay mate. */
export const mateEn = (valor: number): number | null => (Math.abs(valor) > MATE - 1000 ? Math.sign(valor) * (MATE - Math.abs(valor)) : null);

/**
 * Lee la salida de Stockfish y se queda con la última vuelta completa. Al llegar al límite de nodos, Stockfish
 * vuelve a imprimir la lista con la vuelta a medias: mezcla dos profundidades y una jugada queda con un valor truncado.
 */
export function crearLector(limite: number) {
  let vuelta = new Map<number, Linea>();
  let profundidades = new Set<string>();
  let nodos = 0;
  let completa: Linea[] = [];
  const cerrar = () => {
    if (vuelta.size && vuelta.size >= completa.length && profundidades.size === 1 && nodos < limite) completa = [...vuelta.values()];
    vuelta = new Map();
    profundidades = new Set();
  };
  return {
    linea(l: string) {
      const m = /multipv (\d+) score (cp|mate) (-?\d+)(?! (?:lower|upper)bound).* pv (.+)/.exec(l);
      if (!m) return;
      const n = Number(m[3]);
      const pv = m[4]!.trim().split(' ');
      // Cada vuelta empieza en multipv 1.
      if (m[1] === '1') cerrar();
      const v = / depth (\d+) .* nodes (\d+) /.exec(l);
      if (v) {
        profundidades.add(v[1]!);
        nodos = Number(v[2]);
      }
      vuelta.set(Number(m[1]), { uci: pv[0]!, valor: m[2] === 'cp' ? n : n > 0 ? MATE - n : -MATE - n, ...(pv[1] ? { respuesta: pv[1] } : {}), pv });
    },
    fin(): Linea[] {
      cerrar();
      return completa.sort((a, b) => b.valor - a.valor);
    },
  };
}

export interface Pedido {
  fen: string;
  /** Nodos fijos, no tiempo: la misma fuerza en un teléfono lento y en uno rápido. */
  nodos: number;
  lineas?: number;
  /** Límite de fuerza propio de Stockfish. */
  elo?: number;
}
export interface Respuesta {
  lineas: Linea[];
  /** Jugada elegida por Stockfish. null si la posición no tiene jugadas. */
  mejor: string | null;
}
export type Pedir = (p: Pedido) => Promise<Respuesta>;

/** Atiende los pedidos de uno en uno. `recibir` se llama con cada línea que imprime el motor. */
export function conversar(enviar: (l: string) => void): { pedir: Pedir; recibir: (l: string) => void } {
  let actual: { lector: ReturnType<typeof crearLector>; listo: (r: Respuesta) => void } | null = null;
  let cola: Promise<unknown> = Promise.resolve();
  enviar('uci');
  const uno = (p: Pedido) => new Promise<Respuesta>((listo) => {
    actual = { lector: crearLector(p.nodos), listo };
    enviar('ucinewgame');
    enviar(`setoption name MultiPV value ${p.lineas ?? 1}`);
    enviar(`setoption name UCI_LimitStrength value ${p.elo ? 'true' : 'false'}`);
    if (p.elo) enviar(`setoption name UCI_Elo value ${p.elo}`);
    enviar(`position fen ${p.fen}`);
    enviar(`go nodes ${p.nodos}`);
  });
  return {
    pedir: (p) => {
      const r = cola.then(() => uno(p));
      cola = r;
      return r;
    },
    recibir: (l) => {
      if (!actual) return;
      actual.lector.linea(l);
      const fin = /^bestmove (\S+)/.exec(l);
      if (!fin) return;
      const { lector, listo } = actual;
      actual = null;
      listo({ lineas: lector.fin(), mejor: fin[1] === '(none)' ? null : fin[1]! });
    },
  };
}

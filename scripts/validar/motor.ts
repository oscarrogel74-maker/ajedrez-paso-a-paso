import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import { crearLector, type Linea } from '../../src/domain/uci.ts';

export type { Linea };

const require = createRequire(import.meta.url);
const VERSION: string = require('stockfish/package.json').version;
/** Nodos fijos, no tiempo: el mismo resultado en cualquier computadora. */
export const NODOS = 2_000_000;

/** Todas las jugadas legales, de mejor a peor. */
export type Analizar = (fen: string) => Promise<Linea[]>;

function consultar(fen: string): Promise<Linea[]> {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [require.resolve('stockfish/bin/stockfish-19-lite-single.js')], { stdio: ['pipe', 'pipe', 'ignore'] });
    const limite = setTimeout(() => { p.kill(); reject(new Error(`Stockfish no respondió para ${fen}`)); }, 180_000);
    const lector = crearLector(NODOS);
    let resto = '';
    p.on('error', reject);
    p.stdout.on('data', (d) => {
      const partes = (resto + d).split('\n');
      resto = partes.pop() ?? '';
      for (const l of partes) {
        lector.linea(l);
        if (l.startsWith('bestmove')) {
          clearTimeout(limite);
          p.stdin.write('quit\n');
          p.kill();
          resolve(lector.fin().map(({ pv: _, ...l }) => l));
        }
      }
    });
    p.stdin.write(`uci\nsetoption name MultiPV value 256\nposition fen ${fen}\ngo nodes ${NODOS}\n`);
  });
}

type Guardado = Record<string, { fen: string; lineas: string }>;
const aTexto = (ls: Linea[]) => ls.map((l) => [l.uci, l.valor, ...(l.respuesta ? [l.respuesta] : [])].join(' ')).join('|');
const aLineas = (t: string): Linea[] => t.split('|').map((x) => {
  const [uci = '', valor, respuesta] = x.split(' ');
  return { uci, valor: Number(valor), ...(respuesta ? { respuesta } : {}) };
});

/** Guarda los análisis en un archivo versionado para que el build no repita trabajo. */
export function crearMotor(cache: string): { analizar: Analizar; guardar: (o?: { conservar?: boolean }) => void; nuevos: () => number } {
  const datos: Guardado = existsSync(cache) ? JSON.parse(readFileSync(cache, 'utf8')) : {};
  const usadas = new Set<string>();
  const enCurso = new Map<string, Promise<Linea[]>>();
  let nuevos = 0;
  let libres = Math.max(1, availableParallelism() - 1);
  const espera: (() => void)[] = [];
  const turno = async <T>(f: () => Promise<T>): Promise<T> => {
    if (libres > 0) libres--;
    else await new Promise<void>((r) => espera.push(r));
    try {
      return await f();
    } finally {
      const sig = espera.shift();
      if (sig) sig();
      else libres++;
    }
  };
  return {
    nuevos: () => nuevos,
    analizar: async (fen) => {
      const clave = createHash('sha256').update(`${VERSION}|${NODOS}|vueltas completas|${fen}`).digest('hex').slice(0, 16);
      usadas.add(clave);
      const previo = datos[clave];
      if (previo) return aLineas(previo.lineas);
      let p = enCurso.get(clave);
      if (!p) {
        p = turno(() => consultar(fen)).then((lineas) => {
          datos[clave] = { fen, lineas: aTexto(lineas) };
          nuevos++;
          return lineas;
        });
        enCurso.set(clave, p);
      }
      return p;
    },
    /** Escribe solo lo que se usó (o todo, con `conservar`), en orden estable. */
    guardar: ({ conservar = false } = {}) => {
      const claves = Object.keys(datos).filter((k) => conservar || usadas.has(k)).sort();
      if (nuevos || claves.length !== Object.keys(datos).length)
        writeFileSync(cache, JSON.stringify(Object.fromEntries(claves.map((k) => [k, datos[k]])), null, 1) + '\n');
    },
  };
}

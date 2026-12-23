import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const VERSION: string = require('stockfish/package.json').version;
/** Nodos fijos, no tiempo: el mismo resultado en cualquier computadora. */
export const NODOS = 1_000_000;

export interface Linea {
  uci: string;
  /** Centipeones desde el lado que juega. El mate se expresa como ±(100000 − distancia). */
  valor: number;
}
export type Analizar = (fen: string) => Promise<Linea[]>;

function consultar(fen: string): Promise<Linea[]> {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [require.resolve('stockfish/bin/stockfish-19-lite-single.js')], { stdio: ['pipe', 'pipe', 'ignore'] });
    const limite = setTimeout(() => { p.kill(); reject(new Error(`Stockfish no respondió para ${fen}`)); }, 60_000);
    let resto = '';
    const lineas = new Map<number, Linea>();
    p.on('error', reject);
    p.stdout.on('data', (d) => {
      const partes = (resto + d).split('\n');
      resto = partes.pop() ?? '';
      for (const l of partes) {
        const m = /multipv (\d+) score (cp|mate) (-?\d+).* pv (\S+)/.exec(l);
        if (m) {
          const n = Number(m[3]);
          lineas.set(Number(m[1]), { uci: m[4]!, valor: m[2] === 'cp' ? n : n > 0 ? 100_000 - n : -100_000 - n });
        }
        if (l.startsWith('bestmove')) {
          clearTimeout(limite);
          p.stdin.write('quit\n');
          p.kill();
          resolve([...lineas.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]));
        }
      }
    });
    p.stdin.write(`uci\nsetoption name MultiPV value 4\nposition fen ${fen}\ngo nodes ${NODOS}\n`);
  });
}

/** Guarda los análisis en un archivo versionado para que el build no repita trabajo. */
export function crearMotor(cache: string): { analizar: Analizar; guardar: () => void; nuevos: () => number } {
  const datos: Record<string, { fen: string; lineas: Linea[] }> = existsSync(cache) ? JSON.parse(readFileSync(cache, 'utf8')) : {};
  let nuevos = 0;
  return {
    nuevos: () => nuevos,
    analizar: async (fen) => {
      const clave = createHash('sha256').update(`${VERSION}|${NODOS}|${fen}`).digest('hex').slice(0, 16);
      const previo = datos[clave];
      if (previo) return previo.lineas;
      const lineas = await consultar(fen);
      datos[clave] = { fen, lineas };
      nuevos++;
      return lineas;
    },
    guardar: () => {
      if (nuevos) writeFileSync(cache, JSON.stringify(datos, Object.keys(datos).sort().concat('fen', 'lineas', 'uci', 'valor'), 2) + '\n');
    },
  };
}

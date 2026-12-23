import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { conversar, type Pedir } from '../../src/domain/uci.ts';

export interface Proceso {
  pedir: Pedir;
  cerrar: () => void;
}

/** El mismo Stockfish que usa la app, en un proceso de Node. */
export function abrirMotor(): Proceso {
  const p = spawn(process.execPath, [createRequire(import.meta.url).resolve('stockfish/bin/stockfish-19-lite-single.js')], { stdio: ['pipe', 'pipe', 'ignore'] });
  const { pedir, recibir } = conversar((l) => p.stdin.write(`${l}\n`));
  let resto = '';
  p.stdout.on('data', (d) => {
    const partes = (resto + d).split('\n');
    resto = partes.pop() ?? '';
    partes.forEach(recibir);
  });
  return { pedir, cerrar: () => p.kill() };
}

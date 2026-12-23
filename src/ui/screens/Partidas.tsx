import { useEffect, useMemo, useState } from 'react';
import { cargarPartidas, respuestasDe } from '../../content/index.ts';
import type { LeccionRun } from '../../domain/lesson.ts';
import { comoLeccion } from '../../domain/partida.ts';
import type { Partida as TPartida } from '../../domain/schema.ts';
import { Marco } from '../components/Marco.tsx';
import { useEstado } from '../estado.tsx';
import { ir } from '../ruta.ts';
import { Reproductor } from './Leccion.tsx';

function usePartidas(): TPartida[] | null {
  const [partidas, setPartidas] = useState<TPartida[] | null>(null);
  useEffect(() => {
    let vivo = true;
    void cargarPartidas().then((p) => { if (vivo) setPartidas(p); });
    return () => { vivo = false; };
  }, []);
  return partidas;
}

/** Cambia si se edita la partida: una sesión guardada vuelve al inicio de su pantalla. */
const versionDe = (p: TPartida): string => {
  let h = 5381;
  for (const c of JSON.stringify(p)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return h.toString(36);
};

export function Partidas() {
  const partidas = usePartidas();
  const { avances, sesiones } = useEstado();
  return (
    <Marco titulo="Partidas modelo">
      <p>Mira cómo se jugaron y adivina las jugadas clave. Van de la más corta a la más larga. Se disfrutan más después del nivel de Táctica, pero puedes abrirlas cuando quieras.</p>
      {partidas && (
        <ol className="partidas">
          {partidas.map((p) => {
            const abierta = sesiones.get(`partida:${p.id}`)?.datos as LeccionRun | undefined;
            const estado = abierta ? 'A medias: sigue donde quedaste.' : avances.has(`partida:${p.id}`) ? 'Terminada.' : null;
            return (
              <li key={p.id}>
                <a href={`#/partida/${p.id}`}>{p.titulo}</a>
                <p>{p.blancas} contra {p.negras}, {p.lugar}, {p.anio}</p>
                <p className="ayuda">{p.tema} {Math.ceil(p.jugadas.split(' ').length / 2)} jugadas.{estado && <strong> {estado}</strong>}</p>
              </li>
            );
          })}
        </ol>
      )}
    </Marco>
  );
}

export function Partida({ id }: { id: string }) {
  const partidas = usePartidas();
  if (!partidas) return <main className="contenido" aria-busy="true" />;
  const p = partidas.find((x) => x.id === id);
  return p ? <Una key={id} partida={p} /> : <Marco titulo="Esta partida no existe"><a className="boton" href="#/partidas">Ver las partidas modelo</a></Marco>;
}

function Una({ partida }: { partida: TPartida }) {
  const { recargar } = useEstado();
  const { leccion, posiciones, tramos } = useMemo(() => {
    const l = comoLeccion(partida);
    for (const [k, pos] of l.posiciones) { const r = respuestasDe(k); if (r) l.posiciones.set(k, { ...pos, respuestas: r }); }
    return l;
  }, [partida]);
  const version = useMemo(() => versionDe(partida), [partida]);
  return (
    <Reproductor leccion={leccion} posiciones={posiciones} version={version} clave={`partida:${partida.id}`} origen="partida" tramos={tramos} volver="partidas"
      seguir={<button type="button" className="boton" onClick={() => void recargar().then(() => ir(''))}>Volver al inicio</button>} />
  );
}

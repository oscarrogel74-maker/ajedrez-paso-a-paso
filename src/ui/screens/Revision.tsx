import { useEffect, useMemo, useRef, useState } from 'react';
import { conceptos, lecciones } from '../../content/index.ts';
import { guardarJuego, leerJuego } from '../../data/db.ts';
import type { Juego } from '../../data/types.ts';
import { abrir, deUci, intentar } from '../../domain/board.ts';
import { nivelAbierto } from '../../domain/niveles.ts';
import { avanzarRevision, elegirMomentos, iniciarRevision, lineaTexto, numeroDe, siguienteTarea, valorFinal, type AccionRevision, type Momento, type RevisionRun } from '../../domain/revision.ts';
import { Tablero } from '../board/Tablero.tsx';
import { useCamino } from '../components/Ejercitar.tsx';
import { Cerrar, Marco } from '../components/Marco.tsx';
import { Texto } from '../components/Texto.tsx';
import { useEstado, useMotor, usePerfil } from '../estado.tsx';
import { analizar } from '../motor.ts';
import { ir } from '../ruta.ts';

const RITMO = 900;

export function Revision({ id }: { id: string }) {
  const perfil = usePerfil();
  const [juego, setJuego] = useState<Juego | null | undefined>(undefined);
  useEffect(() => {
    let vivo = true;
    void leerJuego(id).then((j) => { if (vivo) setJuego(j?.perfilId === perfil.id ? j : null); });
    return () => { vivo = false; };
  }, [id, perfil.id]);
  if (juego === undefined) return <main className="contenido" aria-busy="true" />;
  if (!juego) return <Marco titulo="Esta partida no existe"><div className="acciones"><a className="boton" href="#/jugar">Ver tus partidas</a></div></Marco>;
  return <Una key={id} juego={juego} setJuego={setJuego} />;
}

function Una({ juego, setJuego }: { juego: Juego; setJuego: (j: Juego) => void }) {
  const { run, despachar } = useMotor<RevisionRun, AccionRevision>({
    clave: `revision:${juego.id}`,
    iniciar: (g) => g ?? iniciarRevision(juego.id),
    reducir: avanzarRevision,
    // Con los momentos ya guardados en la partida, solo importa por dónde va; al llegar al final se borra.
    alCambiar: (_, despues) => !(juego.momentos && despues.indice >= juego.momentos.length),
  });
  const [fallo, setFallo] = useState(false);
  const { momentos } = juego;
  const tarea = useMemo(() => (!run || momentos ? null : siguienteTarea(run, juego.jugadas, juego.color)), [run, momentos, juego]);
  const listo = run !== null && !momentos && tarea === null;

  useEffect(() => {
    if (!tarea || fallo) return;
    const final = valorFinal(tarea.fen);
    if (final) { despachar(tarea.accion(final)); return; }
    let vivo = true;
    void analizar({ fen: tarea.fen, nodos: tarea.nodos }).then(
      ({ lineas: [l] }) => {
        if (!vivo) return;
        if (l) despachar(tarea.accion({ valor: l.valor, pv: (l.pv ?? [l.uci]).slice(0, 8) }));
        else setFallo(true);
      },
      () => { if (vivo) setFallo(true); },
    );
    return () => { vivo = false; };
  }, [tarea, fallo]);

  useEffect(() => {
    if (!listo) return;
    const nuevo = { ...juego, momentos: elegirMomentos(run, juego.jugadas) };
    void guardarJuego(nuevo).then(() => setJuego(nuevo));
  }, [listo]);

  if (!run) return <main className="contenido" aria-busy="true" />;
  if (!momentos) {
    const avance = Math.round((tarea?.avance ?? 1) * 100);
    return (
      <Marco titulo="Revisión de la partida">
        <div className="reposo">
          {fallo ? (
            <>
              <p role="alert">No se pudo abrir el motor de análisis. Conéctate a internet y vuelve a intentarlo; lo revisado está guardado.</p>
              <div className="acciones"><button type="button" className="boton" onClick={() => setFallo(false)}>Reintentar</button></div>
            </>
          ) : (
            <>
              <p>Buscando los momentos que más enseñan. Puedes salir y seguir después.</p>
              <progress className="barra" max={100} value={avance} aria-label="Avance de la revisión" />
            </>
          )}
        </div>
      </Marco>
    );
  }
  const m = momentos[run.indice];
  return m
    ? <Vista key={m.i} m={m} indice={run.indice} total={momentos.length} ir={(indice) => despachar({ tipo: 'ir', indice })} />
    : <Cierre momentos={momentos} volver={() => despachar({ tipo: 'ir', indice: 0 })} />;
}

function Vista({ m, indice, total, ir: pasar }: { m: Momento; indice: number; total: number; ir: (i: number) => void }) {
  const { recargar } = useEstado();
  const [vista, setVista] = useState<'mala' | 'buena'>('mala');
  const [vez, setVez] = useState(0);
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => { titulo.current?.focus({ preventScroll: true }); scrollTo(0, 0); }, []);
  const linea = vista === 'mala' ? m.mala : m.buena;
  return (
    <>
      <header className="cabecera cabecera-leccion">
        <button type="button" className="volver" onClick={() => void recargar().then(() => ir('jugar'))}><Cerrar />Guardar y salir</button>
        <ol className="avance" aria-label={`Momento ${indice + 1} de ${total}`}>
          {Array.from({ length: total }, (_, i) => <li key={i} data-estado={i < indice ? 'hecho' : i === indice ? 'actual' : undefined} />)}
        </ol>
        <span />
      </header>
      <main className="pantalla">
        <div className="pantalla-tablero"><Pelicula key={`${vista}${vez}`} fen={m.fen} linea={linea} propio={m.fen.split(' ')[1] === 'b' ? 'black' : 'white'} /></div>
        <div className="pantalla-panel">
          <h1 ref={titulo} tabIndex={-1}>Momento {indice + 1} de {total}</h1>
          <p>En la jugada {numeroDe(m.i)} moviste <Texto plano>{`{m:${m.san}}`}</Texto>.</p>
          <p className="consigna"><Texto plano>{m.texto}</Texto></p>
          <fieldset className="segmentos">
            <legend>Ver en el tablero</legend>
            <div>
              <label><input type="radio" name="vista" checked={vista === 'mala'} onChange={() => setVista('mala')} /><span>Tu jugada</span></label>
              <label><input type="radio" name="vista" checked={vista === 'buena'} onChange={() => setVista('buena')} /><span>La mejor</span></label>
            </div>
          </fieldset>
          <p className="tramo"><Texto plano>{lineaTexto(m.fen, linea)}</Texto></p>
          <div className="pie">
            <div className="acciones">
              <button type="button" className="boton" onClick={() => pasar(indice + 1)}>Continuar</button>
              <button type="button" className="boton boton-suave" onClick={() => setVez(vez + 1)}>Repetir</button>
              {indice > 0 && <button type="button" className="boton boton-suave" onClick={() => pasar(indice - 1)}>Anterior</button>}
            </div>
          </div>
        </div>
      </main>
    </>
  );
}

/** Pasa la línea jugada por jugada, empezando por la posición de la partida. */
function Pelicula({ fen, linea, propio }: { fen: string; linea: string[]; propio: 'white' | 'black' }) {
  const cuadros = useMemo(() => {
    const c = abrir(fen);
    const xs: { fen: string; ultima: { from: string; to: string } | null }[] = [{ fen, ultima: null }];
    for (const u of linea) { const x = intentar(c, deUci(u)); if (!x) break; xs.push({ fen: x.after, ultima: { from: x.from, to: x.to } }); }
    return xs;
  }, [fen, linea]);
  const camino = useCamino(cuadros.slice(0, -1).map((x) => x.fen), RITMO);
  const actual = (camino && cuadros.find((x) => x.fen === camino)) || cuadros.at(-1)!;
  return <Tablero fen={actual.fen} modo="ver" orientacion={propio} etiqueta="Momento de tu partida" ultima={actual.ultima} />;
}

function Cierre({ momentos, volver }: { momentos: Momento[]; volver: () => void }) {
  const perfil = usePerfil();
  const { avances } = useEstado();
  const temas = [...new Set(momentos.flatMap((m) => (m.tema ? [m.tema] : [])))];
  const suyas = temas.flatMap((t) => {
    const l = lecciones.find((x) => x.concepto === t && x.audience === perfil.audience);
    return l ? [{ l, nombre: conceptos.find((c) => c.id === t)!.nombre, abierta: nivelAbierto(l.nivel, avances) }] : [];
  });
  return (
    <Marco titulo={momentos.length ? 'Revisión terminada' : 'Una partida limpia'}>
      <div className="reposo">
        {momentos.length === 0 && <p>No encontré errores grandes en tus jugadas.</p>}
        {suyas.length > 0 && (
          <section>
            <h2>Para practicar</h2>
            <ul className="lista-enlaces">
              {suyas.map(({ l, nombre, abierta }) => <li key={l.id}>{abierta ? <a href={`#/leccion/${l.id}`}>{l.titulo}</a> : <span>{nombre}: lo verás en el nivel {l.nivel}.</span>}</li>)}
            </ul>
          </section>
        )}
        {momentos.length > 0 && suyas.length === 0 && <p>En estos momentos no hay un tema claro que practicar. Compara tu jugada con la mejor y sigue jugando.</p>}
        <div className="acciones">
          <a className="boton" href="#/jugar">Volver a tus partidas</a>
          {momentos.length > 0 && <button type="button" className="boton boton-suave" onClick={volver}>Ver otra vez</button>}
        </div>
      </div>
    </Marco>
  );
}

import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { huella, lecciones, posiciones } from '../../content/index.ts';
import { registrarAvance, registrarIntento } from '../../data/db.ts';
import { inicioDe } from '../../domain/board.ts';
import { avanzarLeccion, ejercicioDe, retomarLeccion, type AccionLeccion, type CtxLeccion, type LeccionRun } from '../../domain/lesson.ts';
import type { Intento } from '../../data/types.ts';
import type { Leccion as TLeccion, Posicion } from '../../domain/schema.ts';
import { Tablero } from '../board/Tablero.tsx';
import { Pieza } from '../board/Pieza.tsx';
import { BotonesEjercicio } from '../components/Botones.tsx';
import { Ejercitar, useCamino } from '../components/Ejercitar.tsx';
import { Bocina, Cerrar } from '../components/Marco.tsx';
import { AvisoPlan, SeguirPlan, usePlan } from '../components/Plan.tsx';
import { Texto } from '../components/Texto.tsx';
import { useEstado, useMotor, usePerfil } from '../estado.tsx';
import { ir } from '../ruta.ts';
import { SiAbierto } from './Nivel.tsx';
import { usePausaSugerida } from '../sesion.ts';
import { callar, hayVoz, narrar } from '../voz.ts';

/** Proporción de ejercicios resueltos al primer intento. */
function proporcion(l: TLeccion, run: LeccionRun): number {
  const ejs = l.pasos.filter((p) => p.tipo === 'ejercicio');
  return ejs.filter((p) => { const r = run.resultados[p.ejercicio.id]; return r && r.errores === 0 && !r.revelado; }).length / ejs.length;
}

export function Leccion({ id }: { id: string }) {
  const leccion = lecciones.find((l) => l.id === id);
  if (!leccion) return <main className="contenido"><h1>Esta lección no existe</h1><a className="boton" href="#/">Volver al inicio</a></main>;
  return <SiAbierto nivel={leccion.nivel}><DeNivel key={id} leccion={leccion} /></SiAbierto>;
}

function DeNivel({ leccion }: { leccion: TLeccion }) {
  const version = useMemo(() => huella(leccion), [leccion]);
  const { recargar } = useEstado();
  const siguiente = lecciones.find((l) => l.audience === leccion.audience && l.nivel === leccion.nivel && l.orden === leccion.orden + 1);
  return (
    <Reproductor leccion={leccion} posiciones={posiciones} version={version} clave={`leccion:${leccion.id}`} origen="leccion" seguir={
      siguiente
        ? <button type="button" className="boton" onClick={() => void recargar().then(() => ir(`leccion/${siguiente.id}`))}>Siguiente: {siguiente.titulo}</button>
        : <button type="button" className="boton" onClick={() => void recargar().then(() => ir(`examen/${leccion.nivel}`))}>Hacer el examen del nivel</button>
    } />
  );
}

/** Pantallas de una lección o de una partida modelo, con guardado después de cada acción. */
export function Reproductor({ leccion, posiciones, version, clave, origen, seguir, tramos, volver = '' }: {
  leccion: TLeccion;
  posiciones: Map<string, Posicion>;
  version: string;
  clave: string;
  origen: Intento['origen'];
  /** Botón principal de la última pantalla. */
  seguir: ReactNode;
  /** Jugadas de la partida que se muestran antes de cada pantalla. */
  tramos?: Map<string, string>;
  /** Ruta a la que se sale. */
  volver?: string;
}) {
  const perfil = usePerfil();
  const { recargar } = useEstado();
  const ctx = useMemo<CtxLeccion>(() => ({ leccion, version, posiciones }), [leccion, version, posiciones]);
  const titulo = useRef<HTMLHeadingElement>(null);
  const primera = useRef(true);
  const pausa = usePausaSugerida(perfil.ajustes.minutos);
  const plan = usePlan(origen === 'leccion' ? 'leccion' : null);

  const { run, despachar } = useMotor<LeccionRun, AccionLeccion>({
    clave,
    iniciar: (g) => retomarLeccion(ctx, g),
    reducir: (r, a) => avanzarLeccion(ctx, r, a),
    alCambiar: (antes, despues) => {
      for (const [ejercicioId, r] of Object.entries(despues.resultados))
        if (!antes.resultados[ejercicioId]) void registrarIntento({ perfilId: perfil.id, ejercicioId, tema: leccion.concepto, origen, ...r });
      const termino = despues.pasoId === 'fin';
      if (termino && antes.pasoId !== 'fin') void registrarAvance(perfil.id, clave, proporcion(leccion, despues), true);
      return !termino;
    },
  });

  const paso = run ? leccion.pasos[run.indice] : undefined;
  const ej = paso ? ejercicioDe(paso) : null;
  const guion = !paso ? '' : paso.tipo === 'explicacion' ? `${paso.titulo}. ${paso.texto}`
    : paso.tipo === 'practica' ? `${paso.titulo}. ${paso.texto} ${paso.ejercicio.enunciado}`
    : paso.tipo === 'ejercicio' ? paso.ejercicio.enunciado : paso.texto;

  useEffect(() => {
    if (!paso) return;
    if (!primera.current) { titulo.current?.focus({ preventScroll: true }); scrollTo(0, 0); }
    primera.current = false;
    if (perfil.ajustes.narracion) narrar(guion);
    return callar;
    // Solo al cambiar de pantalla.
  }, [paso?.id]);

  if (!run || !paso) return <main className="contenido" aria-busy="true" />;

  const salir = () => { callar(); void recargar().then(() => ir(volver)); };
  const cabecera = (
    <header className="cabecera cabecera-leccion">
      <button type="button" className="volver" onClick={salir}><Cerrar />Guardar y salir</button>
      <ol className="avance" aria-label={`Pantalla ${run.indice + 1} de ${leccion.pasos.length}`}>
        {leccion.pasos.map((p, i) => <li key={p.id} data-estado={i < run.indice ? 'hecho' : i === run.indice ? 'actual' : undefined} />)}
      </ol>
      {hayVoz() ? <button type="button" className="boton-icono" onClick={() => narrar(guion)} aria-label="Escuchar esta pantalla"><Bocina /></button> : <span />}
    </header>
  );
  const anterior = run.indice > 0 && (
    <button type="button" className="boton boton-suave" onClick={() => despachar({ tipo: 'anterior' })}>Anterior</button>
  );
  const continuar = <button type="button" className="boton" onClick={() => despachar({ tipo: 'siguiente' })}>Continuar</button>;
  const enPlan = origen === 'leccion' && plan?.plan.activo === true;
  const aviso = enPlan ? (paso.tipo === 'conclusion' ? null : <AvisoPlan vivo={plan} parte="leccion" salir={recargar} />) : pausa.visible && (
    <div className="aviso" role="status">
      <p>Llevas {perfil.ajustes.minutos} minutos. Tu avance está guardado.</p>
      <div><button type="button" className="boton boton-suave" onClick={salir}>Terminar por hoy</button>
        <button type="button" className="boton boton-suave" onClick={pausa.seguir}>Seguir</button></div>
    </div>
  );

  const jugadas = tramos?.has(paso.id) && <p className="tramo"><span className="solo-lector">Jugadas: </span><Texto plano>{tramos.get(paso.id)!}</Texto></p>;

  if (paso.tipo === 'conclusion') {
    return (
      <>
        {cabecera}
        <main className="cierre">
          <Pieza codigo={leccion.pieza} className="cierre-pieza" />
          <h1 ref={titulo} tabIndex={-1}><Texto plano>{paso.texto}</Texto></h1>
          <p>Terminaste «{leccion.titulo}».</p>
          <div className="acciones">
            {enPlan && <SeguirPlan vivo={plan} parte="leccion" salir={recargar} />}
            {seguir}
            <button type="button" className="boton boton-suave" onClick={salir}>{volver ? 'Ver todas las partidas' : 'Volver al inicio'}</button>
          </div>
          {aviso}
        </main>
      </>
    );
  }

  if (paso.tipo === 'explicacion') {
    return (
      <>
        {cabecera}
        <main className="pantalla">
          <div className="pantalla-tablero">
            <Ver key={paso.id} pos={posiciones.get(paso.posicion)!} etiqueta={paso.titulo} bando={leccion.bando} marcas={paso.marcas ?? []} flechas={paso.flechas ?? []} />
          </div>
          <div className="pantalla-panel">
            <h1 ref={titulo} tabIndex={-1}>{paso.titulo}</h1>
            {jugadas}
            <p className="explicacion"><Texto>{paso.texto}</Texto></p>
            <div className="pie">
              {aviso}
              <div className="acciones">{continuar}{anterior}</div>
            </div>
          </div>
        </main>
      </>
    );
  }

  const pos = posiciones.get(ej!.posicion)!;
  const r = run.paso;
  const nEj = leccion.pasos.filter((p, i) => p.tipo === 'ejercicio' && i <= run.indice).length;
  const totalEj = leccion.pasos.filter((p) => p.tipo === 'ejercicio').length;
  const pie = (
    <>
      {aviso}
      <BotonesEjercicio ej={ej!} run={r} despachar={despachar} resuelto={continuar}>{anterior}</BotonesEjercicio>
    </>
  );
  return (
    <>
      {cabecera}
      <main>
        <Ejercitar key={paso.id} ej={ej!} pos={pos} run={r} despachar={despachar} pie={pie} bando={leccion.bando}
          titulo={<><h1 ref={titulo} tabIndex={-1}>{paso.tipo === 'practica' ? paso.titulo : origen === 'partida' ? `Adivina la jugada ${nEj} de ${totalEj}` : `Ejercicio ${nEj} de ${totalEj}`}</h1>{jugadas}</>}
          {...(paso.tipo === 'practica' ? { texto: paso.texto } : {})} />
      </main>
    </>
  );
}

/** Tablero de una explicación. En las partidas, antes pasan las jugadas que llevan hasta aquí. */
function Ver({ pos, etiqueta, bando, marcas, flechas }: { pos: Posicion; etiqueta: string; bando?: 'w' | 'b' | undefined; marcas: string[]; flechas: string[] }) {
  const { fen, ultima } = inicioDe(pos);
  const camino = useCamino(pos.antes?.length ? [...pos.antes, pos.fen] : undefined);
  return (
    <Tablero fen={camino ?? fen} modo="ver" orientacion={bando === 'b' ? 'black' : 'white'} etiqueta={etiqueta}
      ultima={camino ? null : ultima} marcas={camino ? [] : marcas} flechas={camino ? [] : flechas} />
  );
}

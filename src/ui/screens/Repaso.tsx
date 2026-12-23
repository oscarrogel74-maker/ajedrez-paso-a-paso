import { useEffect, useState } from 'react';
import { cargarTactica, ejercicioDeLeccion } from '../../content/index.ts';
import { guardarRepasos, registrarAvance, registrarIntento } from '../../data/db.ts';
import { avanzarRepaso, finDelDia, iniciarRepaso, pendientes, repasar, TOPE_DIARIO, type AccionRepaso, type Pieza, type RepasoRun, type Tarjeta } from '../../domain/repaso.ts';
import { comoEjercicio } from '../../domain/tactica.ts';
import { BotonesEjercicio } from '../components/Botones.tsx';
import { Ejercitar } from '../components/Ejercitar.tsx';
import { Cerrar, Marco } from '../components/Marco.tsx';
import { AvisoPlan, SeguirPlan, usePlan } from '../components/Plan.tsx';
import { useEnfoque } from '../enfoque.ts';
import { useEstado, useMotor, usePerfil } from '../estado.tsx';
import { ir } from '../ruta.ts';

/** Cuándo vuelve la próxima posición. Si hoy se llegó al tope, lo dice sin convertirlo en deuda. */
export function cuandoVuelve(tarjetas: Tarjeta[], hechasHoy: number): string {
  if (tarjetas.length === 0) return 'Todavía no hay nada que repasar.';
  const hoy = finDelDia(Date.now());
  if (hechasHoy >= TOPE_DIARIO) return 'Suficiente por hoy. Mañana sigues.';
  const dias = Math.max(1, Math.ceil((Math.min(...tarjetas.map((t) => t.vence)) - hoy) / 86_400_000));
  return dias === 1 ? 'Nada por hoy. Mañana vuelve la próxima.' : `Nada por hoy. La próxima vuelve en ${dias} días.`;
}

type Buscar = (clave: string) => Pieza | null;

export function Repaso() {
  const { tarjetas, recargar } = useEstado();
  const [buscar, setBuscar] = useState<Buscar | null>(null);
  useEffect(() => {
    let vivo = true;
    // Los problemas solo hacen falta si alguna tarjeta viene del entrenador.
    const problemas = tarjetas.some((t) => t.clave.startsWith('problema:')) ? cargarTactica() : Promise.resolve([]);
    void Promise.all([problemas, recargar()]).then(([ps]) => {
      const porId = new Map(ps.map((p) => [p.id, p]));
      const f: Buscar = (clave) => {
        const [tipo, id = ''] = clave.split(':');
        if (tipo === 'ejercicio') return ejercicioDeLeccion(id);
        const p = porId.get(id);
        return p ? comoEjercicio(p, false) : null;
      };
      if (vivo) setBuscar(() => f);
    });
    return () => { vivo = false; };
    // Solo al entrar.
  }, []);
  return buscar ? <Reproductor buscar={buscar} /> : <main className="contenido" aria-busy="true" />;
}

function Reproductor({ buscar }: { buscar: Buscar }) {
  const perfil = usePerfil();
  const { tarjetas, repasosHoy, recargar } = useEstado();
  const [fin, setFin] = useState(false);
  const plan = usePlan(fin ? null : 'repaso');
  const { run, despachar } = useMotor<RepasoRun, AccionRepaso>({
    clave: 'repaso',
    guardarInicio: false,
    iniciar: (g) => {
      const viva = g && g.cola.every((c) => tarjetas.some((t) => t.clave === c) && buscar(c));
      return viva ? g : iniciarRepaso(pendientes(tarjetas.filter((t) => buscar(t.clave)), Date.now(), repasosHoy).map((t) => t.clave), buscar);
    },
    reducir: (r, a) => avanzarRepaso(r, a, buscar),
    alCambiar: (antes, despues) => {
      for (const [clave, d] of Object.entries(despues.hechas)) {
        const t = antes.hechas[clave] ? undefined : tarjetas.find((x) => x.clave === clave);
        if (!t) continue;
        void guardarRepasos([repasar(t, d, Date.now())]);
        void registrarIntento({ perfilId: perfil.id, ejercicioId: clave.split(':')[1]!, tema: buscar(clave)!.ej.tema ?? '', origen: 'repaso', ...d });
      }
      const termino = despues.indice >= despues.cola.length;
      if (termino) {
        const ds = Object.values(despues.hechas);
        void registrarAvance(perfil.id, 'repaso', ds.filter((d) => d.errores === 0 && !d.revelado).length / Math.max(1, ds.length), false).then(recargar);
        setFin(true);
      }
      return !termino;
    },
  });
  useEnfoque(run ? (run.indice < run.cola.length ? String(run.indice) : 'fin') : undefined);
  if (!run) return <main className="contenido" aria-busy="true" />;
  const salir = () => void recargar().then(() => ir(''));
  const clave = run.cola[run.indice];
  const p = clave ? buscar(clave) : null;

  if (!p || !run.paso) {
    const ds = Object.values(run.hechas);
    const bien = ds.filter((d) => d.errores === 0 && !d.revelado).length;
    return (
      <Marco titulo="Repaso">
        <div className="reposo">
          {fin ? (
            <>
              <p>Repasaste {ds.length} {ds.length === 1 ? 'posición' : 'posiciones'}; {bien === ds.length ? 'todas' : bien} a la primera. {bien < ds.length && 'Las que costaron vuelven antes.'}</p>
              <div className="acciones"><SeguirPlan vivo={plan} parte="repaso" salir={recargar} /><a className="boton" href="#/">Volver al inicio</a></div>
            </>
          ) : (
            <>
              <p>{cuandoVuelve(tarjetas, repasosHoy)}</p>
              <p className="ayuda">Al terminar una lección, sus posiciones entran aquí. Las que fallas vuelven pronto; las que dominas, cada vez más tarde.</p>
              <div className="acciones"><a className="boton" href="#/">Volver al inicio</a></div>
            </>
          )}
        </div>
      </Marco>
    );
  }
  const r = run.paso;
  return (
    <>
      <header className="cabecera cabecera-leccion">
        <button type="button" className="volver" onClick={salir}><Cerrar />Guardar y salir</button>
        <progress max={run.cola.length} value={run.indice + (r.estado === 'resuelto' ? 1 : 0)} aria-label="Avance del repaso" />
        <span />
      </header>
      <main>
        <Ejercitar key={clave} ej={p.ej} pos={p.pos} run={r} despachar={despachar}
          titulo={<h1>Repaso {run.indice + 1} de {run.cola.length}</h1>}
          pie={<><AvisoPlan vivo={plan} parte="repaso" salir={recargar} /><BotonesEjercicio ej={p.ej} run={r} despachar={despachar} resuelto={
            <button type="button" className="boton" onClick={() => despachar({ tipo: 'siguiente' })}>{run.indice + 1 < run.cola.length ? 'Continuar' : 'Terminar'}</button>
          } /></>} />
      </main>
    </>
  );
}

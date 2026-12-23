import { useCallback, useEffect, useRef, useState } from 'react';
import { guardarSesion, leerSesion } from '../../data/db.ts';
import { avisar, completar, hecha, META, minutosDe, PARTES, planDe, sumar, type Parte, type PlanDia } from '../../domain/plan.ts';
import { pendientes } from '../../domain/repaso.ts';
import { useDestino } from '../destino.ts';
import { useEstado, usePerfil } from '../estado.tsx';
import { ir } from '../ruta.ts';

const TIC = 5000;
const NOMBRE: Record<Parte, string> = { repaso: 'Repaso', leccion: 'Lección', tactica: 'Táctica' };
const PASAR: Record<Parte, string> = { repaso: 'Pasar al repaso', leccion: 'Pasar a la lección', tactica: 'Pasar a la táctica' };

export interface PlanVivo {
  plan: PlanDia;
  /** Primera parte sin hacer que hoy tiene algo que ofrecer. */
  siguiente: Parte | null;
  disponible: (p: Parte) => boolean;
  ruta: (p: Parte) => string;
  cambiar: (f: (p: PlanDia) => PlanDia) => void;
}

/** El plan de hoy. Con `parte`, suma el tiempo que esta pantalla está a la vista y lo guarda cada pocos segundos. */
export function usePlan(parte: Parte | null): PlanVivo | null {
  const perfil = usePerfil();
  const { tarjetas, repasosHoy } = useEstado();
  const destino = useDestino();
  const actual = useRef<PlanDia | null>(null);
  const [plan, setPlan] = useState<PlanDia | null>(null);
  const cambiar = useCallback((f: (p: PlanDia) => PlanDia) => {
    if (!actual.current) return;
    const p = f(planDe(actual.current, Date.now()));
    if (p === actual.current) return;
    actual.current = p;
    setPlan(p);
    void guardarSesion(perfil.id, 'plan', p);
  }, [perfil.id]);
  useEffect(() => {
    let vivo = true;
    void leerSesion(perfil.id, 'plan').then((s) => {
      if (!vivo) return;
      actual.current = planDe(s?.datos as PlanDia | undefined, Date.now());
      setPlan(actual.current);
    });
    return () => { vivo = false; };
  }, [perfil.id]);
  useEffect(() => {
    if (!parte) return;
    let antes = Date.now();
    const sumarAhora = () => {
      const ahora = Date.now();
      // Con la pantalla apagada los relojes se detienen: ese rato no cuenta como estudio.
      const ms = Math.min(ahora - antes, TIC * 2);
      antes = ahora;
      if (document.visibilityState === 'visible') cambiar((p) => sumar(p, parte, ms));
    };
    const t = setInterval(sumarAhora, TIC);
    return () => { clearInterval(t); sumarAhora(); };
  }, [parte, cambiar]);
  if (!plan) return null;
  const disponible = (p: Parte) =>
    p === 'repaso' ? pendientes(tarjetas, Date.now(), repasosHoy).length > 0 : p === 'leccion' ? /^(leccion|examen)\//.test(destino.ruta) : true;
  return {
    plan, cambiar, disponible,
    siguiente: PARTES.find((p) => !hecha(plan, p) && disponible(p)) ?? null,
    ruta: (p) => (p === 'leccion' ? destino.ruta : p),
  };
}

/** Al cumplir los cinco minutos propone seguir con la otra parte. Una sola vez, y nunca corta lo que se está haciendo. */
export function AvisoPlan({ vivo, parte, salir }: { vivo: PlanVivo | null; parte: Parte; salir: () => Promise<void> }) {
  if (!vivo?.plan.activo || vivo.plan.ms[parte] < META || vivo.plan.avisadas.includes(parte)) return null;
  const { siguiente, ruta, cambiar } = vivo;
  const seguir = () => cambiar((p) => avisar(p, parte));
  return (
    <div className="aviso" role="status">
      <p>{siguiente ? 'Van 5 minutos de esta parte. Lo que haces está guardado.' : 'Con esto completas el plan de hoy.'}</p>
      <div>
        <button type="button" className="boton boton-suave" onClick={() => { seguir(); void salir().then(() => ir(siguiente ? ruta(siguiente) : '')); }}>{siguiente ? PASAR[siguiente] : 'Terminar por hoy'}</button>
        <button type="button" className="boton boton-suave" onClick={seguir}>Seguir aquí</button>
      </div>
    </div>
  );
}

/** Botón para el final de una parte. Da la parte por hecha: ya no queda nada en ella por ahora. */
export function SeguirPlan({ vivo, parte, salir }: { vivo: PlanVivo | null; parte: Parte; salir: () => Promise<void> }) {
  const activo = vivo?.plan.activo === true;
  const cambiar = vivo?.cambiar;
  useEffect(() => { if (activo) cambiar?.((p) => completar(p, parte)); }, [activo, cambiar, parte]);
  if (!activo || !hecha(vivo!.plan, parte)) return null;
  const { siguiente, ruta } = vivo!;
  return siguiente
    ? <button type="button" className="boton" onClick={() => void salir().then(() => ir(ruta(siguiente)))}>{PASAR[siguiente]}</button>
    : <p className="ayuda">Completaste el plan de hoy.</p>;
}

export function PlanHoy() {
  const vivo = usePlan(null);
  if (!vivo) return null;
  const { plan, siguiente, disponible, ruta, cambiar } = vivo;
  const minutos = PARTES.reduce((a, p) => a + minutosDe(plan, p), 0);
  const empezado = minutos > 0 || plan.listas.length > 0 || plan.activo;
  return (
    <section className="plan" aria-labelledby="plan-titulo">
      <div className="nivel-cabeza"><h2 id="plan-titulo">Plan de hoy</h2><span className="ayuda">15 minutos</span></div>
      <ol>
        {PARTES.map((p) => {
          const lista = hecha(plan, p);
          const m = minutosDe(plan, p);
          return (
            <li key={p} data-estado={lista ? 'hecha' : p === siguiente ? 'sigue' : undefined}>
              <strong>{NOMBRE[p]}</strong>
              <span>{lista ? 'Hecho' : !disponible(p) ? 'Nada por hoy' : m > 0 ? `${m} de 5 min` : '5 min'}</span>
            </li>
          );
        })}
      </ol>
      {siguiente
        ? <a className="boton boton-suave" href={`#/${ruta(siguiente)}`} onClick={() => cambiar((p) => ({ ...p, activo: true }))}>{empezado ? 'Seguir el plan' : 'Empezar el plan'}</a>
        : <p className="ayuda">Completaste el plan de hoy.</p>}
    </section>
  );
}

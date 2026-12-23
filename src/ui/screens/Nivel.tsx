import type { ReactNode } from 'react';
import { NIVELES, nivelesListos } from '../../content/index.ts';
import { nivelAbierto } from '../../domain/niveles.ts';
import { Mapa } from '../components/Mapa.tsx';
import { Marco } from '../components/Marco.tsx';
import { useEstado, usePerfil } from '../estado.tsx';

/** Deja pasar solo a los niveles abiertos; a los demás les dice cómo se abren. */
export function SiAbierto({ nivel, children }: { nivel: number; children: ReactNode }) {
  const perfil = usePerfil();
  const { avances } = useEstado();
  const n = NIVELES[nivel];
  if (!n || !nivelesListos(perfil.audience).includes(nivel))
    return <Marco titulo={n ? n.nombre : 'Esta página no existe'}><p>{n ? 'Este nivel está en preparación.' : 'Vuelve al inicio para seguir.'}</p></Marco>;
  if (nivelAbierto(nivel, avances)) return children;
  const previo = NIVELES[nivel - 1]!;
  return (
    <Marco titulo={`Nivel ${n.n}: ${n.nombre}`}>
      <p>Se abre al aprobar el examen de {previo.nombre}, o si superas ese nivel en la prueba de ubicación.</p>
      <div className="acciones">
        <a className="boton" href={nivelAbierto(nivel - 1, avances) ? `#/examen/${previo.n}` : '#/'}>{nivelAbierto(nivel - 1, avances) ? `Ir al examen de ${previo.nombre}` : 'Volver al inicio'}</a>
        <a className="boton boton-suave" href="#/ubicacion">Hacer la prueba de ubicación</a>
      </div>
    </Marco>
  );
}

export function Nivel({ nivel }: { nivel: number }) {
  return (
    <SiAbierto nivel={nivel}>
      <Marco titulo={`Nivel ${nivel}: ${NIVELES[nivel]?.nombre}`}>
        <div className="nivel-solo"><Mapa nivel={nivel} titulo={false} /></div>
      </Marco>
    </SiAbierto>
  );
}

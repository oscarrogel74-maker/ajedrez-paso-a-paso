import type { ReactNode } from 'react';
import { usePerfil } from '../estado.tsx';
import { Avatar } from './Avatar.tsx';

/** Marco de las pantallas generales: vuelve al inicio y muestra de quién es la sesión. */
export function Marco({ titulo, children }: { titulo?: string; children: ReactNode }) {
  const perfil = usePerfil();
  return (
    <>
      <header className="cabecera">
        {titulo ? <a className="volver" href="#/"><Atras />Inicio</a> : <span className="marca">Ajedrez paso a paso</span>}
        <a className="cabecera-perfil" href="#/ajustes" aria-label={`Ajustes de ${perfil.nombre}`}>
          <span>{perfil.nombre}</span>
          <Avatar avatar={perfil.avatar} />
        </a>
      </header>
      <main className="contenido">
        {titulo && <h1>{titulo}</h1>}
        {children}
      </main>
    </>
  );
}

export const Atras = () => (
  <svg className="icono" viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5L8 12l6.5 6.5" /></svg>
);
export const Bocina = () => (
  <svg className="icono" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 010 6M18 6.5a8 8 0 010 11" /></svg>
);
export const Cerrar = () => (
  <svg className="icono" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
);

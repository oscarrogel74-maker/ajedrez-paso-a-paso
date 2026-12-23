import { useEffect, useRef } from 'react';
import { Pieza } from './Pieza.tsx';

const OPCIONES = [['q', 'Dama'], ['r', 'Torre'], ['b', 'Alfil'], ['n', 'Caballo']] as const;

export function Coronacion({ color, onElegir, onCancelar }: { color: 'w' | 'b'; onElegir: (p: string) => void; onCancelar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className="dialogo coronacion" aria-labelledby="corona-titulo" onClose={onCancelar}>
      <h2 id="corona-titulo">¿En qué pieza se convierte?</h2>
      <div className="coronacion-opciones">
        {OPCIONES.map(([p, nombre]) => (
          <button key={p} type="button" onClick={() => onElegir(p)}>
            <Pieza codigo={color + p.toUpperCase()} />
            {nombre}
          </button>
        ))}
      </div>
      <button type="button" className="boton boton-suave" onClick={onCancelar}>Cancelar</button>
    </dialog>
  );
}

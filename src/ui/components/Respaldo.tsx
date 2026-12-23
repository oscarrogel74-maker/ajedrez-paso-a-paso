import { useRef, useState } from 'react';
import { exportar, importar, revisarRespaldo, type ResumenRespaldo } from '../../data/db.ts';
import type { Respaldo } from '../../data/types.ts';
import { useEstado } from '../estado.tsx';

export function Exportar() {
  const [hecho, setHecho] = useState('');
  async function guardar() {
    const texto = JSON.stringify(await exportar());
    const nombre = `ajedrez-copia-${new Date().toISOString().slice(0, 10)}.json`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([texto], { type: 'application/json' }));
    a.download = nombre;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    setHecho(`Copia guardada en tus descargas: ${nombre}`);
  }
  return (
    <>
      <button type="button" className="boton boton-suave" onClick={() => void guardar()}>Guardar una copia</button>
      <p role="status" className="ayuda">{hecho}</p>
    </>
  );
}

export function Importar({ etiqueta }: { etiqueta: string }) {
  const { recargar } = useEstado();
  const entrada = useRef<HTMLInputElement>(null);
  const dialogo = useRef<HTMLDialogElement>(null);
  const [mensaje, setMensaje] = useState('');
  const [listo, setListo] = useState<{ respaldo: Respaldo; resumen: ResumenRespaldo } | null>(null);

  async function abrir(f: File | undefined) {
    if (!f) return;
    const r = await revisarRespaldo(await f.text());
    if (entrada.current) entrada.current.value = '';
    if (!r) { setMensaje('Ese archivo no es una copia de esta app. Busca uno que empiece con «ajedrez-copia».'); return; }
    setMensaje('');
    setListo(r);
    dialogo.current?.showModal();
  }
  async function confirmar() {
    if (!listo) return;
    await importar(listo.respaldo);
    dialogo.current?.close();
    setMensaje('Copia restaurada.');
    await recargar();
  }
  return (
    <>
      <button type="button" className="boton boton-suave" onClick={() => entrada.current?.click()}>{etiqueta}</button>
      <input ref={entrada} type="file" accept="application/json,.json" hidden onChange={(e) => void abrir(e.target.files?.[0])} />
      <p role="status" className="ayuda">{mensaje}</p>
      <dialog ref={dialogo} className="dialogo" aria-labelledby="rest-titulo">
        <h2 id="rest-titulo">Restaurar esta copia</h2>
        {listo && (
          <>
            <p>Es del {new Date(listo.resumen.fecha).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' })} y contiene:</p>
            <ul>{listo.resumen.perfiles.map((p) => <li key={p.nombre}><strong>{p.nombre}</strong>, {p.lecciones} lecciones terminadas. {p.reemplaza ? 'Reemplaza el avance actual de este perfil.' : 'Se agrega como perfil nuevo.'}</li>)}</ul>
          </>
        )}
        <div className="acciones">
          <button type="button" className="boton" onClick={() => void confirmar()}>Restaurar</button>
          <button type="button" className="boton boton-suave" onClick={() => dialogo.current?.close()}>Cancelar</button>
        </div>
      </dialog>
    </>
  );
}

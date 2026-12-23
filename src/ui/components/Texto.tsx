import { createContext, use, useEffect, useRef, useState, type ReactNode } from 'react';
import { glosario } from '../../content/index.ts';
import { formatSan, speakSan } from '../../domain/notation.ts';
import { parseTexto } from '../../domain/richtext.ts';
import { usePerfil } from '../estado.tsx';

const Definir = createContext<(id: string) => void>(() => {});

/** Abre la definición de un término sin salir de la lección. */
export function ProveedorGlosario({ children }: { children: ReactNode }) {
  const [id, setId] = useState<string | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  const t = id ? glosario.get(id) : undefined;
  useEffect(() => { if (t && !ref.current?.open) ref.current?.showModal(); }, [t]);
  return (
    <Definir value={setId}>
      {children}
      {t && (
        <dialog ref={ref} className="dialogo" aria-labelledby="def-titulo" onClose={() => setId(null)}>
          <h2 id="def-titulo">{t.termino}</h2>
          <p>{t.definicion}</p>
          <button type="button" className="boton" onClick={() => ref.current?.close()}>Entendido</button>
        </dialog>
      )}
    </Definir>
  );
}

export function Texto({ children, plano = false }: { children: string; plano?: boolean }) {
  const { notacion } = usePerfil().ajustes;
  const definir = use(Definir);
  return parseTexto(children).map((s, i) => {
    if (s.tipo === 'texto') return <span key={i}>{s.texto}</span>;
    if (s.tipo === 'jugada')
      return (
        <strong key={i} className="jugada">
          <span aria-hidden="true">{formatSan(s.san, notacion)}</span>
          <span className="oculto">{speakSan(s.san)}</span>
        </strong>
      );
    if (plano) return <strong key={i}>{s.texto}</strong>;
    return <button key={i} type="button" className="termino" onClick={() => definir(s.id)}>{s.texto}</button>;
  });
}

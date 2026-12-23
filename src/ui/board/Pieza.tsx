import { defaultPieces } from 'react-chessboard';

export function Pieza({ codigo, className }: { codigo: string; className?: string }) {
  const Dibujo = defaultPieces[codigo];
  return <span className={className ?? 'pieza'} aria-hidden="true">{Dibujo?.({})}</span>;
}

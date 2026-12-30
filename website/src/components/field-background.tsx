import type { ReactNode } from 'react';

export function FieldBackground({ children }: { children: ReactNode }) {
  return <div className="field-site">{children}</div>;
}

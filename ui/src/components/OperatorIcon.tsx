import { useState } from 'react';
import './OperatorIcon.css';

const missing = new Set<string>();

export function operatorSlug(name: string) {
  const clean = name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/ø/g, 'o');
  if (!/^[a-z][a-z\s'-]*$/.test(clean)) return '';
  const slug = clean.replace(/[^a-z]/g, '');
  return slug === 'solidsnake' ? 'solid-snake' : slug;
}

export function OperatorIcon({ operator, size = 30 }: { operator?: string | null; size?: number }) {
  const name = operator?.trim() ?? '';
  return <Badge key={name} name={name} size={size} />;
}

function Badge({ name, size }: { name: string; size: number }) {
  const slug = operatorSlug(name);
  const [failed, setFailed] = useState(() => !slug || missing.has(slug));
  return <span aria-hidden="true" title={name || 'Operator unavailable'} className="operator-icon" style={{ width: size, height: size }}>
    {failed ? <span>{slug ? name.slice(0, 2).toUpperCase() : '—'}</span> :
      <img src={`/operators/${slug}.png`} alt="" width={size} height={size} draggable={false}
        onError={() => { missing.add(slug); setFailed(true); }} />}
  </span>;
}

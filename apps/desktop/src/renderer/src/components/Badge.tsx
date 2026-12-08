import type { ReactElement } from 'react';

type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger';

interface BadgeProps {
  tone?: BadgeTone;
  children: string;
}

export function Badge({ tone = 'neutral', children }: BadgeProps): ReactElement {
  return <span className={`badge badge--${tone}`}>{children}</span>;
}

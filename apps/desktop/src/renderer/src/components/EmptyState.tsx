import type { ReactElement, ReactNode } from 'react';

interface EmptyStateProps {
  title: string;
  text: ReactNode;
}

export function EmptyState({ title, text }: EmptyStateProps): ReactElement {
  return (
    <div className="empty-state">
      <h2 className="empty-state__title">{title}</h2>
      <p className="empty-state__text">{text}</p>
    </div>
  );
}

import type { ReactElement } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { t } from '@/i18n';

export function ReviewQueuePage(): ReactElement {
  return (
    <div className="page-stack">
      <PageHeader title={t('review.title')} subtitle={t('review.subtitle')} />
      <EmptyState title={t('review.empty.title')} text={t('review.empty.text')} />
    </div>
  );
}

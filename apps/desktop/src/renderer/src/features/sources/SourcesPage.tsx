import type { ReactElement } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { t } from '@/i18n';

export function SourcesPage(): ReactElement {
  return (
    <div className="page-stack">
      <PageHeader title={t('sources.title')} subtitle={t('sources.subtitle')} />
      <EmptyState title={t('sources.empty.title')} text={t('sources.empty.text')} />
    </div>
  );
}

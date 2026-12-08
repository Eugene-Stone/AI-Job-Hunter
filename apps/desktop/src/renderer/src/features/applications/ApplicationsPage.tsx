import type { ReactElement } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { t } from '@/i18n';

export function ApplicationsPage(): ReactElement {
  return (
    <div className="page-stack">
      <PageHeader title={t('applications.title')} subtitle={t('applications.subtitle')} />
      <EmptyState title={t('applications.empty.title')} text={t('applications.empty.text')} />
    </div>
  );
}

import type { ReactElement } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { t } from '@/i18n';

export function VacanciesPage(): ReactElement {
  return (
    <div className="page-stack">
      <PageHeader title={t('vacancies.title')} subtitle={t('vacancies.subtitle')} />
      <EmptyState title={t('vacancies.empty.title')} text={t('vacancies.empty.text')} />
    </div>
  );
}

import type { ReactElement } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { t } from '@/i18n';

export function ProfilePage(): ReactElement {
  return (
    <div className="page-stack">
      <PageHeader title={t('profile.title')} subtitle={t('profile.subtitle')} />
      <EmptyState title={t('profile.empty.title')} text={t('profile.empty.text')} />
    </div>
  );
}

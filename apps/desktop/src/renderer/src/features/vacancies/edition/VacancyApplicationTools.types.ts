import type { JobDetail } from '@shared/contracts';

export interface VacancyApplicationToolsProps {
  selected: JobDetail;
  archived: boolean;
  realSubmissionEnabled: boolean;
  onDetailChanged: (detail: JobDetail) => void;
  onReload: () => Promise<void>;
  onError: (message: string) => void;
}

export interface ApplicationBatchControlsProps {
  totalAll: number;
  realSubmissionEnabled: boolean;
  evalRunning: boolean;
  availabilityRunning: boolean;
  letterBatchRunning: boolean;
  onReload: () => Promise<void> | void;
  onError: (message: string) => void;
}

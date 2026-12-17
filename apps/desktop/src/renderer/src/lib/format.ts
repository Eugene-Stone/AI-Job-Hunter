import { t } from '@/i18n';

export function formatBytes(size: number): string {
  const units = [
    t('common.unit.b'),
    t('common.unit.kb'),
    t('common.unit.mb'),
    t('common.unit.gb'),
    t('common.unit.tb'),
  ];
  if (size <= 0) return `0 ${units[0]}`;
  let value = size;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  if (index === 0) return `${size} ${units[0]}`;
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[index]}`;
}

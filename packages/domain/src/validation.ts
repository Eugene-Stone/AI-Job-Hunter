import { z } from 'zod';

export function isHttpUrl(value: string): boolean {
  if (value.trim() !== value || value.length === 0) return false;
  if (/\s/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export const httpUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(2000)
  .refine(isHttpUrl, 'URL должен начинаться с http:// или https://');

export const optionalHttpUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (value) => value === '' || isHttpUrl(value),
    'URL должен начинаться с http:// или https://',
  );

export function baseDomainFromUrl(searchUrl: string): string {
  const hostname = new URL(searchUrl).hostname.toLowerCase().replace(/^www\./, '');
  const parts = hostname.split('.').filter(Boolean);
  // Для целевых источников (.ua, .com) регистрируемый домен — последние две части.
  // Это осознанно простое правило без зависимости от Public Suffix List.
  return parts.length > 2 ? parts.slice(-2).join('.') : hostname;
}

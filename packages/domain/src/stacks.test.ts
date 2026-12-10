import { describe, expect, it } from 'vitest';
import type { StackFilterSettings } from './stacks';
import { evaluateStackFilter, matchTechnologies } from './stacks';

const settings: StackFilterSettings = {
  enabled: true,
  skills: ['React', 'Next.js', 'HTML', 'CSS'],
  requiredTechnologies: ['React', 'Next.js'],
  undesirableTechnologies: ['Shopify', 'Angular', 'Vue.js'],
};

function evaluate(title: string, description: string, update: Partial<StackFilterSettings> = {}) {
  return evaluateStackFilter(title, description, { ...settings, ...update });
}

describe('stack filter', () => {
  it('rejects Shopify without React/Next.js', () => {
    const result = evaluate('Shopify Developer', 'Liquid themes');
    expect(result.rejected).toBe(true);
    expect(result.matchedUndesirable).toEqual(['Shopify']);
    expect(result.reason).toContain('Shopify');
  });

  it('passes Shopify with React', () => {
    expect(evaluate('Shopify Developer', 'React storefront').rejected).toBe(false);
  });

  it('rejects Angular without React/Next.js', () => {
    const result = evaluate('Angular Developer', 'TypeScript and RxJS');
    expect(result.rejected).toBe(true);
    expect(result.matchedUndesirable).toEqual(['Angular']);
  });

  it('passes Angular with Next.js', () => {
    expect(evaluate('Frontend Developer', 'Angular legacy + Next.js').rejected).toBe(false);
  });

  it('passes HTML/CSS without React/Next.js', () => {
    expect(evaluate('Верстальник', 'HTML, CSS, responsive layouts').rejected).toBe(false);
  });

  it('passes React without Shopify/Angular/Vue.js', () => {
    expect(evaluate('Senior React Developer', 'React, TypeScript, Redux').rejected).toBe(false);
  });

  it('does not apply the rule when the filter is disabled', () => {
    expect(evaluate('Shopify Developer', 'Liquid themes', { enabled: false }).rejected).toBe(false);
  });

  it('rejects when there are no required technologies configured', () => {
    const result = evaluate('Shopify Developer', 'Liquid themes', {
      requiredTechnologies: [],
    });
    expect(result.rejected).toBe(true);
    expect(result.reason).toContain('обязательных технологий');
  });

  it('matches technologies case-insensitively and through aliases', () => {
    expect(matchTechnologies(['Next.js'], 'Stack: NEXTJS')).toEqual(['Next.js']);
    expect(matchTechnologies(['Vue.js'], 'Vue 3 project')).toEqual(['Vue.js']);
    expect(matchTechnologies(['React'], 'React Native app')).toEqual(['React']);
  });
});

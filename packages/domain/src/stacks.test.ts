import { describe, expect, it } from 'vitest';
import { findUnsupportedStacks, hasReactStack, unsupportedStackReason } from './stacks';

describe('unsupported stacks', () => {
  it('detects Angular, Vue, Svelte and iOS without React', () => {
    expect(findUnsupportedStacks('Angular Developer', '')).toEqual(['Angular']);
    expect(findUnsupportedStacks('Frontend', 'Vue 3 / Nuxt 3')).toEqual(['Vue.js']);
    expect(findUnsupportedStacks('Frontend', 'SvelteKit')).toEqual(['Svelte']);
    expect(findUnsupportedStacks('Mobile', 'iOS, SwiftUI')).toEqual(['iOS']);
  });

  it('detects Laravel, Shopify, Java, Go, Python, .NET and PHP without React', () => {
    expect(findUnsupportedStacks('Developer', 'Laravel + PHP')).toEqual(
      ['Laravel', 'Python', 'PHP'].filter((item) => item !== 'Python'),
    );
    expect(findUnsupportedStacks('Java Developer', 'Spring')).toEqual(['Java']);
    expect(findUnsupportedStacks('Backend', 'Golang services')).toEqual(['Go']);
    expect(findUnsupportedStacks('Backend', 'Python and Django')).toEqual(['Python']);
    expect(findUnsupportedStacks('.NET Developer', 'ASP.NET Core')).toEqual(['.NET']);
    expect(findUnsupportedStacks('Shopify Developer', 'Liquid themes')).toEqual(['Shopify']);
    expect(findUnsupportedStacks('Backend', 'PHP 8')).toEqual(['PHP']);
  });

  it('does not flag a stack when React is present', () => {
    expect(findUnsupportedStacks('Frontend', 'React + Angular migration')).toEqual([]);
    expect(hasReactStack('React Native', 'iOS and Android')).toBe(true);
  });

  it('builds a human-readable reason', () => {
    expect(unsupportedStackReason('Vue Developer', '')).toContain('Vue.js');
    expect(unsupportedStackReason('React Developer', 'Angular legacy')).toBeNull();
  });
});

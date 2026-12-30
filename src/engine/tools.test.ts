import { describe, expect, it } from 'vitest';
import {
  cleanTrackingUrl,
  evaluateMath,
  evaluateQuickQuery,
  expandSnippet,
} from './tools';

describe('cleanTrackingUrl', () => {
  it('removes tracking parameters while keeping meaningful query params and hashes', () => {
    expect(
      cleanTrackingUrl(
        'https://example.com/article?utm_source=x&id=99&fbclid=abc#section',
      ),
    ).toBe('https://example.com/article?id=99#section');
    expect(cleanTrackingUrl('https://youtu.be/abc?si=12345')).toBe(
      'https://youtu.be/abc',
    );
    expect(cleanTrackingUrl('https://example.com/article?id=99')).toBeNull();
    expect(cleanTrackingUrl('plain text with https://example.com')).toBeNull();
  });
});

describe('expandSnippet', () => {
  it('expands date, time, iso, and clipboard variables', () => {
    const fixed = new Date(2026, 11, 30, 9, 5, 0);
    expect(
      expandSnippet('Date: {date} {time} ({year}) — {clipboard}', {
        now: fixed,
        clipboard: 'PR #42',
      }),
    ).toBe('Date: 2026-12-30 09:05 (2026) — PR #42');
  });
});

describe('evaluateMath and evaluateQuickQuery', () => {
  it('safely evaluates arithmetic expressions and percentages', () => {
    expect(evaluateMath('(1920 / 16) * 9')).toBe(1080);
    expect(evaluateMath('2^10')).toBe(1024);
    expect(evaluateMath('15% of 240')).toBe(36);
    expect(evaluateMath('10 / 0')).toBeNull();
    expect(evaluateMath('alert(1)')).toBeNull();
  });

  it('converts units, colors, timestamps, and dirty URLs', () => {
    expect(evaluateQuickQuery('32 f to c')?.copyValue).toBe('0 C');
    expect(evaluateQuickQuery('2048 mb to gb')?.copyValue).toBe('2 gb');
    expect(evaluateQuickQuery('#69def5')).toMatchObject({
      kind: 'color',
      swatch: '#69def5',
      copyValue: 'rgb(105, 222, 245)',
    });
    expect(
      evaluateQuickQuery('https://bondex.app/?utm_medium=social')?.copyValue,
    ).toBe('https://bondex.app/');
    expect(
      evaluateQuickQuery('epoch', new Date(1_700_000_000_000)),
    ).toMatchObject({
      kind: 'utility',
      copyValue: '1700000000',
    });
  });
});

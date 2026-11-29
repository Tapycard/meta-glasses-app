import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AA_LARGE, AA_TEXT, contrast } from './contrast.ts';
import { darkTheme, lightTheme, type Theme } from './theme.ts';

const themes: Array<[string, Theme]> = [
  ['light', lightTheme],
  ['dark', darkTheme],
];

const check = (label: string, fg: string, bg: string, base: string, min: number) => {
  const ratio = contrast(fg, bg, base);
  assert.ok(ratio >= min, `${label}: ${ratio.toFixed(2)} < ${min}`);
};

test('contrast helper matches known values', () => {
  assert.equal(Math.round(contrast('#000000', '#FFFFFF') * 10) / 10, 21);
  assert.equal(Math.round(contrast('#FFFFFF', '#FFFFFF') * 10) / 10, 1);
});

for (const [name, t] of themes) {
  const c = t.color;
  const opaque = [
    ['canvas', c.canvas],
    ['surface', c.surface],
    ['surfaceRaised', c.surfaceRaised],
  ] as const;

  test(`${name}: text colours are AA on every surface`, () => {
    for (const [bgName, bg] of opaque) {
      for (const key of ['text', 'textSecondary', 'textTertiary'] as const) {
        check(`${name} ${key} on ${bgName}`, c[key], bg, bg, AA_TEXT);
      }
    }
    // Inputs and segmented tracks sit on a surface.
    for (const key of ['text', 'textSecondary', 'textTertiary'] as const) {
      check(`${name} ${key} on surfaceSunken`, c[key], c.surfaceSunken, c.surface, AA_TEXT);
    }
  });

  test(`${name}: primary and secondary buttons are AA`, () => {
    check(`${name} textOnPrimary on primary`, c.textOnPrimary, c.primary, c.surface, AA_TEXT);
    check(`${name} textOnPrimary on primaryPressed`, c.textOnPrimary, c.primaryPressed, c.surface, AA_TEXT);
    check(`${name} text on secondary`, c.text, c.secondary, c.surface, AA_TEXT);
    check(`${name} text on secondaryPressed`, c.text, c.secondaryPressed, c.surface, AA_TEXT);
  });

  test(`${name}: status colours are AA as text, on surfaces and on their soft fills`, () => {
    for (const s of ['success', 'warning', 'danger', 'neutral'] as const) {
      const soft = c[`${s}Soft` as const];
      for (const [bgName, bg] of opaque) {
        check(`${name} ${s} on ${bgName}`, c[s], bg, bg, AA_TEXT);
        check(`${name} ${s} on ${s}Soft over ${bgName}`, c[s], soft, bg, AA_TEXT);
      }
    }
  });

  test(`${name}: control outlines and focus ring meet 3:1`, () => {
    for (const [bgName, bg] of opaque) {
      check(`${name} borderStrong on ${bgName}`, c.borderStrong, bg, bg, AA_LARGE);
      check(`${name} focus on ${bgName}`, c.focus, bg, bg, AA_LARGE);
    }
  });

  test(`${name}: white text on a danger button (SOS) is AA large`, () => {
    // SOS / delete buttons: bold 16+ white on danger. Light needs full AA; dark uses dark text instead.
    if (!t.dark) check(`${name} white on danger`, '#FFFFFF', c.danger, c.surface, AA_TEXT);
    else check(`${name} canvas on danger`, c.canvas, c.danger, c.surface, AA_TEXT);
  });
}

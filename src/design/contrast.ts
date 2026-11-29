// WCAG 2.x contrast, so "AA" is checked by a test (contrast.test.ts), not assumed.
// Accepts #RRGGBB and rgba(r,g,b,a); a translucent colour is first blended onto its background.

type RGB = [number, number, number];

function parse(c: string): { rgb: RGB; a: number } {
  if (c.startsWith('#')) {
    const n = parseInt(c.slice(1), 16);
    return { rgb: [(n >> 16) & 255, (n >> 8) & 255, n & 255], a: 1 };
  }
  const m = c.match(/rgba?\(([^)]+)\)/);
  if (!m) throw new Error(`Unsupported colour: ${c}`);
  const [r, g, b, a = '1'] = m[1].split(',').map((x) => x.trim());
  return { rgb: [Number(r), Number(g), Number(b)], a: Number(a) };
}

// The colour you actually see when `top` is drawn over `bottom` (which must be opaque).
export function blend(top: string, bottom: string): RGB {
  const t = parse(top);
  const b = parse(bottom);
  if (b.a < 1) throw new Error(`Background must be opaque: ${bottom}`);
  return t.rgb.map((v, i) => Math.round(v * t.a + b.rgb[i] * (1 - t.a))) as RGB;
}

function luminance([r, g, b]: RGB): number {
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function toHex([r, g, b]: RGB): string {
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}

// Contrast of `fg` drawn on `bg`, where `bg` itself may be translucent over `base`.
export function contrast(fg: string, bg: string, base = '#FFFFFF'): number {
  const bgRgb = blend(bg, base);
  const fgRgb = blend(fg, toHex(bgRgb));
  const l1 = luminance(fgRgb);
  const l2 = luminance(bgRgb);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

export const AA_TEXT = 4.5; // normal text
export const AA_LARGE = 3; // text >= 18.66 px bold / 24 px regular, and UI component outlines

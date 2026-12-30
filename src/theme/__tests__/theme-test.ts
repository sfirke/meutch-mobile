import { colors, radii, shadows } from '../index';

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;

    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);

  return (light + 0.05) / (dark + 0.05);
}

describe('theme', () => {
  test.each([
    ['text', 'surface'],
    ['secondary', 'background'],
    ['secondary', 'surface'],
    ['secondary', 'secondaryBackground'],
    ['primaryDark', 'background'],
    ['primaryDark', 'surface'],
    ['primaryDark', 'secondaryBackground'],
    ['onPrimaryText', 'primaryDark'],
    ['onPrimaryText', 'success'],
    ['onPrimaryText', 'danger'],
  ] as const)('%s is readable on %s', (foreground, background) => {
    expect(
      contrast(colors[foreground], colors[background]),
    ).toBeGreaterThanOrEqual(4.5);
  });

  test('pins the brand colors', () => {
    expect(colors.primary).toBe('#4fd1c7');
    expect(colors.primaryDark).toBe('#0f5f5c');
    expect(colors.secondary).toBe('#5b6a6e');
    expect(colors.warning).toBe('#f6ad55');
    expect(colors.background).toBe('#fffffe');
    expect(colors.surface).toBe('#f7fafc');
    expect(colors.border).toBe('#e2e8f0');
    expect(colors.text).toBe('#2d3748');
  });

  test('pins the status colors', () => {
    expect(colors.success).toBe('#198754');
  });

  test('pins the card radii', () => {
    expect(radii.lg).toBe(24);
    expect(radii.md).toBe(20);
    expect(radii.sm).toBe(14);
  });

  test('pins the card shadow', () => {
    expect(shadows.card).toEqual({
      shadowColor: colors.text,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.06,
      shadowRadius: 16,
      elevation: 2,
    });
  });
});

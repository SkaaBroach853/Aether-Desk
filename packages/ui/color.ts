// Choose a readable foreground, preserving the stationery ink when contrast permits.
function rgb(hex: string): number[] {
  let value = hex.replace('#', '');
  if (value.length === 3)
    value = value
      .split('')
      .map((c) => c + c)
      .join('');
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16) || 0);
}
function luminance(values: number[]) {
  const [r, g, b] = values.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}
export function readableInk(color: string, material = 'paper', editor = false): string {
  const backgrounds: Record<string, string> = {
    chalkboard: '#35473c',
    whiteboard: '#fcfdf9',
    kraft: '#d9bf94',
  };
  let background = rgb(backgrounds[material] || color);
  if (editor && !backgrounds[material]) background = background.map((v) => v * 0.7 + 255 * 0.3);
  const level = luminance(background),
    ink = luminance(rgb('#344132'));
  const ratio = (Math.max(level, ink) + 0.05) / (Math.min(level, ink) + 0.05);
  if (ratio >= 5) return '#344132';
  return 1.05 / (level + 0.05) > (level + 0.05) / 0.05 ? '#ffffff' : '#000000';
}

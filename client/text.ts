/**
 * Crisp text on a pixel-art canvas. The canvas is scaled up by an integer factor, so text drawn with the scaled
 * transform and a 1-unit offset "shadow" looks doubled. Instead the glyphs are drawn at real screen resolution,
 * positioned from the current transform, with a thin round outline.
 */
export const FONT = '"DejaVu Sans Mono", Consolas, "Courier New", monospace';

export function wtext(c: CanvasRenderingContext2D, text: string, x: number, y: number, color = '#fff', align: CanvasTextAlign = 'left', size = 6, alpha = 1): void {
  if (!text) return;
  const m = c.getTransform(); const k = m.a;
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.font = `bold ${Math.max(6, Math.round(size * k))}px ${FONT}`;
  c.textAlign = align; c.textBaseline = 'alphabetic';
  c.lineJoin = 'round'; c.lineWidth = Math.max(2, k * 0.55);
  c.globalAlpha = alpha * c.globalAlpha;
  const sx = Math.round(m.a * x + m.e); const sy = Math.round(m.d * y + m.f);
  c.strokeStyle = 'rgba(0,0,0,0.92)'; c.strokeText(text, sx, sy);
  c.fillStyle = color; c.fillText(text, sx, sy);
  c.restore();
}

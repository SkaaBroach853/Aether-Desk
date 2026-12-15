import { useEffect, useRef } from 'react';
import type { Note } from '../../../../packages/shared/types';
import { paperFallState, renderPaperFall } from '../../../../packages/physics/paper';
import { inkPath } from './InkCanvas';

export default function FallingPaper({
  note,
  cinematic,
  onComplete,
}: {
  note: Note;
  cinematic: boolean;
  onComplete: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    complete = useRef(onComplete);
  complete.current = onComplete;
  useEffect(() => {
    const texture = document.createElement('canvas');
    const width = 360,
      height = 440;
    texture.width = width * 2;
    texture.height = height * 2;
    const ctx = texture.getContext('2d')!;
    ctx.scale(2, 2);
    ctx.fillStyle = note.color;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#344132';
    ctx.font = '600 19px Segoe UI';
    ctx.fillText(note.title, 24, 38, width - 48);
    ctx.font = '14px Segoe UI';
    const words = [note.text, ...note.tasks.map((t) => (t.done ? '✓ ' : '□ ') + t.text)]
      .join('\n')
      .split(/\s+/);
    let line = '',
      y = 77;
    for (const word of words) {
      if (ctx.measureText(line + word).width > width - 48) {
        ctx.fillText(line, 24, y);
        y += 24;
        line = '';
      }
      line += word + ' ';
      if (y > height - 24) break;
    }
    if (y <= height - 24) ctx.fillText(line, 24, y);
    ctx.save();
    ctx.translate(0, 55);
    for (const stroke of note.ink) {
      ctx.fillStyle = stroke.color;
      ctx.globalAlpha = stroke.opacity;
      ctx.fill(new Path2D(inkPath(stroke)));
    }
    ctx.restore();
    const options = {
      width,
      height,
      x: innerWidth / 2,
      y: innerHeight * 0.3,
      viewportWidth: innerWidth,
      viewportHeight: innerHeight,
      cinematic,
      image: texture.toDataURL(),
    };
    let cancelled = false,
      renderer: Awaited<ReturnType<typeof renderPaperFall>> | undefined;
    const timeout = setTimeout(
      () => complete.current(),
      paperFallState(0, options).duration * 1000 + 50,
    );
    void renderPaperFall(canvas.current!, options, paperFallState)
      .then((result) => {
        renderer = result;
        if (cancelled) result.dispose();
        else result.start();
      })
      .catch(() => complete.current());
    return () => {
      cancelled = true;
      clearTimeout(timeout);
      renderer?.dispose();
    };
  }, [note, cinematic]);
  return <canvas ref={canvas} className="falling-paper-canvas" aria-label="Falling paper" />;
}

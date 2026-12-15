import React, { useEffect, useRef, useState } from 'react';
import { getStroke } from 'perfect-freehand';
import type { InkPoint, InkStroke } from '../../../../packages/shared/types';
import { recognizeGesture, type GestureResult } from '../../../../packages/gestures';
export function inkPath(s: InkStroke) {
  const presets: Record<string, { thinning: number; smoothing: number; scale: number }> = {
    ballpoint: { thinning: 0.35, smoothing: 0.65, scale: 1 },
    fountain: { thinning: 0.8, smoothing: 0.75, scale: 1.25 },
    gel: { thinning: 0.2, smoothing: 0.8, scale: 1 },
    pencil: { thinning: 0.45, smoothing: 0.35, scale: 0.9 },
    'mechanical-pencil': { thinning: 0.15, smoothing: 0.4, scale: 0.55 },
    marker: { thinning: 0.05, smoothing: 0.7, scale: 2 },
    highlighter: { thinning: 0, smoothing: 0.75, scale: 1 },
    brush: { thinning: 0.95, smoothing: 0.8, scale: 1.8 },
    calligraphy: { thinning: 0.85, smoothing: 0.65, scale: 1.45 },
  };
  const style = presets[s.tool] || presets.ballpoint;
  const tilt =
    s.points.reduce((a, p) => a + Math.abs(p.tiltX || 0), 0) / Math.max(1, s.points.length);
  const p = getStroke(
    s.points.map((p) => [p.x, p.y, p.pressure]),
    {
      size: s.width * style.scale * (s.tool === 'calligraphy' ? 1 + tilt / 180 : 1),
      thinning: style.thinning,
      smoothing: style.smoothing,
      streamline: 0.45,
      simulatePressure: false,
      start: { taper: s.tool === 'brush' ? s.width * 2 : 0 },
      end: { taper: s.tool === 'brush' || s.tool === 'fountain' ? s.width * 2 : 0 },
    },
  );
  if (!p.length) return '';
  const last = p[p.length - 1];
  return (
    `M${(last[0] + p[0][0]) / 2},${(last[1] + p[0][1]) / 2} ` +
    p
      .map((v, i) => {
        const n = p[(i + 1) % p.length];
        return `Q${v[0]},${v[1]} ${(v[0] + n[0]) / 2},${(v[1] + n[1]) / 2}`;
      })
      .join(' ') +
    ' Z'
  );
}
export default function InkCanvas({
  strokes,
  onChange,
  active,
  onGesture,
  onStatus,
}: {
  strokes: InkStroke[];
  onChange: (s: InkStroke[]) => void;
  active: boolean;
  onGesture?: (r: GestureResult) => void;
  onStatus?: (s: string) => void;
}) {
  const [tool, setTool] = useState('ballpoint'),
    [color, setColor] = useState('#263d35'),
    [width, setWidth] = useState(4),
    [opacity, setOpacity] = useState(1),
    [draft, setDraft] = useState<InkPoint[]>([]),
    [selected, setSelected] = useState<string[]>([]),
    [visibleStrokes, setVisibleStrokes] = useState(strokes),
    [height, setHeight] = useState(230),
    [controlsBottom, setControlsBottom] = useState(230),
    [, version] = useState(0);
  const layer = useRef<HTMLDivElement>(null),
    previous = useRef(strokes);
  const current = useRef<InkPoint[]>([]),
    pointer = useRef<number | null>(null),
    past = useRef<InkStroke[][]>([]),
    future = useRef<InkStroke[][]>([]),
    pending = useRef<InkPoint[][]>([]),
    timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    rows = useRef(strokes);
  useEffect(() => {
    if (previous.current !== strokes) {
      previous.current = strokes;
      rows.current = strokes;
      setVisibleStrokes(strokes);
    }
  }, [strokes]);
  useEffect(() => {
    const body = layer.current?.parentElement;
    const content = body?.querySelector('.ad-note-content');
    if (!body || !content) return;
    const measure = () => {
      setHeight(Math.max(body.clientHeight, content.scrollHeight));
      setControlsBottom(body.scrollTop + body.clientHeight);
    };
    const resize = new ResizeObserver(measure);
    resize.observe(body);
    resize.observe(content);
    body.addEventListener('scroll', measure, { passive: true });
    measure();
    return () => {
      resize.disconnect();
      body.removeEventListener('scroll', measure);
    };
  }, []);
  useEffect(
    () => () => {
      clearTimeout(timeout.current);
    },
    [],
  );
  const commit = (next: InkStroke[]) => {
    past.current.push(rows.current);
    if (past.current.length > 60) past.current.shift();
    future.current = [];
    rows.current = next;
    setVisibleStrokes(next);
    onChange(next);
    version((v) => v + 1);
  };
  const local = (
    e: React.PointerEvent<SVGSVGElement> | PointerEvent,
    svg: SVGSVGElement,
  ): InkPoint => {
    const matrix = svg.getScreenCTM();
    const r = svg.getBoundingClientRect();
    const point = matrix
      ? new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse())
      : { x: e.clientX - r.left, y: e.clientY - r.top };
    return {
      x: point.x,
      y: point.y,
      pressure: e.pointerType === 'pen' ? Math.max(0.05, e.pressure || 0.5) : 0.5,
      tiltX: e.tiltX,
      tiltY: e.tiltY,
    };
  };
  const inside = (p: InkPoint, poly: InkPoint[]) => {
    let result = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i],
        b = poly[j];
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x)
        result = !result;
    }
    return result;
  };
  const finish = (points: InkPoint[]) => {
    if (!points.length) return;
    if (tool === 'eraser' || tool === 'precision-eraser') {
      commit(
        rows.current.filter(
          (s) =>
            !s.points.some((p) =>
              points.some(
                (q) => Math.hypot(p.x - q.x, p.y - q.y) < (tool === 'eraser' ? 18 : 5) + s.width,
              ),
            ),
        ),
      );
      return;
    }
    if (tool === 'lasso') {
      setSelected(
        rows.current.filter((s) => s.points.some((p) => inside(p, points))).map((s) => s.id),
      );
      return;
    }
    if (tool === 'gesture') {
      pending.current.push(points);
      clearTimeout(timeout.current);
      timeout.current = setTimeout(() => {
        const r = recognizeGesture(pending.current, { enabled: true });
        pending.current = [];
        if (!r) {
          onStatus?.('Unclear gesture. Try a deliberate tick, X or line.');
          return;
        }
        if (r.name === 'circle') {
          setSelected(
            rows.current.filter((s) => s.points.some((p) => inside(p, points))).map((s) => s.id),
          );
          onStatus?.('Enclosed ink selected');
        } else if (r.name === 'zigzag') {
          setSelected(
            rows.current
              .filter((s) =>
                s.points.some(
                  (p) =>
                    p.x >= r.bounds.x &&
                    p.x <= r.bounds.x + r.bounds.width &&
                    p.y >= r.bounds.y &&
                    p.y <= r.bounds.y + r.bounds.height,
                ),
              )
              .map((s) => s.id),
          );
          onStatus?.('Scratched ink selected. Use Delete selection to remove.');
        } else onGesture?.(r);
      }, 550);
      return;
    }
    const inkColor =
      tool === 'rainbow'
        ? ['#b95066', '#bc873a', '#368767', '#426cab', '#8854aa'][rows.current.length % 5]
        : color;
    commit([
      ...rows.current,
      {
        id: crypto.randomUUID(),
        tool,
        color: inkColor,
        width: tool === 'highlighter' ? Math.max(14, width) : width,
        opacity: opacity * (tool === 'highlighter' ? 0.28 : tool.includes('pencil') ? 0.65 : 1),
        points,
      },
    ]);
  };
  return (
    <div ref={layer} className={'ad-ink-layer ' + (active ? 'active' : '')} style={{ height }}>
      <svg
        className="ad-ink-surface"
        aria-label="Aether Ink drawing surface"
        onPointerDown={(e) => {
          if (!active || pointer.current !== null || e.button !== 0) return;
          e.preventDefault();
          pointer.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          current.current = [local(e, e.currentTarget)];
          setDraft(current.current);
        }}
        onPointerMove={(e) => {
          if (pointer.current !== e.pointerId) return;
          const samples = e.nativeEvent.getCoalescedEvents?.();
          for (const sample of samples?.length ? samples : [e.nativeEvent])
            current.current.push(local(sample, e.currentTarget));
          setDraft([...current.current]);
        }}
        onPointerUp={(e) => {
          if (pointer.current !== e.pointerId) return;
          current.current.push(local(e, e.currentTarget));
          pointer.current = null;
          e.currentTarget.releasePointerCapture(e.pointerId);
          finish(current.current);
          current.current = [];
          setDraft([]);
        }}
        onPointerCancel={() => {
          pointer.current = null;
          current.current = [];
          setDraft([]);
        }}
      >
        {visibleStrokes.map((s) => (
          <path
            key={s.id}
            d={inkPath(s)}
            fill={s.color}
            opacity={s.opacity}
            style={
              s.tool === 'neon'
                ? { filter: `drop-shadow(0 0 3px ${s.color})` }
                : s.tool === 'glitter'
                  ? { stroke: '#fff7d0', strokeWidth: 0.7, strokeDasharray: '1 5' }
                  : undefined
            }
            className={selected.includes(s.id) ? 'selected-ink' : ''}
          />
        ))}
        {!!draft.length && (
          <path
            d={inkPath({ id: 'draft', tool, color, width, opacity, points: draft })}
            fill={['lasso', 'gesture'].includes(tool) ? 'none' : color}
            stroke={['lasso', 'gesture', 'eraser'].includes(tool) ? color : 'none'}
            strokeWidth="2"
            opacity=".65"
          />
        )}
      </svg>
      {active && (
        <div
          className="ad-ink-controls"
          style={{ top: controlsBottom - 8, bottom: 'auto', transform: 'translateY(-100%)' }}
        >
          <select
            aria-label="Ink tool"
            value={tool}
            onChange={(e) => {
              setTool(e.target.value);
              setWidth(e.target.value === 'highlighter' ? 18 : e.target.value === 'marker' ? 7 : 4);
            }}
          >
            {[
              'ballpoint',
              'fountain',
              'gel',
              'pencil',
              'mechanical-pencil',
              'marker',
              'highlighter',
              'brush',
              'calligraphy',
              'neon',
              'glitter',
              'rainbow',
              'eraser',
              'precision-eraser',
              'lasso',
              'gesture',
            ].map((t) => (
              <option key={t} value={t}>
                {t.replaceAll('-', ' ')}
              </option>
            ))}
          </select>
          <input
            aria-label="Ink color"
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
          />
          <label>
            Width
            <input
              aria-label="Stroke width"
              type="range"
              min="1"
              max="26"
              value={width}
              onChange={(e) => setWidth(+e.target.value)}
            />
          </label>
          <label>
            Opacity
            <input
              aria-label="Ink opacity"
              type="range"
              min="0.1"
              max="1"
              step=".1"
              value={opacity}
              onChange={(e) => setOpacity(+e.target.value)}
            />
          </label>
          <button
            aria-label="Undo ink"
            disabled={!past.current.length}
            onClick={() => {
              const p = past.current.pop();
              if (p) {
                future.current.push(rows.current);
                rows.current = p;
                setVisibleStrokes(p);
                onChange(p);
                version((v) => v + 1);
              }
            }}
          >
            ↶
          </button>
          <button
            aria-label="Redo ink"
            disabled={!future.current.length}
            onClick={() => {
              const n = future.current.pop();
              if (n) {
                past.current.push(rows.current);
                rows.current = n;
                setVisibleStrokes(n);
                onChange(n);
                version((v) => v + 1);
              }
            }}
          >
            ↷
          </button>
          {!!selected.length && (
            <button
              onClick={() => {
                commit(rows.current.filter((s) => !selected.includes(s.id)));
                setSelected([]);
              }}
            >
              Delete selection ({selected.length})
            </button>
          )}
          {tool === 'gesture' && (
            <small>✓ complete · X cancel · line complete · circle select · scratch select</small>
          )}
        </div>
      )}
    </div>
  );
}

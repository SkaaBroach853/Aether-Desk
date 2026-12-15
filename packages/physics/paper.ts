export interface PaperFallOptions {
  width: number;
  height: number;
  x: number;
  y: number;
  viewportWidth: number;
  viewportHeight: number;
  cinematic?: boolean;
  image?: string;
  color?: string;
  title?: string;
  text?: string;
}

// A drag-limited descent with a travelling bend and alternating lift/roll.
// Analytic time keeps the motion consistent when frames are delayed.
export function paperFallState(seconds: number, o: PaperFallOptions) {
  const t = Math.max(0, seconds),
    terminal = o.cinematic ? 310 : 395,
    tau = 0.62;
  const release = 1 - Math.exp(-t * 4),
    phase = t * 5.1;
  const duration = Math.min(8, (o.viewportHeight - o.y + o.height * 0.8) / terminal + 1.1);
  return {
    x: o.x + release * (Math.sin(phase) * 48 + Math.sin(t * 1.7) * 24),
    y: o.y + terminal * (t - tau * (1 - Math.exp(-t / tau))) - Math.sin(phase * 2) * 7 * release,
    roll: Math.sin(phase) * 0.19 * release + Math.sin(t * 1.6) * 0.06 * release,
    pitch: Math.sin(phase + 0.7) * 0.29 * release,
    yaw: Math.sin(phase * 0.8) * 0.3 * release,
    bend: release * Math.min(25, o.width * 0.075),
    phase,
    opacity: Math.min(1, Math.max(0, (duration - t) / 0.25)),
    duration,
    done: t >= duration,
  };
}

// Self-contained so the same renderer can run in an isolated transparent native window.
export async function renderPaperFall(
  canvas: HTMLCanvasElement,
  options: PaperFallOptions,
  stateAt: typeof paperFallState,
) {
  const ctx = canvas.getContext('2d', { alpha: true })!;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(options.viewportWidth * ratio);
  canvas.height = Math.round(options.viewportHeight * ratio);
  canvas.style.width = options.viewportWidth + 'px';
  canvas.style.height = options.viewportHeight + 'px';
  let texture: HTMLImageElement | HTMLCanvasElement;
  if (options.image) {
    const image = new Image();
    image.src = options.image;
    await image.decode();
    texture = image;
  } else {
    texture = document.createElement('canvas');
    texture.width = options.width * ratio;
    texture.height = options.height * ratio;
    const ink = texture.getContext('2d')!;
    ink.scale(ratio, ratio);
    ink.fillStyle = options.color || '#f5e7a3';
    ink.fillRect(0, 0, options.width, options.height);
    ink.fillStyle = '#344132';
    ink.font = '600 18px Segoe UI';
    ink.fillText((options.title || 'A little thought').slice(0, 50), 22, 36, options.width - 44);
    ink.font = '14px Segoe UI';
    const words = (options.text || '').split(/\s+/);
    let line = '',
      y = 70;
    for (const word of words) {
      if (ink.measureText(line + word).width > options.width - 44) {
        ink.fillText(line, 22, y);
        y += 23;
        line = '';
      }
      line += word + ' ';
      if (y > options.height - 25) break;
    }
    if (y <= options.height - 25) ink.fillText(line, 22, y);
  }
  let frame = 0,
    disposed = false;
  const columns = 10,
    rows = 14;
  const draw = (time: number) => {
    const s = stateAt(time, options);
    const mesh: { x: number; y: number; u: number; v: number; z: number }[][] = [];
    const sinX = Math.sin(s.pitch),
      cosX = Math.cos(s.pitch);
    const sinY = Math.sin(s.yaw),
      cosY = Math.cos(s.yaw);
    const sinZ = Math.sin(s.roll),
      cosZ = Math.cos(s.roll);
    for (let r = 0; r <= rows; r++) {
      mesh[r] = [];
      for (let c = 0; c <= columns; c++) {
        const u = c / columns,
          v = r / rows;
        const x = (u - 0.5) * options.width,
          y = (v - 0.5) * options.height;
        const z =
          Math.sin(v * Math.PI * 2.2 - s.phase) * s.bend * (0.25 + 0.75 * v) +
          Math.sin(u * Math.PI) * Math.sin(s.phase + v * 3) * s.bend * 0.4;
        const py = y * cosX - z * sinX,
          pz = y * sinX + z * cosX;
        const px = x * cosY + pz * sinY,
          depth = -x * sinY + pz * cosY;
        const perspective = 1200 / (1200 + depth);
        mesh[r][c] = {
          x: s.x + (px * cosZ - py * sinZ) * perspective,
          y: s.y + (px * sinZ + py * cosZ) * perspective,
          u,
          v,
          z,
        };
      }
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, options.viewportWidth, options.viewportHeight);
    ctx.globalAlpha = s.opacity;
    const outline = [
      ...mesh[0],
      ...mesh.slice(1).map((row) => row[columns]),
      ...mesh[rows].slice(0, -1).reverse(),
      ...mesh
        .slice(1, -1)
        .reverse()
        .map((row) => row[0]),
    ];
    ctx.save();
    ctx.translate(9, 15);
    ctx.filter = 'blur(12px)';
    ctx.fillStyle = 'rgba(28,35,25,.19)';
    ctx.beginPath();
    outline.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    const triangle = (a: (typeof outline)[number], b: typeof a, c: typeof a) => {
      const tw = texture.width,
        th = texture.height;
      const u0 = a.u * tw,
        v0 = a.v * th,
        u1 = b.u * tw,
        v1 = b.v * th,
        u2 = c.u * tw,
        v2 = c.v * th;
      const determinant = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
      const m11 = ((b.x - a.x) * (v2 - v0) - (c.x - a.x) * (v1 - v0)) / determinant;
      const m12 = ((b.y - a.y) * (v2 - v0) - (c.y - a.y) * (v1 - v0)) / determinant;
      const m21 = ((c.x - a.x) * (u1 - u0) - (b.x - a.x) * (u2 - u0)) / determinant;
      const m22 = ((c.y - a.y) * (u1 - u0) - (b.y - a.y) * (u2 - u0)) / determinant;
      ctx.save();
      ctx.beginPath();
      // Overlap clips by a subpixel so antialiasing cannot reveal mesh seams.
      const centerX = (a.x + b.x + c.x) / 3,
        centerY = (a.y + b.y + c.y) / 3;
      [a, b, c].forEach((p, i) => {
        const dx = p.x - centerX,
          dy = p.y - centerY,
          length = Math.max(1, Math.hypot(dx, dy));
        const x = p.x + (dx / length) * 0.8,
          y = p.y + (dy / length) * 0.8;
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      });
      ctx.closePath();
      ctx.clip();
      ctx.transform(m11, m12, m21, m22, a.x - m11 * u0 - m21 * v0, a.y - m12 * u0 - m22 * v0);
      ctx.drawImage(texture, 0, 0);
      ctx.restore();
    };
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < columns; c++) {
        triangle(mesh[r][c], mesh[r][c + 1], mesh[r + 1][c]);
        triangle(mesh[r][c + 1], mesh[r + 1][c + 1], mesh[r + 1][c]);
      }
    const minY = Math.min(...outline.map((p) => p.y)),
      maxY = Math.max(...outline.map((p) => p.y));
    const light = ctx.createLinearGradient(0, minY, 0, maxY);
    for (let i = 0; i <= 24; i++) {
      const shade = (Math.sin((i / 24) * Math.PI * 2.2 - s.phase) * s.bend) / 330;
      light.addColorStop(
        i / 24,
        shade > 0 ? `rgba(255,255,245,${shade})` : `rgba(54,43,26,${-shade})`,
      );
    }
    ctx.beginPath();
    outline.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = light;
    ctx.fill();
    canvas.dataset.elapsed = time.toFixed(3);
    canvas.dataset.finished = String(s.done);
    return s;
  };
  draw(0);
  return {
    start() {
      const start = performance.now();
      const tick = () => {
        if (disposed) return;
        if (!draw((performance.now() - start) / 1000).done) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    },
    draw,
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
    },
  };
}

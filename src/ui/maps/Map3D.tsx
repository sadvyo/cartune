import { useEffect, useRef } from 'react';
import type { MapDef } from '../../sim/types';
import type { Selection } from '../../sim/analysis';
import { heat, rangeOf } from './MapTable';

export function Map3D({ def, table, stock, selection }: { def: MapDef; table: number[][]; stock: number[][]; selection: Selection | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef({ yaw: -0.65, pitch: 0.55 });
  const drag = useRef<{ x: number; y: number } | null>(null);

  const draw = () => {
    const c = canvas.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth;
    const h = c.clientHeight;
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const grid = table.length === 1 ? [table[0], table[0]] : table;
    const R = grid.length;
    const C = grid[0].length;
    const [lo, hi] = rangeOf(table, stock);
    const { yaw, pitch } = view.current;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const scale = Math.min(w, h * 1.5) * 0.3;
    const proj = (i: number, j: number) => {
      const x = (j / (C - 1)) * 2 - 1;
      const z = ((i / Math.max(1, R - 1)) * 2 - 1) * (table.length === 1 ? 0.25 : 1);
      const y = ((grid[i][j] - lo) / (hi - lo)) * 1.1 - 0.35;
      const x1 = x * cy - z * sy;
      const z1 = x * sy + z * cy;
      const y2 = y * cp - z1 * sp;
      const z2 = y * sp + z1 * cp;
      return { X: w / 2 + x1 * scale, Y: h * 0.56 - y2 * scale, Z: z2 };
    };
    const quads: { pts: { X: number; Y: number }[]; z: number; t: number; sel: boolean }[] = [];
    const inSel = (i: number, j: number) => {
      if (!selection) return false;
      const ii = table.length === 1 ? 0 : i;
      return ii >= Math.min(selection.r0, selection.r1) && ii <= Math.max(selection.r0, selection.r1) && j >= Math.min(selection.c0, selection.c1) && j <= Math.max(selection.c0, selection.c1);
    };
    for (let i = 0; i < R - 1; i++)
      for (let j = 0; j < C - 1; j++) {
        const p = [proj(i, j), proj(i, j + 1), proj(i + 1, j + 1), proj(i + 1, j)];
        const avg = (grid[i][j] + grid[i][j + 1] + grid[i + 1][j] + grid[i + 1][j + 1]) / 4;
        quads.push({ pts: p, z: (p[0].Z + p[1].Z + p[2].Z + p[3].Z) / 4, t: (avg - lo) / (hi - lo), sel: inSel(i, j) && inSel(i + 1, j + 1) });
      }
    quads.sort((a, b) => a.z - b.z);
    for (const q of quads) {
      ctx.beginPath();
      q.pts.forEach((p, k) => (k ? ctx.lineTo(p.X, p.Y) : ctx.moveTo(p.X, p.Y)));
      ctx.closePath();
      ctx.fillStyle = heat(q.t);
      ctx.fill();
      ctx.strokeStyle = q.sel ? '#3ad1f0' : 'rgba(8,12,16,0.55)';
      ctx.lineWidth = q.sel ? 1.6 : 1;
      ctx.stroke();
    }
    ctx.fillStyle = '#9fb0bb';
    ctx.font = '600 11px "Barlow Condensed", sans-serif';
    const a = proj(R - 1, 0);
    const b = proj(R - 1, C - 1);
    ctx.fillText(`${def.colAxis![0]} rpm`, a.X - 10, a.Y + 18);
    ctx.fillText(`${def.colAxis![C - 1]} rpm`, b.X - 10, b.Y + 18);
    if (def.rowAxis) {
      const r0 = proj(0, C - 1);
      ctx.fillText(`${def.rowLabel} ${def.rowAxis[0]}…${def.rowAxis[def.rowAxis.length - 1]}`, r0.X + 6, r0.Y);
    }
    ctx.fillText('Drag to turn', 8, h - 8);
  };

  useEffect(draw);
  useEffect(() => {
    const ro = new ResizeObserver(() => draw());
    if (canvas.current) ro.observe(canvas.current);
    return () => ro.disconnect();
  });

  return (
    <canvas
      ref={canvas}
      className="map3d"
      role="img"
      aria-label={`${def.name} as a 3D surface`}
      onPointerDown={(e) => {
        drag.current = { x: e.clientX, y: e.clientY };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        view.current.yaw += (e.clientX - drag.current.x) * 0.01;
        view.current.pitch = Math.max(0.1, Math.min(1.35, view.current.pitch + (e.clientY - drag.current.y) * 0.006));
        drag.current = { x: e.clientX, y: e.clientY };
        draw();
      }}
      onPointerUp={() => (drag.current = null)}
    />
  );
}

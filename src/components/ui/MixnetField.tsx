import React, { useEffect, useRef } from "react";
import styles from "./MixnetField.module.css";

export interface MixnetFieldProps {
  /** "light" for the airy ceramic workspace canvas; "obsidian" for dark Nym / shielded focal islands. */
  variant?: "light" | "obsidian";
  /** "full" spans the main viewport; "compact" fits inside cards/status banners. */
  density?: "full" | "compact";
  className?: string;
}

interface Filament {
  /** Normalized coordinates [0..1] for responsive resize stability. */
  nx: number;
  ny: number;
  length: number;
  thickness: number;
  phase: number;
  baseAngle: number;
  hueIndex: 0 | 1 | 2;
  /** Subtle radial drift weight. */
  orbitBias: number;
}

/** Deterministic PRNG (mulberry32) so the lattice layout is calm and reproducible across frames & tests. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildFilaments(count: number, seed: number): Filament[] {
  const rand = mulberry32(seed);
  const cols = Math.max(5, Math.round(Math.sqrt(count * 1.45)));
  const rows = Math.max(4, Math.ceil(count / cols));
  const items: Filament[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (items.length >= count) break;
      const jitterX = (rand() - 0.5) * 0.72;
      const jitterY = (rand() - 0.5) * 0.72;
      const nx = Math.min(0.98, Math.max(0.02, (c + 0.5 + jitterX) / cols));
      const ny = Math.min(0.98, Math.max(0.02, (r + 0.5 + jitterY) / rows));
      const hueRoll = rand();
      const hueIndex: 0 | 1 | 2 = hueRoll < 0.52 ? 0 : hueRoll < 0.82 ? 1 : 2;
      items.push({
        nx,
        ny,
        length: 3.4 + rand() * 4.4,
        thickness: 1.05 + rand() * 0.45,
        phase: rand() * Math.PI * 2,
        baseAngle: Math.atan2(ny - 0.36, nx - 0.76) + Math.PI * 0.5,
        hueIndex,
        orbitBias: 0.65 + rand() * 0.7,
      });
    }
  }
  return items;
}

const LIGHT_PALETTE: readonly [number, number, number][] = [
  [59, 73, 223], // ZNS architectural cobalt
  [13, 122, 86], // Shielded pine emerald
  [196, 148, 48], // Warm Zcash champagne gold
];

const OBSIDIAN_PALETTE: readonly [number, number, number][] = [
  [230, 234, 240], // Alabaster silver
  [52, 211, 153], // Nym emerald
  [230, 196, 106], // Warm champagne gold
];

/**
 * Cursor-reactive shielded lattice / Nym hop field.
 *
 * Subtle vector filaments orient tangentially around the cursor like a
 * protective orbital shield rather than bright confetti. Respects
 * prefers-reduced-motion, pauses when hidden, and no-ops cleanly in
 * non-canvas test environments.
 */
const MixnetField: React.FC<MixnetFieldProps> = ({
  variant = "light",
  density = "full",
  className,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === "undefined") return;

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      ctx = null;
    }
    if (!ctx) return;
    const context = ctx;

    const reducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const count = density === "compact" ? 34 : 144;
    const filaments = buildFilaments(count, variant === "obsidian" ? 9021 : 4173);
    const palette = variant === "obsidian" ? OBSIDIAN_PALETTE : LIGHT_PALETTE;

    let width = 0;
    let height = 0;
    let dpr = 1;

    let targetX = 0.78;
    let targetY = 0.28;
    let focusX = targetX;
    let focusY = targetY;
    let pointerActive = false;
    let rafId: number | null = null;
    let lastTs = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width || canvas.parentElement?.clientWidth || window.innerWidth);
      height = Math.max(1, rect.height || canvas.parentElement?.clientHeight || window.innerHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawFrame = (timeSec: number) => {
      context.clearRect(0, 0, width, height);

      const fx = focusX * width;
      const fy = focusY * height;
      const radius =
        density === "compact"
          ? Math.max(110, width * 0.52)
          : Math.max(260, Math.min(width, height) * 0.42);
      const minBaseAlpha = variant === "obsidian" ? (density === "compact" ? 0.09 : 0.14) : 0.105;
      const maxBoostAlpha = variant === "obsidian" ? (density === "compact" ? 0.34 : 0.48) : 0.38;

      context.lineCap = "round";

      for (let i = 0; i < filaments.length; i++) {
        const f = filaments[i];
        const px = f.nx * width;
        const py = f.ny * height;

        const dx = px - fx;
        const dy = py - fy;
        const dist = Math.hypot(dx, dy);
        const proximity = Math.max(0, 1 - dist / radius);
        const smooth = proximity * proximity * (3 - 2 * proximity);

        const tangentAngle = Math.atan2(dy, dx) + Math.PI * 0.5;
        const idleDrift = Math.sin(timeSec * 0.45 + f.phase) * 0.16;
        const angle =
          smooth > 0.01
            ? f.baseAngle +
              Math.atan2(
                Math.sin(tangentAngle - f.baseAngle),
                Math.cos(tangentAngle - f.baseAngle),
              ) *
                (0.28 + smooth * 0.72) +
              idleDrift * (1 - smooth * 0.6)
            : f.baseAngle + idleDrift;

        const push = smooth * (density === "compact" ? 5.5 : 11) * f.orbitBias;
        const normX = dist > 0.001 ? dx / dist : 0;
        const normY = dist > 0.001 ? dy / dist : 0;
        const drawX = px + normX * push;
        const drawY = py + normY * push;

        const ringBand = Math.exp(-Math.pow((dist / radius - 0.52) / 0.34, 2));
        const sizeScale = density === "compact" ? 0.58 : 1;
        const len = f.length * sizeScale * (0.85 + smooth * 0.6 + ringBand * 0.25);
        const alpha =
          minBaseAlpha +
          maxBoostAlpha * (smooth * 0.72 + ringBand * (pointerActive ? 0.38 : 0.28));

        const [r, g, b] = palette[f.hueIndex];
        const half = len * 0.5;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);

        context.strokeStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
        context.lineWidth = f.thickness * (1 + smooth * 0.25);
        context.beginPath();
        context.moveTo(drawX - cosA * half, drawY - sinA * half);
        context.lineTo(drawX + cosA * half, drawY + sinA * half);
        context.stroke();
      }
    };

    const tick = (ts: number) => {
      if (document.hidden) {
        rafId = null;
        return;
      }
      const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;
      const lerp = 1 - Math.exp(-dt * 6.5);
      focusX += (targetX - focusX) * lerp;
      focusY += (targetY - focusY) * lerp;
      drawFrame(ts / 1000);
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (reducedMotion || document.hidden || rafId !== null) return;
      lastTs = 0;
      rafId = window.requestAnimationFrame(tick);
    };

    const handlePointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      if (nx >= -0.2 && nx <= 1.2 && ny >= -0.2 && ny <= 1.2) {
        targetX = nx;
        targetY = ny;
        pointerActive = true;
      }
    };

    const handlePointerLeave = () => {
      pointerActive = false;
      targetX = 0.78;
      targetY = 0.28;
    };

    const handleVisibility = () => {
      if (document.hidden) {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
      } else {
        startLoop();
      }
    };

    resize();
    drawFrame(0);
    startLoop();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && canvas.parentElement) {
      resizeObserver = new ResizeObserver(() => {
        resize();
        if (reducedMotion) drawFrame(0);
      });
      resizeObserver.observe(canvas.parentElement);
    } else {
      window.addEventListener("resize", resize);
    }

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    document.addEventListener("mouseleave", handlePointerLeave);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (resizeObserver) resizeObserver.disconnect();
      else window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("mouseleave", handlePointerLeave);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [variant, density]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={className ? `${styles.field} ${className}` : styles.field}
    />
  );
};

export default MixnetField;

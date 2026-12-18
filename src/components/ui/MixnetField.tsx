import React, { useEffect, useRef } from "react";
import styles from "./MixnetField.module.css";

export interface MixnetFocalPoint {
  /** Normalized horizontal coordinate [0..1]. */
  x: number;
  /** Normalized vertical coordinate [0..1]. */
  y: number;
}

export interface MixnetFieldProps {
  /** "light" for the luminous pearl-alabaster liquid-silk backdrop; "obsidian" for dark Nym / shielded islands. */
  variant?: "light" | "obsidian";
  /** "full" spans the full application window; "compact" fits inside dark cryptographic strips & docks. */
  density?: "full" | "compact";
  /** Optional fixed-viewport positioning behind floating Liquid Glass chrome. */
  fixed?: boolean;
  /** Optional resting focal illumination point [0..1] when pointer is idle (or for deterministic captures). */
  demoFocalPoint?: MixnetFocalPoint | null;
  className?: string;
}

/** Deterministic PRNG (mulberry32) for seamless zero-banding micro-grain generation. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Builds a tiny seamless 128x128 optical micro-grain tile once to eradicate 8-bit gradient banding. */
function createGrainCanvas(seed: number, amplitude: number): HTMLCanvasElement | null {
  const size = 128;
  const tile = document.createElement("canvas");
  tile.width = size;
  tile.height = size;
  const gctx = tile.getContext("2d");
  if (!gctx) return null;

  const img = gctx.createImageData(size, size);
  const data = img.data;
  const rand = mulberry32(seed);
  for (let i = 0; i < data.length; i += 4) {
    const shade = rand() > 0.5 ? 255 : 18;
    const alpha = Math.round(rand() * amplitude);
    data[i] = shade;
    data[i + 1] = shade;
    data[i + 2] = shade;
    data[i + 3] = alpha;
  }
  gctx.putImageData(img, 0, 0);
  return tile;
}

/**
 * Draws a smooth folded-glass caustic ribbon bounded by two cubic Bezier edges
 * and filled with a luminous perpendicular gradient — zero harsh outlines, zero
 * mechanical dashes or banding.
 */
function drawSilkRibbon(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  topCurve: readonly [number, number, number, number, number, number, number, number],
  bottomCurve: readonly [number, number, number, number, number, number, number, number],
  gradCoords: readonly [number, number, number, number],
  stops: readonly [number, string][],
) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(topCurve[0] * w, topCurve[1] * h);
  ctx.bezierCurveTo(
    topCurve[2] * w,
    topCurve[3] * h,
    topCurve[4] * w,
    topCurve[5] * h,
    topCurve[6] * w,
    topCurve[7] * h,
  );
  ctx.lineTo(bottomCurve[6] * w, bottomCurve[7] * h);
  ctx.bezierCurveTo(
    bottomCurve[4] * w,
    bottomCurve[5] * h,
    bottomCurve[2] * w,
    bottomCurve[3] * h,
    bottomCurve[0] * w,
    bottomCurve[1] * h,
  );
  ctx.closePath();

  const grad = ctx.createLinearGradient(
    gradCoords[0] * w,
    gradCoords[1] * h,
    gradCoords[2] * w,
    gradCoords[3] * h,
  );
  for (let i = 0; i < stops.length; i++) {
    grad.addColorStop(stops[i][0], stops[i][1]);
  }
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();
}

/** Draws a whisper-thin tapered specular light filament along a single cubic crest. */
function drawSpecularCrest(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  curve: readonly [number, number, number, number, number, number, number, number],
  widthPx: number,
  peakColor: string,
  edgeColor: string,
) {
  ctx.save();
  const grad = ctx.createLinearGradient(curve[0] * w, curve[1] * h, curve[6] * w, curve[7] * h);
  grad.addColorStop(0, edgeColor);
  grad.addColorStop(0.24, peakColor);
  grad.addColorStop(0.68, peakColor);
  grad.addColorStop(1, edgeColor);
  ctx.strokeStyle = grad;
  ctx.lineWidth = widthPx;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(curve[0] * w, curve[1] * h);
  ctx.bezierCurveTo(
    curve[2] * w,
    curve[3] * h,
    curve[4] * w,
    curve[5] * h,
    curve[6] * w,
    curve[7] * h,
  );
  ctx.stroke();
  ctx.restore();
}

/**
 * Bakes the static architectural liquid-silk light study once per resize onto an
 * offscreen canvas. Running this once eliminates per-frame gradient overdraw and
 * guarantees silky zero-banding glass refraction across every view.
 */
function bakeLightBackdrop(target: HTMLCanvasElement, w: number, h: number, grainTile: HTMLCanvasElement | null) {
  const ctx = target.getContext("2d");
  if (!ctx) return;

  ctx.clearRect(0, 0, w, h);
  const maxDim = Math.max(w, h);

  // 1. Broad sculptural studio pools (asymmetric, organic — zero concentric bullseye rings)
  const pools: readonly [number, number, number, readonly [number, string][]][] = [
    [
      0.86,
      0.10,
      0.66,
      [
        [0, "rgba(104, 144, 232, 0.24)"],
        [0.42, "rgba(136, 168, 238, 0.12)"],
        [0.78, "rgba(176, 198, 246, 0.03)"],
        [1, "rgba(176, 198, 246, 0)"],
      ],
    ],
    [
      0.12,
      0.88,
      0.62,
      [
        [0, "rgba(224, 194, 152, 0.23)"],
        [0.45, "rgba(232, 210, 178, 0.10)"],
        [0.80, "rgba(240, 228, 210, 0.025)"],
        [1, "rgba(240, 228, 210, 0)"],
      ],
    ],
    [
      0.62,
      0.78,
      0.52,
      [
        [0, "rgba(156, 152, 226, 0.13)"],
        [0.50, "rgba(176, 182, 234, 0.05)"],
        [1, "rgba(176, 182, 234, 0)"],
      ],
    ],
    [
      0.22,
      0.14,
      0.54,
      [
        [0, "rgba(255, 255, 255, 0.88)"],
        [0.55, "rgba(248, 251, 255, 0.34)"],
        [1, "rgba(255, 255, 255, 0)"],
      ],
    ],
  ];

  for (let i = 0; i < pools.length; i++) {
    const [nx, ny, nr, stops] = pools[i];
    const g = ctx.createRadialGradient(nx * w, ny * h, 0, nx * w, ny * h, nr * maxDim);
    for (let s = 0; s < stops.length; s++) {
      g.addColorStop(stops[s][0], stops[s][1]);
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  // 2. Primary sculpted silk-glass fold sweeping gracefully across the upper-right glass zone
  drawSilkRibbon(
    ctx,
    w,
    h,
    [0.18, -0.06, 0.44, 0.24, 0.72, 0.04, 1.08, 0.44],
    [0.06, 0.18, 0.36, 0.56, 0.68, 0.36, 1.08, 0.82],
    [0.58, 0.06, 0.44, 0.64],
    [
      [0, "rgba(120, 156, 236, 0)"],
      [0.26, "rgba(116, 152, 232, 0.10)"],
      [0.48, "rgba(255, 255, 255, 0.52)"],
      [0.64, "rgba(222, 198, 166, 0.095)"],
      [0.84, "rgba(148, 174, 228, 0.055)"],
      [1, "rgba(148, 174, 228, 0)"],
    ],
  );

  // 3. Secondary counter-sweeping pearl-opal fold behind the lower workspace & sidebar edge
  drawSilkRibbon(
    ctx,
    w,
    h,
    [-0.08, 0.64, 0.24, 0.38, 0.58, 0.94, 1.06, 0.56],
    [-0.08, 0.98, 0.30, 0.78, 0.64, 1.18, 1.06, 0.96],
    [0.42, 0.56, 0.58, 1.02],
    [
      [0, "rgba(255, 255, 255, 0)"],
      [0.30, "rgba(255, 255, 255, 0.44)"],
      [0.52, "rgba(136, 166, 232, 0.09)"],
      [0.78, "rgba(218, 196, 166, 0.085)"],
      [1, "rgba(218, 196, 166, 0)"],
    ],
  );

  // 4. Feather-soft specular glass ridges (subtle optical refraction edge, zero noise behind text)
  drawSpecularCrest(
    ctx,
    w,
    h,
    [0.24, -0.02, 0.48, 0.26, 0.74, 0.08, 1.04, 0.46],
    1.5,
    "rgba(255, 255, 255, 0.68)",
    "rgba(255, 255, 255, 0)",
  );
  drawSpecularCrest(
    ctx,
    w,
    h,
    [0.26, 0.01, 0.50, 0.29, 0.76, 0.11, 1.05, 0.49],
    1.0,
    "rgba(104, 140, 224, 0.18)",
    "rgba(104, 140, 224, 0)",
  );
  drawSpecularCrest(
    ctx,
    w,
    h,
    [-0.04, 0.72, 0.26, 0.48, 0.60, 0.98, 1.04, 0.66],
    1.25,
    "rgba(255, 255, 255, 0.58)",
    "rgba(255, 255, 255, 0)",
  );

  // 5. Fine deterministic optical grain to eliminate 8-bit gradient banding completely
  if (grainTile) {
    const pattern = ctx.createPattern(grainTile, "repeat");
    if (pattern) {
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, w, h);
    }
  }
}

/**
 * Paints a calm, museum-grade smoked-obsidian watch-crystal sheen ONCE per resize
 * (zero animation loop, zero dusty speckles, zero interference behind monospace memos).
 */
function drawObsidianCrystal(ctx: CanvasRenderingContext2D, w: number, h: number, grainTile: HTMLCanvasElement | null) {
  ctx.clearRect(0, 0, w, h);

  // Diagonal smoked sapphire-to-emerald internal crystal reflection
  const diag = ctx.createLinearGradient(0, 0, w, h);
  diag.addColorStop(0, "rgba(255, 255, 255, 0.065)");
  diag.addColorStop(0.36, "rgba(92, 138, 232, 0.045)");
  diag.addColorStop(0.76, "rgba(52, 211, 153, 0.07)");
  diag.addColorStop(1, "rgba(14, 17, 24, 0)");
  ctx.fillStyle = diag;
  ctx.fillRect(0, 0, w, h);

  // Soft curved glass bevel highlight sweeping cleanly along upper-right corner
  drawSilkRibbon(
    ctx,
    w,
    h,
    [0.34, -0.35, 0.58, 0.08, 0.80, 0.14, 1.12, 0.06],
    [0.48, -0.10, 0.68, 0.30, 0.88, 0.38, 1.12, 0.34],
    [0.62, 0.0, 0.78, 0.42],
    [
      [0, "rgba(255, 255, 255, 0)"],
      [0.44, "rgba(255, 255, 255, 0.085)"],
      [0.72, "rgba(136, 178, 250, 0.04)"],
      [1, "rgba(136, 178, 250, 0)"],
    ],
  );

  // Subtle emerald prism kiss in the far-right lower edge (away from left-aligned copy)
  const prism = ctx.createRadialGradient(w * 0.94, h * 0.78, 0, w * 0.94, h * 0.78, Math.max(60, w * 0.55));
  prism.addColorStop(0, "rgba(52, 211, 153, 0.10)");
  prism.addColorStop(0.55, "rgba(88, 142, 240, 0.035)");
  prism.addColorStop(1, "rgba(14, 17, 24, 0)");
  ctx.fillStyle = prism;
  ctx.fillRect(0, 0, w, h);

  if (grainTile) {
    const pattern = ctx.createPattern(grainTile, "repeat");
    if (pattern) {
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, w, h);
    }
  }
}

/**
 * Zeno architectural Liquid Glass optical atmosphere.
 *
 * Performance-first design:
 * - `variant="light"`: Bakes sculpted zero-banding folded-glass silk caustics +
 *   deterministic micro-grain ONCE per resize onto an offscreen canvas. Moves a
 *   whisper-soft spring-damped pearl/sapphire caustic gleam only while the pointer
 *   is moving or settling, then cancels `requestAnimationFrame` for 0% idle CPU.
 * - `variant="obsidian"`: Static smoked-sapphire watch-crystal sheen painted ONCE
 *   per resize with zero animation loop and zero distracting dots behind text.
 *
 * Honors `prefers-reduced-motion: reduce`, pauses when hidden, and no-ops cleanly
 * in non-canvas Jest environments.
 */
const MixnetField: React.FC<MixnetFieldProps> = ({
  variant = "light",
  density = "full",
  fixed = false,
  demoFocalPoint = null,
  className,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const focalXProp = demoFocalPoint ? demoFocalPoint.x : 0.74;
  const focalYProp = demoFocalPoint ? demoFocalPoint.y : 0.28;
  const showRestingDemo = demoFocalPoint !== null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === "undefined") return;

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d", { alpha: true });
    } catch {
      ctx = null;
    }
    if (!ctx) return;
    const context = ctx;

    const reducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const grainTile = createGrainCanvas(variant === "obsidian" ? 4409 : 7331, variant === "obsidian" ? 10 : 12);

    // Offscreen cache for static silk caustics (zero per-frame gradient rebuilds)
    const staticCache = variant === "light" ? document.createElement("canvas") : null;

    let width = 0;
    let height = 0;
    let dpr = 1;

    let targetX = focalXProp;
    let targetY = focalYProp;
    let focusX = targetX;
    let focusY = targetY;
    let targetGlow = showRestingDemo ? 0.55 : 0;
    let glow = targetGlow;
    let rafId: number | null = null;
    let lastTs = 0;

    const renderFrame = () => {
      context.clearRect(0, 0, width, height);

      if (variant === "obsidian") {
        drawObsidianCrystal(context, width, height, grainTile);
        return;
      }

      if (staticCache && staticCache.width > 0 && staticCache.height > 0) {
        context.drawImage(staticCache, 0, 0, width, height);
      }

      // On-demand silky pearl-sapphire liquid refraction sheen following the cursor
      if (glow > 0.008) {
        const fx = focusX * width;
        const fy = focusY * height;
        const auraR = Math.max(240, Math.min(width, height) * 0.46);

        const sheen = context.createRadialGradient(fx, fy, 0, fx, fy, auraR);
        sheen.addColorStop(0, `rgba(255, 255, 255, ${(0.38 * glow).toFixed(3)})`);
        sheen.addColorStop(0.32, `rgba(116, 156, 238, ${(0.11 * glow).toFixed(3)})`);
        sheen.addColorStop(0.68, `rgba(222, 196, 158, ${(0.055 * glow).toFixed(3)})`);
        sheen.addColorStop(1, "rgba(116, 156, 238, 0)");
        context.fillStyle = sheen;
        context.fillRect(0, 0, width, height);
      }
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width || canvas.parentElement?.clientWidth || window.innerWidth));
      height = Math.max(1, Math.round(rect.height || canvas.parentElement?.clientHeight || window.innerHeight));
      // Cap DPR cleanly at 1.25 for soft atmospheric light (visually identical, >2.5x faster than DPR=2)
      dpr = variant === "obsidian" ? Math.min(window.devicePixelRatio || 1, 1.5) : Math.min(window.devicePixelRatio || 1, 1.25);

      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      context.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (staticCache) {
        staticCache.width = canvas.width;
        staticCache.height = canvas.height;
        const sctx = staticCache.getContext("2d");
        if (sctx) {
          sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          bakeLightBackdrop(staticCache, width, height, grainTile);
        }
      }

      renderFrame();
    };

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastTs = 0;
    };

    const tick = (ts: number) => {
      if (document.hidden) {
        stopLoop();
        return;
      }
      const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;

      const posLerp = 1 - Math.exp(-dt * 8.5);
      const glowLerp = 1 - Math.exp(-dt * 6.0);

      focusX += (targetX - focusX) * posLerp;
      focusY += (targetY - focusY) * posLerp;
      glow += (targetGlow - glow) * glowLerp;

      renderFrame();

      const settled =
        Math.abs(targetX - focusX) < 0.0008 &&
        Math.abs(targetY - focusY) < 0.0008 &&
        Math.abs(targetGlow - glow) < 0.004;

      if (settled) {
        focusX = targetX;
        focusY = targetY;
        glow = targetGlow;
        renderFrame();
        stopLoop();
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const wakeLoop = () => {
      if (variant === "obsidian" || reducedMotion || document.hidden || rafId !== null) return;
      lastTs = 0;
      rafId = window.requestAnimationFrame(tick);
    };

    const handlePointerMove = (e: PointerEvent | MouseEvent) => {
      if (variant === "obsidian") return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      if (nx >= -0.1 && nx <= 1.1 && ny >= -0.1 && ny <= 1.1) {
        targetX = nx;
        targetY = ny;
        targetGlow = 0.85;
        if (reducedMotion) {
          focusX = targetX;
          focusY = targetY;
          glow = targetGlow;
          renderFrame();
        } else {
          wakeLoop();
        }
      }
    };

    const handlePointerLeave = () => {
      targetGlow = showRestingDemo ? 0.55 : 0;
      if (showRestingDemo) {
        targetX = focalXProp;
        targetY = focalYProp;
      }
      if (reducedMotion) {
        glow = targetGlow;
        renderFrame();
      } else {
        wakeLoop();
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        stopLoop();
      } else if (variant === "light" && Math.abs(targetGlow - glow) > 0.004) {
        wakeLoop();
      }
    };

    resize();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && canvas.parentElement) {
      let resizeRaf: number | null = null;
      resizeObserver = new ResizeObserver(() => {
        if (resizeRaf !== null) return;
        resizeRaf = window.requestAnimationFrame(() => {
          resizeRaf = null;
          resize();
        });
      });
      resizeObserver.observe(canvas.parentElement);
    } else {
      window.addEventListener("resize", resize);
    }

    if (variant === "light") {
      window.addEventListener("pointermove", handlePointerMove, { passive: true });
      document.addEventListener("mouseleave", handlePointerLeave);
    }
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      stopLoop();
      if (resizeObserver) resizeObserver.disconnect();
      else window.removeEventListener("resize", resize);
      if (variant === "light") {
        window.removeEventListener("pointermove", handlePointerMove);
        document.removeEventListener("mouseleave", handlePointerLeave);
      }
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [variant, density, focalXProp, focalYProp, showRestingDemo]);

  const classes = [styles.field, fixed ? styles.fixed : "", className ?? ""].filter(Boolean).join(" ");

  return <canvas ref={canvasRef} aria-hidden="true" className={classes} />;
};

export default MixnetField;

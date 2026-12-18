import React, { useEffect, useRef } from "react";
import styles from "./MixnetField.module.css";

export interface MixnetFocalPoint {
  /** Normalized horizontal coordinate [0..1]. */
  x: number;
  /** Normalized vertical coordinate [0..1]. */
  y: number;
}

export interface MixnetFieldProps {
  /** "light" for the luminous pearl-alabaster architectural backdrop; "obsidian" for dark Nym / shielded islands. */
  variant?: "light" | "obsidian";
  /** "full" spans the full application window; "compact" fits inside dark cryptographic strips & docks. */
  density?: "full" | "compact";
  /** Optional fixed-viewport positioning behind floating Liquid Glass chrome. */
  fixed?: boolean;
  /** Optional resting focal illumination point [0..1] when pointer is idle (or for deterministic captures). */
  demoFocalPoint?: MixnetFocalPoint | null;
  className?: string;
}

interface ObsidianPinpoint {
  /** Normalized coordinates [0..1], biased toward perimeter & far-right away from text. */
  nx: number;
  ny: number;
  radius: number;
  phase: number;
  baseAlpha: number;
  hueIndex: 0 | 1 | 2;
}

/** Deterministic PRNG (mulberry32) so optical micro-pinpoints are calm and reproducible across frames & tests. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates ultra-subtle crystalline micro-pinpoints for compact smoked-obsidian
 * strips (`Mixnet ready`, canonical memo blocks). Strictly tucked into the far-right
 * decorative optical zone and top/bottom hairline margins so text stays 100% crisp.
 */
function buildObsidianPinpoints(count: number, seed: number): ObsidianPinpoint[] {
  const rand = mulberry32(seed);
  const pts: ObsidianPinpoint[] = [];
  for (let i = 0; i < count; i++) {
    const farRight = rand() < 0.72;
    const nx = farRight ? 0.64 + rand() * 0.34 : 0.04 + rand() * 0.92;
    const ny = farRight
      ? 0.12 + rand() * 0.76
      : rand() < 0.5
        ? 0.06 + rand() * 0.12
        : 0.82 + rand() * 0.12;
    const hueRoll = rand();
    const hueIndex: 0 | 1 | 2 = hueRoll < 0.58 ? 0 : hueRoll < 0.86 ? 1 : 2;
    pts.push({
      nx,
      ny,
      radius: 0.7 + rand() * 0.38,
      phase: rand() * Math.PI * 2,
      baseAlpha: 0.10 + rand() * 0.10,
      hueIndex,
    });
  }
  return pts;
}

/** Machined Swiss-vault palette for the light pearl-alabaster harmonic lattice. */
const LIGHT_PALETTE: readonly [number, number, number][] = [
  [48, 80, 168],  // Architectural sapphire-slate
  [74, 90, 122],  // Cool brushed platinum-slate
  [168, 132, 74], // Brushed champagne-bronze
];

/** Restrained sapphire-crystal micro-pinpoint palette for compact obsidian islands. */
const OBSIDIAN_PALETTE: readonly [number, number, number][] = [
  [226, 236, 252], // Alabaster platinum
  [52, 211, 153],  // Nym prism emerald
  [136, 178, 250], // Glacial sapphire glint
];

const DEFAULT_FOCAL: MixnetFocalPoint = { x: 0.74, y: 0.34 };

/**
 * Museum-grade interactive optical refraction field.
 *
 * - `variant="light"` (`density="full"`): Multi-layered silk-caustic light pools
 *   (glacial sapphire-ice, brushed platinum-champagne, luminous pearl) paired with
 *   a serene mathematical hexagonal harmonic field of straight, ultra-crisp
 *   precision optical dashes & micro-dots that align smoothly around the focal
 *   Fresnel refraction wave (zero curved hooks or scattered clutter).
 * - `variant="obsidian"` (`density="compact"`): Restrained diagonal sapphire /
 *   emerald internal optical glass sheen + ultra-subtle 0.7–1.1px crystalline
 *   micro-pinpoints tucked cleanly away from text for 100% razor-sharp legibility.
 *
 * Respects `prefers-reduced-motion: reduce`, pauses when hidden, and no-ops
 * cleanly in non-canvas Jest environments.
 */
const MixnetField: React.FC<MixnetFieldProps> = ({
  variant = "light",
  density = "full",
  fixed = false,
  demoFocalPoint = DEFAULT_FOCAL,
  className,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const focalPropX = demoFocalPoint ? demoFocalPoint.x : DEFAULT_FOCAL.x;
  const focalPropY = demoFocalPoint ? demoFocalPoint.y : DEFAULT_FOCAL.y;
  const hasExplicitDemoFocal = demoFocalPoint !== null;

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

    const compact = density === "compact";
    const obsidianPinpoints = variant === "obsidian" ? buildObsidianPinpoints(compact ? 24 : 56, 9021) : [];

    let width = 0;
    let height = 0;
    let dpr = 1;

    let targetX = focalPropX;
    let targetY = focalPropY;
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

    const drawLightField = (timeSec: number, fx: number, fy: number) => {
      const maxDim = Math.max(width, height);
      const radius = Math.max(300, Math.min(width, height) * 0.48);

      // 1. Glacial sapphire-ice silk pool (upper-right refraction zone behind Hero Vault & top bar)
      const sDriftX = Math.sin(timeSec * 0.14) * width * 0.022;
      const sDriftY = Math.cos(timeSec * 0.11) * height * 0.022;
      const sx = width * 0.80 + sDriftX;
      const sy = height * 0.20 + sDriftY;
      const sRad = maxDim * 0.56;
      const sapGrad = context.createRadialGradient(sx, sy, 0, sx, sy, sRad);
      sapGrad.addColorStop(0, "rgba(78, 120, 222, 0.21)");
      sapGrad.addColorStop(0.42, "rgba(116, 156, 240, 0.10)");
      sapGrad.addColorStop(0.76, "rgba(164, 194, 248, 0.025)");
      sapGrad.addColorStop(1, "rgba(164, 194, 248, 0)");
      context.fillStyle = sapGrad;
      context.fillRect(0, 0, width, height);

      // 2. Warm brushed platinum-champagne silk pool (lower-left refraction zone behind Floating Sidebar)
      const wDriftX = Math.cos(timeSec * 0.12) * width * 0.022;
      const wDriftY = Math.sin(timeSec * 0.15) * height * 0.018;
      const wx = width * 0.14 + wDriftX;
      const wy = height * 0.80 + wDriftY;
      const wRad = maxDim * 0.54;
      const warmGrad = context.createRadialGradient(wx, wy, 0, wx, wy, wRad);
      warmGrad.addColorStop(0, "rgba(214, 186, 144, 0.23)");
      warmGrad.addColorStop(0.45, "rgba(226, 206, 174, 0.10)");
      warmGrad.addColorStop(0.78, "rgba(238, 226, 206, 0.025)");
      warmGrad.addColorStop(1, "rgba(238, 226, 206, 0)");
      context.fillStyle = warmGrad;
      context.fillRect(0, 0, width, height);

      // 3. Soft silver-iris counter-pool (lower-right edge balance)
      const rx = width * 0.88;
      const ry = height * 0.86;
      const rRad = maxDim * 0.38;
      const rightGrad = context.createRadialGradient(rx, ry, 0, rx, ry, rRad);
      rightGrad.addColorStop(0, "rgba(104, 140, 218, 0.13)");
      rightGrad.addColorStop(0.55, "rgba(148, 178, 236, 0.045)");
      rightGrad.addColorStop(1, "rgba(148, 178, 236, 0)");
      context.fillStyle = rightGrad;
      context.fillRect(0, 0, width, height);

      // 4. Luminous pearl specular bloom (upper-left architectural lift)
      const px = width * 0.28;
      const py = height * 0.16;
      const pRad = maxDim * 0.44;
      const pearlGrad = context.createRadialGradient(px, py, 0, px, py, pRad);
      pearlGrad.addColorStop(0, "rgba(255, 255, 255, 0.68)");
      pearlGrad.addColorStop(0.55, "rgba(248, 251, 255, 0.22)");
      pearlGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
      context.fillStyle = pearlGrad;
      context.fillRect(0, 0, width, height);

      // 5. Soft spring-damped Fresnel specular halo around focal point
      const auraRad = radius * 0.96;
      const auraGrad = context.createRadialGradient(fx, fy, 0, fx, fy, auraRad);
      auraGrad.addColorStop(0, "rgba(255, 255, 255, 0.62)");
      auraGrad.addColorStop(0.28, "rgba(86, 126, 224, 0.15)");
      auraGrad.addColorStop(0.58, "rgba(198, 174, 136, 0.075)");
      auraGrad.addColorStop(1, "rgba(86, 126, 224, 0)");
      context.fillStyle = auraGrad;
      context.beginPath();
      context.arc(fx, fy, auraRad, 0, Math.PI * 2);
      context.fill();

      // Delicate twin Fresnel optical hairline rings
      context.save();
      context.lineWidth = 0.75;
      context.strokeStyle = pointerActive ? "rgba(54, 88, 180, 0.14)" : "rgba(54, 88, 180, 0.095)";
      context.beginPath();
      context.arc(fx, fy, radius * 0.36, 0, Math.PI * 2);
      context.stroke();

      context.lineWidth = 0.65;
      context.strokeStyle = pointerActive ? "rgba(164, 134, 84, 0.12)" : "rgba(164, 134, 84, 0.08)";
      context.beginPath();
      context.arc(fx, fy, radius * 0.64, 0, Math.PI * 2);
      context.stroke();
      context.restore();

      // 6. Serene mathematical hexagonal harmonic lattice of straight precision dashes & micro-dots
      //    (ZERO curved hooks, ZERO attached tadpole dots: outer lattice points rest as crisp
      //    micro-dots and elongate smoothly into straight tangential precision dashes across the wave.)
      const stepX = compact ? 30 : 48;
      const stepY = stepX * 0.8660254; // sin(60deg) true hexagonal optical packing
      const cols = Math.ceil(width / stepX) + 2;
      const rows = Math.ceil(height / stepY) + 2;

      context.lineCap = "round";

      for (let r = -1; r < rows; r++) {
        const rowOffset = (r & 1) === 0 ? 0 : stepX * 0.5;
        const baseY = r * stepY;

        for (let c = -1; c < cols; c++) {
          const baseX = c * stepX + rowOffset;

          const dx = baseX - fx;
          const dy = baseY - fy;
          const dist = Math.hypot(dx, dy);
          const normDist = dist / radius;

          // Smooth radial envelope + harmonic orbital wave crest around focal lens
          const proximity = Math.max(0, 1 - normDist);
          const smooth = proximity * proximity * (3 - 2 * proximity);
          const waveCrest = Math.exp(-Math.pow((normDist - 0.52) / 0.28, 2));
          const outerEcho = Math.exp(-Math.pow((normDist - 0.94) / 0.22, 2)) * 0.45;
          const harmonic = Math.min(1, smooth * 0.78 + waveCrest * 0.68 + outerEcho);

          // Gentle subtle radial buoyancy lift (keeps grid strictly ordered, never tangled)
          const invDist = dist > 0.001 ? 1 / dist : 0;
          const push = (smooth * 4.5 + waveCrest * 3.5);
          const drawX = baseX + dx * invDist * push;
          const drawY = baseY + dy * invDist * push;

          // Smooth harmonic tone progression: sapphire in core/crest, platinum across field,
          // whisper champagne accent on the outer Fresnel harmonic band
          const bandIndex: 0 | 1 | 2 =
            waveCrest > 0.42 || smooth > 0.35 ? 0 : outerEcho > 0.22 ? 2 : 1;
          const [cr, cg, cb] = LIGHT_PALETTE[bandIndex];

          const breathing = Math.sin(timeSec * 0.55 - normDist * 2.6 + (r + c) * 0.22) * 0.04;
          const alpha = Math.min(
            0.72,
            Math.max(0.14, 0.19 + harmonic * (pointerActive ? 0.52 : 0.42) + breathing),
          );

          // Smooth geometric transition:
          // - Far from focal wave -> crisp standalone micro-dot (radius ~1.1px)
          // - Inside focal refraction wave -> straight tangential machined dash (4.5px -> 12px)
          const dashLen = harmonic > 0.14 ? (harmonic - 0.14) * (compact ? 7.5 : 13.5) : 0;

          if (dashLen < 1.2) {
            const dotR = 1.05 + harmonic * 0.45;
            context.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha.toFixed(3)})`;
            context.beginPath();
            context.arc(drawX, drawY, dotR, 0, Math.PI * 2);
            context.fill();
          } else {
            // Pure straight precision tangent stroke (zero curvature, zero attached head ball)
            const tangentAngle = Math.atan2(dy, dx) + Math.PI * 0.5;
            const half = dashLen * 0.5;
            const cosA = Math.cos(tangentAngle);
            const sinA = Math.sin(tangentAngle);

            context.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha.toFixed(3)})`;
            context.lineWidth = 1.25 + harmonic * 0.55;
            context.beginPath();
            context.moveTo(drawX - cosA * half, drawY - sinA * half);
            context.lineTo(drawX + cosA * half, drawY + sinA * half);
            context.stroke();
          }
        }
      }
    };

    const drawObsidianField = (timeSec: number) => {
      // 1. Restrained diagonal sapphire-emerald internal optical glass sheen (zero text interference)
      const diagGrad = context.createLinearGradient(0, 0, width, height);
      diagGrad.addColorStop(0, "rgba(255, 255, 255, 0.045)");
      diagGrad.addColorStop(0.45, "rgba(84, 134, 232, 0.04)");
      diagGrad.addColorStop(0.82, "rgba(52, 211, 153, 0.085)");
      diagGrad.addColorStop(1, "rgba(14, 17, 24, 0)");
      context.fillStyle = diagGrad;
      context.fillRect(0, 0, width, height);

      // Subtle corner prism bloom tucked at far right edge
      const gx = width * 0.92;
      const gy = height * 0.24;
      const gRad = Math.max(80, Math.min(width, height) * 1.15);
      const prismGrad = context.createRadialGradient(gx, gy, 0, gx, gy, gRad);
      prismGrad.addColorStop(0, "rgba(52, 211, 153, 0.11)");
      prismGrad.addColorStop(0.45, "rgba(88, 142, 240, 0.06)");
      prismGrad.addColorStop(1, "rgba(14, 17, 24, 0)");
      context.fillStyle = prismGrad;
      context.fillRect(0, 0, width, height);

      // 2. Ultra-subtle 0.7–1.1px crystalline micro-pinpoints (0.10–0.22 alpha, zero strokes/squiggles)
      for (let i = 0; i < obsidianPinpoints.length; i++) {
        const p = obsidianPinpoints[i];
        const px = p.nx * width;
        const py = p.ny * height;
        const shimmer = 0.85 + Math.sin(timeSec * 0.65 + p.phase) * 0.15;
        const alpha = Math.min(0.22, p.baseAlpha * shimmer);
        const [r, g, b] = OBSIDIAN_PALETTE[p.hueIndex];

        context.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
        context.beginPath();
        context.arc(px, py, p.radius, 0, Math.PI * 2);
        context.fill();
      }
    };

    const drawFrame = (timeSec: number) => {
      context.clearRect(0, 0, width, height);

      if (variant === "obsidian") {
        drawObsidianField(timeSec);
        return;
      }

      const idleBreathX = !pointerActive && hasExplicitDemoFocal ? Math.sin(timeSec * 0.26) * 0.03 : 0;
      const idleBreathY = !pointerActive && hasExplicitDemoFocal ? Math.cos(timeSec * 0.21) * 0.022 : 0;
      const fx = (focusX + idleBreathX) * width;
      const fy = (focusY + idleBreathY) * height;

      drawLightField(timeSec, fx, fy);
    };

    const tick = (ts: number) => {
      if (document.hidden) {
        rafId = null;
        return;
      }
      const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;
      const lerp = 1 - Math.exp(-dt * 6.8);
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

    const updatePointer = (clientX: number, clientY: number) => {
      if (variant === "obsidian") return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = (clientX - rect.left) / rect.width;
      const ny = (clientY - rect.top) / rect.height;
      if (nx >= -0.2 && nx <= 1.2 && ny >= -0.2 && ny <= 1.2) {
        targetX = nx;
        targetY = ny;
        pointerActive = true;
        if (reducedMotion) {
          focusX = targetX;
          focusY = targetY;
          drawFrame(0);
        }
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      updatePointer(e.clientX, e.clientY);
    };

    const handleMouseMove = (e: MouseEvent) => {
      updatePointer(e.clientX, e.clientY);
    };

    const handlePointerLeave = () => {
      pointerActive = false;
      targetX = focalPropX;
      targetY = focalPropY;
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

    if (variant !== "obsidian") {
      window.addEventListener("pointermove", handlePointerMove, { passive: true });
      window.addEventListener("mousemove", handleMouseMove, { passive: true });
      document.addEventListener("mouseleave", handlePointerLeave);
    }
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (resizeObserver) resizeObserver.disconnect();
      else window.removeEventListener("resize", resize);
      if (variant !== "obsidian") {
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("mousemove", handleMouseMove);
        document.removeEventListener("mouseleave", handlePointerLeave);
      }
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [variant, density, focalPropX, focalPropY, hasExplicitDemoFocal]);

  const classes = [styles.field, fixed ? styles.fixed : "", className ?? ""].filter(Boolean).join(" ");

  return <canvas ref={canvasRef} aria-hidden="true" className={classes} />;
};

export default MixnetField;

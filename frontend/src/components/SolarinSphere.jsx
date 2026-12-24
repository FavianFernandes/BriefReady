import { useEffect, useRef } from "react";
import meetingIllustration from "../assets/client-dev-meeting.png";

const CW = 512;
const CH = 456; // Exact 0.5x scale of the 1024 x 912 SVG/wrap coordinate box
const IMG_HEIGHT_RATIO = 0.7478; // Matches .hero-illustration-img height: 74.78%

export default function SolarinSphere() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const img = new Image();
    img.src = meetingIllustration;

    // Offscreen silhouette buffer matching the exact object-fit: contain box
    const silCanvas = document.createElement("canvas");
    silCanvas.width = CW;
    silCanvas.height = CH;
    const silCtx = silCanvas.getContext("2d", { willReadFrequently: true });

    // Offscreen inner-gap glow buffer (ONLY pixels strictly inside the gap between both figures)
    const gapCanvas = document.createElement("canvas");
    gapCanvas.width = CW;
    gapCanvas.height = CH;
    const gapCtx = gapCanvas.getContext("2d");

    let silData = null;
    let drawRect = { x: 0, y: CH * (1 - IMG_HEIGHT_RATIO), w: CW, h: CH * IMG_HEIGHT_RATIO };
    let origin = { x: CW * 0.555, y: CH * 0.51 };
    let ready = false;

    const isSolid = (x, y) => {
      if (!silData) return false;
      const ix = Math.round(x);
      const iy = Math.round(y);
      if (ix < 0 || ix >= CW || iy < 0 || iy >= CH) return false;
      return silData[(iy * CW + ix) * 4 + 3] > 110;
    };

    const buildMasks = () => {
      if (!img.naturalWidth || !img.naturalHeight) return;

      const boxW = CW;
      const boxH = CH * IMG_HEIGHT_RATIO;
      const boxY = CH - boxH;
      const scale = Math.min(boxW / img.naturalWidth, boxH / img.naturalHeight);
      const w = img.naturalWidth * scale;
      const h = img.naturalHeight * scale;
      const x = (boxW - w) * 0.5;
      const y = boxY + (boxH - h) * 0.5;
      drawRect = { x, y, w, h };

      silCtx.clearRect(0, 0, CW, CH);
      silCtx.drawImage(img, x, y, w, h);
      silData = silCtx.getImageData(0, 0, CW, CH).data;

      // Scan horizontal rows inside the upper meeting zone (above the desk/laptop)
      // and mark ONLY transparent pixels strictly enclosed between solid left & right segments
      const yStart = Math.max(0, Math.floor(y + h * 0.08));
      const yEnd = Math.min(CH - 1, Math.floor(y + h * 0.62));
      const scanLeft = Math.max(0, Math.floor(x + w * 0.22));
      const scanRight = Math.min(CW - 1, Math.floor(x + w * 0.86));
      const midMin = x + w * 0.43;
      const midMax = x + w * 0.69;

      const gapPixels = [];
      let bestScore = -1;
      let bestPoint = { x: x + w * 0.555, y: y + h * 0.35 };

      for (let py = yStart; py <= yEnd; py++) {
        const runs = [];
        let inSolid = false;
        let runStart = 0;

        for (let px = scanLeft; px <= scanRight; px++) {
          const solid = silData[(py * CW + px) * 4 + 3] > 110;
          if (solid && !inSolid) {
            inSolid = true;
            runStart = px;
          } else if (!solid && inSolid) {
            inSolid = false;
            runs.push([runStart, px - 1]);
          }
        }
        if (inSolid) runs.push([runStart, scanRight]);

        for (let i = 0; i < runs.length - 1; i++) {
          const gStart = runs[i][1] + 1;
          const gEnd = runs[i + 1][0] - 1;
          const gWidth = gEnd - gStart + 1;
          const gMid = (gStart + gEnd) * 0.5;

          if (gWidth >= 3 && gWidth <= w * 0.28 && gMid >= midMin && gMid <= midMax) {
            const relY = (py - y) / h;
            gapPixels.push({ py, gStart, gEnd, relY });

            // Prefer the clearest opening between the two faces (just above the raised hands)
            if (relY >= 0.16 && relY <= 0.46) {
              const centerBias = 1 - Math.abs(gMid - (x + w * 0.555)) / (w * 0.18);
              const score = gWidth * Math.max(0.25, centerBias) * (relY > 0.24 ? 1.15 : 0.9);
              if (score > bestScore) {
                bestScore = score;
                bestPoint = { x: gMid, y: py };
              }
            }
          }
        }
      }

      origin = bestPoint;
      if (isSolid(origin.x, origin.y)) {
        origin = { x: x + w * 0.555, y: y + h * 0.34 };
      }

      // Build tight inner-gap glow strictly inside the enclosed gap pixels
      gapCtx.clearRect(0, 0, CW, CH);
      if (gapPixels.length > 0) {
        const tmp = document.createElement("canvas");
        tmp.width = CW;
        tmp.height = CH;
        const tCtx = tmp.getContext("2d");

        tCtx.fillStyle = "#ffffff";
        for (const row of gapPixels) {
          const vFade = Math.max(0, 1 - Math.abs(row.relY - 0.34) / 0.32);
          tCtx.globalAlpha = 0.25 + 0.75 * vFade;
          tCtx.fillRect(row.gStart, row.py, row.gEnd - row.gStart + 1, 1);
        }
        tCtx.globalAlpha = 1;

        gapCtx.save();
        gapCtx.filter = "blur(5px)";
        gapCtx.drawImage(tmp, 0, 0);
        gapCtx.restore();

        // Tint warm peach-white inside the gap fading gently to teal at its edges
        gapCtx.globalCompositeOperation = "source-in";
        const gGrad = gapCtx.createRadialGradient(
          origin.x,
          origin.y,
          2,
          origin.x,
          origin.y,
          w * 0.14
        );
        gGrad.addColorStop(0, "rgba(255, 248, 232, 0.92)");
        gGrad.addColorStop(0.45, "rgba(255, 203, 154, 0.56)");
        gGrad.addColorStop(0.85, "rgba(73, 224, 214, 0.24)");
        gGrad.addColorStop(1, "rgba(17, 100, 102, 0)");
        gapCtx.fillStyle = gGrad;
        gapCtx.fillRect(0, 0, CW, CH);

        // Clip razor-cleanly behind the solid silhouettes
        gapCtx.globalCompositeOperation = "destination-out";
        gapCtx.drawImage(silCanvas, 0, 0);
        gapCtx.globalCompositeOperation = "source-over";
      }

      ready = true;
      render(performance.now());
    };

    const castRayFan = (ox, oy, startDeg, endDeg, count, maxDist, baseAlpha, t, phaseOffset) => {
      const startRad = (startDeg * Math.PI) / 180;
      const endRad = (endDeg * Math.PI) / 180;
      const stepRad = (endRad - startRad) / count;
      const halfWedge = stepRad * 0.66;

      for (let i = 0; i <= count; i++) {
        const ang = startRad + i * stepRad;
        const dx = Math.cos(ang);
        const dy = Math.sin(ang);

        // Subtle volumetric shaft variation (no spinning/circular motion)
        const shaft =
          0.42 +
          0.58 *
            Math.pow(
              0.5 +
                0.5 *
                  Math.sin(ang * 24 + phaseOffset + t * 0.45) *
                  Math.cos(ang * 13 - phaseOffset - t * 0.25),
              1.35
            );

        // Stop before top edge so beams fade smoothly instead of clipping flat
        const topLimit = dy < -0.05 ? Math.max(0, (oy - 12) / -dy) : maxDist;
        const rayLimit = Math.min(maxDist * (0.64 + 0.36 * shaft), topLimit);

        let hit = rayLimit;
        for (let d = 2; d < rayLimit; d += 2) {
          if (isSolid(ox + dx * d, oy + dy * d)) {
            hit = d;
            break;
          }
        }
        if (hit < 5) continue;

        const alpha = baseAlpha * shaft;
        const ex = ox + dx * hit;
        const ey = oy + dy * hit;

        const grad = ctx.createLinearGradient(ox, oy, ex, ey);
        grad.addColorStop(0, `rgba(255, 248, 232, ${alpha.toFixed(4)})`);
        grad.addColorStop(0.24, `rgba(255, 203, 154, ${(alpha * 0.72).toFixed(4)})`);
        grad.addColorStop(0.62, `rgba(73, 224, 214, ${(alpha * 0.34).toFixed(4)})`);
        grad.addColorStop(1, "rgba(17, 100, 102, 0)");

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(ox + Math.cos(ang - halfWedge) * hit, oy + Math.sin(ang - halfWedge) * hit);
        ctx.lineTo(ox + Math.cos(ang + halfWedge) * hit, oy + Math.sin(ang + halfWedge) * hit);
        ctx.closePath();
        ctx.fill();
      }
    };

    let mouseX = 0;
    let mouseY = 0;
    let targetMX = 0;
    let targetMY = 0;

    const onMove = (e) => {
      targetMX = (e.clientX / window.innerWidth - 0.5) * 2;
      targetMY = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    const onLeave = () => {
      targetMX = 0;
      targetMY = 0;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(CW * dpr);
      canvas.height = Math.round(CH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (ready) render(performance.now());
    };
    resize();
    window.addEventListener("resize", resize);

    let rafId = 0;
    const startTime = performance.now();

    const render = (now) => {
      const t = (now - startTime) * 0.001;
      mouseX += (targetMX - mouseX) * 0.08;
      mouseY += (targetMY - mouseY) * 0.08;

      ctx.clearRect(0, 0, CW, CH);
      if (!ready) return;

      // Shift virtual light source slightly inside the gap with the cursor (clamped to open pixels)
      let ox = origin.x + mouseX * 11;
      let oy = origin.y + mouseY * 5;
      if (isSolid(ox, oy)) {
        for (let k = 0.8; k >= 0; k -= 0.2) {
          const tx = origin.x + mouseX * 11 * k;
          const ty = origin.y + mouseY * 5 * k;
          if (!isSolid(tx, ty)) {
            ox = tx;
            oy = ty;
            break;
          }
        }
      }

      const breathe = 0.9 + 0.1 * Math.sin(t * 1.9);

      // 1. Tight soft glow ONLY inside the enclosed gap
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.92 * breathe;
      ctx.drawImage(gapCanvas, 0, 0);

      // 2. Crisp upward volumetric rays escaping strictly between both figures' heads
      const sweepDeg = mouseX * 7;
      castRayFan(ox, oy, -138 + sweepDeg, -42 + sweepDeg, 170, drawRect.h * 0.66, 0.22 * breathe, t, 0);

      // 3. Tight shorter rays inside the lower gap (between gesturing hands & above laptop)
      castRayFan(ox, oy, 32, 148, 70, drawRect.h * 0.22, 0.12 * breathe, t, 1.8);

      ctx.restore();
    };

    const loop = (now) => {
      render(now);
      rafId = requestAnimationFrame(loop);
    };

    img.onload = buildMasks;
    if (img.complete && img.naturalWidth > 0) {
      buildMasks();
    }

    if (!reducedMotion) {
      rafId = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return <canvas ref={canvasRef} className="solarin-canvas" aria-hidden="true" />;
}
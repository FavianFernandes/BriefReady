import { useEffect, useRef } from "react";

/* Build a frequency-4 geodesic sphere (subdivisions = 2 -> 320 triangular metal plates) */
function createGeodesicSphere(subdivisions = 2) {
  const phi = (1 + Math.sqrt(5)) / 2;
  const rawVerts = [
    [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
    [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
    [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
  ];

  const verts = rawVerts.map(([x, y, z]) => {
    const l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l];
  });

  let faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];

  const midCache = new Map();
  const midpoint = (a, b) => {
    const key = a < b ? `${a}_${b}` : `${b}_${a}`;
    if (midCache.has(key)) return midCache.get(key);
    const va = verts[a];
    const vb = verts[b];
    const mx = (va[0] + vb[0]) * 0.5;
    const my = (va[1] + vb[1]) * 0.5;
    const mz = (va[2] + vb[2]) * 0.5;
    const len = Math.hypot(mx, my, mz);
    const idx = verts.length;
    verts.push([mx / len, my / len, mz / len]);
    midCache.set(key, idx);
    return idx;
  };

  for (let s = 0; s < subdivisions; s++) {
    const next = [];
    for (const [a, b, c] of faces) {
      const ab = midpoint(a, b);
      const bc = midpoint(b, c);
      const ca = midpoint(c, a);
      next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = next;
  }

  return { verts, faces };
}

function normalize3(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function rotatePoint([x, y, z], ax, ay) {
  const cy = Math.cos(ay);
  const sy = Math.sin(ay);
  const x1 = x * cy + z * sy;
  const z1 = -x * sy + z * cy;
  const cx = Math.cos(ax);
  const sx = Math.sin(ax);
  const y2 = y * cx - z1 * sx;
  const z2 = y * sx + z1 * cx;
  return [x1, y2, z2];
}

/* Trace a smooth chamfered-corner triangular plate */
function traceRoundedTriangle(ctx, p0, p1, p2, cornerRatio = 0.14) {
  const pts = [p0, p1, p2];
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const prev = pts[(i + 2) % 3];
    const curr = pts[i];
    const next = pts[(i + 1) % 3];

    const sx = curr[0] + (prev[0] - curr[0]) * cornerRatio;
    const sy = curr[1] + (prev[1] - curr[1]) * cornerRatio;
    const ex = curr[0] + (next[0] - curr[0]) * cornerRatio;
    const ey = curr[1] + (next[1] - curr[1]) * cornerRatio;

    if (i === 0) {
      ctx.moveTo(sx, sy);
    } else {
      ctx.lineTo(sx, sy);
    }
    ctx.quadraticCurveTo(curr[0], curr[1], ex, ey);
  }
  ctx.closePath();
}

export default function SolarinSphere() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const { verts, faces } = createGeodesicSphere(2);

    // Precompute inset metal plates in 3D spherical coordinates (leaves physical gaps between plates)
    const plates = faces.map(([ia, ib, ic]) => {
      const a = verts[ia];
      const b = verts[ib];
      const c = verts[ic];
      const centroid = normalize3([
        (a[0] + b[0] + c[0]) / 3,
        (a[1] + b[1] + c[1]) / 3,
        (a[2] + b[2] + c[2]) / 3,
      ]);
      const gap = 0.105;
      const pa = normalize3([
        a[0] + (centroid[0] - a[0]) * gap,
        a[1] + (centroid[1] - a[1]) * gap,
        a[2] + (centroid[2] - a[2]) * gap,
      ]);
      const pb = normalize3([
        b[0] + (centroid[0] - b[0]) * gap,
        b[1] + (centroid[1] - b[1]) * gap,
        b[2] + (centroid[2] - b[2]) * gap,
      ]);
      const pc = normalize3([
        c[0] + (centroid[0] - c[0]) * gap,
        c[1] + (centroid[1] - c[1]) * gap,
        c[2] + (centroid[2] - c[2]) * gap,
      ]);
      return { centroid, verts: [pa, pb, pc] };
    });

    // Offscreen buffers for physically accurate Volumetric Light Scattering (radial occlusion)
    const maskSize = 360;
    const mCenter = maskSize * 0.5;
    const maskCanvas = document.createElement("canvas");
    maskCanvas.width = maskSize;
    maskCanvas.height = maskSize;
    const maskCtx = maskCanvas.getContext("2d");

    const rayCanvas = document.createElement("canvas");
    rayCanvas.width = maskSize;
    rayCanvas.height = maskSize;
    const rayCtx = rayCanvas.getContext("2d");

    // Multi-octave caustic wave particles for the outer liquid-teal ring
    const causticNodes = Array.from({ length: 64 }, (_, i) => ({
      theta: (i / 64) * Math.PI * 2,
      phase: i * 0.93,
      freq: 2 + (i % 4),
      amp: 0.018 + (i % 5) * 0.006,
      size: 0.055 + (i % 4) * 0.018,
    }));

    // Subtle external studio key light to reveal brushed metal curvature on the opaque plates
    const keyLight = normalize3([-0.55, -0.5, 0.67]);
    const rimLight = normalize3([0.65, 0.4, 0.64]);
    const viewDir = [0, 0, 1];
    const halfKey = normalize3([keyLight[0] + viewDir[0], keyLight[1] + viewDir[1], keyLight[2] + viewDir[2]]);

    let mouseX = 0;
    let mouseY = 0;
    let targetMX = 0;
    let targetMY = 0;

    const onMove = (e) => {
      targetMX = (e.clientX / window.innerWidth - 0.5) * 2;
      targetMY = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    let rafId = 0;
    const startTime = performance.now();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const render = (now) => {
      const t = (now - startTime) * 0.001;
      mouseX += (targetMX - mouseX) * 0.055;
      mouseY += (targetMY - mouseY) * 0.055;

      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      const cx = w * 0.5;
      const cy = h * 0.5;
      const minDim = Math.min(w, h);
      const outerR = minDim * 0.435;
      const sphereR = minDim * 0.305;

      ctx.clearRect(0, 0, w, h);

      // 1. Deep volumetric abyssal teal aura behind the sphere
      const aura = ctx.createRadialGradient(cx, cy, sphereR * 0.25, cx, cy, outerR * 1.55);
      aura.addColorStop(0, "rgba(17, 100, 102, 0.46)");
      aura.addColorStop(0.45, "rgba(12, 74, 77, 0.28)");
      aura.addColorStop(0.78, "rgba(4, 30, 32, 0.12)");
      aura.addColorStop(1, "rgba(2, 16, 17, 0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR * 1.55, 0, Math.PI * 2);
      ctx.fill();

      // 2. Refractive liquid-teal outer ring
      const ringThickness = outerR * 0.155;
      ctx.save();
      ctx.globalCompositeOperation = "screen";

      const ringBody = ctx.createRadialGradient(
        cx, cy, outerR - ringThickness * 0.85,
        cx, cy, outerR + ringThickness * 0.75
      );
      ringBody.addColorStop(0, "rgba(2, 16, 17, 0)");
      ringBody.addColorStop(0.28, "rgba(17, 100, 102, 0.52)");
      ringBody.addColorStop(0.52, "rgba(56, 178, 178, 0.34)");
      ringBody.addColorStop(0.78, "rgba(17, 100, 102, 0.44)");
      ringBody.addColorStop(1, "rgba(2, 16, 17, 0)");
      ctx.fillStyle = ringBody;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR + ringThickness * 0.75, 0, Math.PI * 2);
      ctx.arc(cx, cy, outerR - ringThickness * 0.85, 0, Math.PI * 2, true);
      ctx.fill();

      for (const n of causticNodes) {
        const theta = n.theta + (reducedMotion ? 0 : t * 0.08);
        const wave = Math.sin(theta * n.freq + t * 0.9 + n.phase) * n.amp;
        const r = outerR * (1 + wave);
        const nx = cx + Math.cos(theta) * r;
        const ny = cy + Math.sin(theta) * r;
        const rad = outerR * n.size;
        const pulse = 0.5 + 0.5 * Math.sin(t * 1.5 + n.phase);

        const cg = ctx.createRadialGradient(nx, ny, 0, nx, ny, rad);
        cg.addColorStop(0, `rgba(130, 236, 230, ${0.14 * pulse})`);
        cg.addColorStop(0.5, `rgba(22, 132, 134, ${0.08 * pulse})`);
        cg.addColorStop(1, "rgba(17, 100, 102, 0)");
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(nx, ny, rad, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = "rgba(160, 240, 235, 0.32)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR + ringThickness * 0.3, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "rgba(73, 197, 194, 0.22)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR - ringThickness * 0.32, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // 3. 3D Rotation & Perspective Projection
      const ay = (reducedMotion ? 0.25 : t * 0.14) + mouseX * 0.32;
      const ax = -0.16 + Math.sin(t * 0.35) * 0.04 + mouseY * 0.24;

      const project = (v) => {
        const fov = 3.4;
        const scale = fov / (fov - v[2] * 0.58);
        return [cx + v[0] * sphereR * scale, cy + v[1] * sphereR * scale, v[2]];
      };

      const visiblePlates = [];
      for (const plate of plates) {
        const n = rotatePoint(plate.centroid, ax, ay);
        if (n[2] < -0.12) continue;

        const rVerts = plate.verts.map((v) => rotatePoint(v, ax, ay));
        const pVerts = rVerts.map(project);
        const avgZ = (rVerts[0][2] + rVerts[1][2] + rVerts[2][2]) / 3;

        const ndotv = Math.max(0, dot3(n, viewDir));
        const fresnel = Math.pow(1 - ndotv, 4.0);
        const keyDiff = Math.max(0, dot3(n, keyLight));
        const rimDiff = Math.max(0, dot3(n, rimLight));
        const specKey = Math.pow(Math.max(0, dot3(n, halfKey)), 36);

        // Plates near the center have stronger internal edge-catch light along their beveled rims
        const centerProximity = Math.pow(ndotv, 1.8);

        visiblePlates.push({
          pVerts,
          avgZ,
          ndotv,
          fresnel,
          keyDiff,
          rimDiff,
          specKey,
          centerProximity,
        });
      }
      visiblePlates.sort((a, b) => a.avgZ - b.avgZ);

      // 4. VOLUMETRIC OCCLUSION PASS (GPU-accelerated offscreen god-ray synthesis)
      //    Light sits at the exact center (0,0,0). Opaque metal plates occlude it 100%,
      //    so light rays ONLY escape through the rotating geometric gaps!
      const breathe = 0.92 + 0.08 * Math.sin(t * 2.2);
      const worldToMaskScale = (maskSize * 0.36) / sphereR;
      const mSphereR = sphereR * worldToMaskScale;

      maskCtx.clearRect(0, 0, maskSize, maskSize);
      maskCtx.globalCompositeOperation = "source-over";

      // Draw the radiant central light source inside the sphere
      const coreGrad = maskCtx.createRadialGradient(
        mCenter, mCenter, 0,
        mCenter, mCenter, mSphereR * 0.99
      );
      coreGrad.addColorStop(0, `rgba(255, 250, 236, ${1.0 * breathe})`);
      coreGrad.addColorStop(0.28, `rgba(255, 203, 154, ${0.95 * breathe})`);
      coreGrad.addColorStop(0.62, `rgba(73, 224, 214, ${0.86 * breathe})`);
      coreGrad.addColorStop(0.92, `rgba(17, 100, 102, ${0.5 * breathe})`);
      coreGrad.addColorStop(1, "rgba(17, 100, 102, 0)");
      maskCtx.fillStyle = coreGrad;
      maskCtx.beginPath();
      maskCtx.arc(mCenter, mCenter, mSphereR * 0.99, 0, Math.PI * 2);
      maskCtx.fill();

      // Occlude the central light with every front-facing opaque metal plate
      maskCtx.globalCompositeOperation = "destination-out";
      maskCtx.fillStyle = "#000";
      for (const p of visiblePlates) {
        if (p.avgZ < -0.02) continue;
        const mp0 = [mCenter + (p.pVerts[0][0] - cx) * worldToMaskScale, mCenter + (p.pVerts[0][1] - cy) * worldToMaskScale];
        const mp1 = [mCenter + (p.pVerts[1][0] - cx) * worldToMaskScale, mCenter + (p.pVerts[1][1] - cy) * worldToMaskScale];
        const mp2 = [mCenter + (p.pVerts[2][0] - cx) * worldToMaskScale, mCenter + (p.pVerts[2][1] - cy) * worldToMaskScale];
        traceRoundedTriangle(maskCtx, mp0, mp1, mp2, 0.14);
        maskCtx.fill();
      }
      maskCtx.globalCompositeOperation = "source-over";

      // Radial light-scattering accumulation (26 Beer-Lambert attenuated steps outward from center)
      rayCtx.clearRect(0, 0, maskSize, maskSize);
      rayCtx.globalCompositeOperation = "lighter";
      const steps = 26;
      for (let s = 0; s < steps; s++) {
        const sc = 1 + s * 0.044;
        const alpha = 0.145 * Math.pow(0.922, s);
        const drawW = maskSize * sc;
        const drawH = maskSize * sc;
        rayCtx.globalAlpha = alpha;
        rayCtx.drawImage(maskCanvas, mCenter - drawW * 0.5, mCenter - drawH * 0.5, drawW, drawH);
      }
      rayCtx.globalAlpha = 1;
      rayCtx.globalCompositeOperation = "source-over";

      // 5. RENDER TRUE CIRCULAR SPHERE: CENTRAL LIGHT + OPAQUE BRUSHED METAL PLATES
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, sphereR * 1.005, 0, Math.PI * 2);
      ctx.clip();

      // Central light core inside the sphere (only visible through the gaps!)
      const innerCore = ctx.createRadialGradient(cx, cy, 0, cx, cy, sphereR * 1.02);
      innerCore.addColorStop(0, `rgba(255, 252, 242, ${1.0 * breathe})`);
      innerCore.addColorStop(0.26, `rgba(255, 203, 154, ${0.96 * breathe})`);
      innerCore.addColorStop(0.58, `rgba(66, 224, 214, ${0.88 * breathe})`);
      innerCore.addColorStop(0.88, `rgba(17, 100, 102, ${0.65 * breathe})`);
      innerCore.addColorStop(1, "#041618");
      ctx.fillStyle = innerCore;
      ctx.fillRect(cx - sphereR * 1.05, cy - sphereR * 1.05, sphereR * 2.1, sphereR * 2.1);

      // Draw each OPAQUE metallic triangular armor plate (blocks all interior light beneath it)
      for (const p of visiblePlates) {
        const [p0, p1, p2] = p.pVerts;

        // Physically-based dark gunmetal / titanium shading (#11191a -> #2C3531 + specular sheen)
        const baseL = 10 + p.keyDiff * 24 + p.rimDiff * 10;
        const r = baseL + p.fresnel * 14 + p.specKey * 115;
        const g = baseL * 1.18 + 6 + p.fresnel * 48 + p.specKey * 135;
        const b = baseL * 1.2 + 7 + p.fresnel * 54 + p.specKey * 132;

        traceRoundedTriangle(ctx, p0, p1, p2, 0.14);
        ctx.fillStyle = `rgb(${Math.min(255, r) | 0}, ${Math.min(255, g) | 0}, ${Math.min(255, b) | 0})`;
        ctx.fill();

        // Machined chamfered metallic rim catching the central gap light
        const edgeAlpha = 0.22 + p.centerProximity * 0.65 + p.fresnel * 0.3;
        if (p.centerProximity > 0.52) {
          ctx.strokeStyle = `rgba(255, 214, 170, ${Math.min(0.9, edgeAlpha)})`;
        } else {
          ctx.strokeStyle = `rgba(116, 224, 218, ${Math.min(0.75, edgeAlpha * 0.68)})`;
        }
        ctx.lineWidth = 1.15;
        ctx.stroke();
      }

      // Smooth spherical Fresnel glass/metal edge rim
      const sphereRim = ctx.createRadialGradient(cx, cy, sphereR * 0.86, cx, cy, sphereR * 1.005);
      sphereRim.addColorStop(0, "rgba(17, 100, 102, 0)");
      sphereRim.addColorStop(0.7, "rgba(73, 197, 194, 0.14)");
      sphereRim.addColorStop(0.96, "rgba(165, 242, 238, 0.38)");
      sphereRim.addColorStop(1, "rgba(209, 232, 226, 0.58)");
      ctx.fillStyle = sphereRim;
      ctx.beginPath();
      ctx.arc(cx, cy, sphereR * 1.005, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore(); // End circular sphere clip

      // 6. COMPOSITE VOLUMETRIC GOD-RAYS ESCAPING ONLY THROUGH THE ROTATING GAPS
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const outW = maskSize / worldToMaskScale;
      const outH = maskSize / worldToMaskScale;

      // Crisp bloom from the gaps themselves
      ctx.globalAlpha = 0.52;
      ctx.drawImage(maskCanvas, cx - outW * 0.5, cy - outH * 0.5, outW, outH);

      // True occluded crepuscular light rays streaming outward from the gaps
      ctx.globalAlpha = 0.92;
      ctx.drawImage(rayCanvas, cx - outW * 0.5, cy - outH * 0.5, outW, outH);

      // Secondary long-range atmospheric light shafts
      const longScale = 1.28;
      ctx.globalAlpha = 0.36;
      ctx.drawImage(rayCanvas, cx - (outW * longScale) * 0.5, cy - (outH * longScale) * 0.5, outW * longScale, outH * longScale);

      ctx.restore();

      if (!reducedMotion) {
        rafId = requestAnimationFrame(render);
      }
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  return <canvas ref={canvasRef} className="solarin-canvas" aria-hidden="true" />;
}

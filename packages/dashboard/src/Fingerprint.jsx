import { useEffect, useRef } from "react";

// A visual fingerprint, not a Merkle proof. Each of the root's 32 bytes sets
// the radius of one cross section of this continuous, three-dimensional braid.
export default function Fingerprint({ root, label = "Visual fingerprint of the selected batch’s 32-byte results root" }) {
  const canvas = useRef(null);
  useEffect(() => {
    if (!root) return;
    const bytes = root.slice(2).match(/../g).map((pair) => parseInt(pair, 16));
    const el = canvas.current;
    const draw = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
      const ctx = el.getContext("2d");
      if (!ctx) return;
      const scale = Math.min(w / 5.5, h / 3.65);
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, w * dpr / 2, h * dpr / 2);
      const segments = [];
      const tau = 2 * Math.PI;
      for (let strand = 0; strand < 72; strand++) {
        let previous;
        for (let i = 0; i <= 256; i++) {
          const t = tau * i / 256;
          const byte = i / 8;
          const mix = (1 - Math.cos(Math.PI * (byte % 1))) / 2;
          const b = bytes[Math.floor(byte) % 32] * (1 - mix) + bytes[(Math.floor(byte) + 1) % 32] * mix;
          const s = strand / 72 * tau + 2 * t;
          const radius = 0.30 + b / 1350;
          const ring = 1.35 + 0.53 * Math.cos(3 * t) + radius * Math.cos(s);
          const x = ring * Math.cos(2 * t), y = ring * Math.sin(2 * t);
          const z = 0.73 * Math.sin(3 * t) + radius * Math.sin(s);
          const point = [x * 0.96 - y * 0.18, x * 0.16 + y * 0.49 - z * 0.78, y * 0.79 + z * 0.6];
          if (previous) segments.push({ a: previous, b: point, z: (previous[2] + point[2]) / 2, light: (Math.cos(s - 0.95) + 1) / 2 });
          previous = point;
        }
      }
      segments.sort((a, b) => a.z - b.z);
      ctx.lineWidth = 0.011;
      ctx.lineCap = "round";
      for (const { a, b, z, light } of segments) {
        const depth = Math.max(0, Math.min(1, 0.52 + z / 3.6));
        const l = 7 + 30 * depth + 49 * light ** 3 * depth;
        ctx.strokeStyle = `hsl(${172 + 25 * (1 - depth)} 84% ${l}%)`;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
      }
    };
    const observer = new ResizeObserver(draw);
    observer.observe(el);
    return () => observer.disconnect();
  }, [root]);
  return <canvas ref={canvas} role="img" aria-label={label} />;
}

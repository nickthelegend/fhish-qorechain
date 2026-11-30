import { useEffect, useRef } from "react";

// The sculpture follows the pointer and rises with the page. The batch controls
// stay in the document plane so their hit targets never move.
export default function HeroScene({ children }) {
  const scene = useRef(null);
  useEffect(() => {
    const el = scene.current;
    const motion = matchMedia("(prefers-reduced-motion: no-preference)");
    let x = 0, y = 0, frame = 0;
    function draw() {
      frame = 0;
      const rise = Math.min(window.scrollY * 0.09, 40);
      el.style.setProperty("--drift", motion.matches ? `translate3d(${x}px,${y - rise}px,0) rotate(${x / 7}deg)` : "none");
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(draw); }
    function move(event) {
      if (event.pointerType === "touch") return;
      const box = el.getBoundingClientRect();
      x = ((event.clientX - box.left) / box.width - 0.5) * 24;
      y = ((event.clientY - box.top) / box.height - 0.5) * 14;
      schedule();
    }
    function reset() { x = y = 0; schedule(); }
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", reset);
    window.addEventListener("scroll", schedule, { passive: true });
    motion.addEventListener("change", reset);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", reset);
      window.removeEventListener("scroll", schedule);
      motion.removeEventListener("change", reset);
    };
  }, []);
  return <div className="hero-scene" ref={scene}>
    <div className="current-lines" aria-hidden="true"/>
    <img className="hero-fish" src="/art/crystal-fish.webp" alt="A fish sculpted from interwoven crystal" fetchPriority="high"/>
    {children}
  </div>;
}

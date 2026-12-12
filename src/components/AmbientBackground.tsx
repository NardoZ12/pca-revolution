import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useLocation } from 'react-router-dom';

const HIDDEN_PREFIXES = ['/aula', '/reproductor', '/dashboard'];

const orbs = [
  { className: 'top-[8%] left-[-10%] w-[520px] h-[520px] bg-cyan-400/20', x: [0, 90, 0], y: [0, 60, 0], d: 22 },
  { className: 'top-[45%] right-[-12%] w-[560px] h-[560px] bg-blue-500/15', x: [0, -80, 0], y: [0, -70, 0], d: 28 },
  { className: 'bottom-[-10%] left-[30%] w-[480px] h-[480px] bg-sky-400/15', x: [0, 70, 0], y: [0, -50, 0], d: 25 },
];

export const AmbientBackground: React.FC = () => {
  const { pathname } = useLocation();
  const reduceMotion = useReducedMotion();

  if (HIDDEN_PREFIXES.some((p) => pathname.toLowerCase().startsWith(p))) return null;

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[1] overflow-hidden">
      <div className="absolute inset-0 tex-grid opacity-60 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
      <div className="absolute inset-0 mix-blend-soft-light">
        {orbs.map((orb, i) => (
          <motion.div
            key={i}
            className={`absolute rounded-full blur-[120px] ${orb.className}`}
            animate={reduceMotion ? undefined : { x: orb.x, y: orb.y, scale: [1, 1.15, 1] }}
            transition={{ duration: orb.d, repeat: Infinity, ease: 'easeInOut' }}
          />
        ))}
      </div>
    </div>
  );
};

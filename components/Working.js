'use client';
import { useEffect, useState } from 'react';

// Shown while the server works. It cannot report how far it is, so this shows elapsed time and never a made-up percentage.
export default function Working({ title, hint }) {
  const [s, setS] = useState(0);
  useEffect(() => { const t = setInterval(() => setS((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  return (
    <div className="working">
      <p><b>{title}</b> <time aria-hidden="true">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</time></p>
      <div className="track"><i /></div>
      <p className="muted">{hint}</p>
    </div>
  );
}

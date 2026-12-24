'use client';
import { useEffect, useState } from 'react';

// Shown while the server works. It cannot report how far it is, so this shows elapsed time and never a made-up percentage.
export default function Working({ title, hint }) {
  const [s, setS] = useState(0);
  useEffect(() => {
    // Counted from the start, because browsers slow timers down in a tab that is not in view.
    const start = Date.now(), t = setInterval(() => setS(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="working">
      <p><b>{title}</b> <time aria-hidden="true">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</time></p>
      <div className="track"><i /></div>
      <p className="muted">{hint}</p>
    </div>
  );
}

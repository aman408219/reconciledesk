'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { FilePlus2, Files, Moon, Sun } from 'lucide-react';
import FileNames from './FileNames';
import When from './When';

export default function Sidebar({ reports }) {
  const at = usePathname();
  const flip = () => {
    const h = document.documentElement;
    h.dataset.theme = h.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('theme', h.dataset.theme); } catch {}
  };
  return (
    <aside className="side">
      <Link href="/" className="brand"><svg viewBox="0 0 28 28" aria-hidden="true"><rect width="28" height="28" rx="7" fill="var(--accent)" /><path d="M7 10h5.5M7 14h5.5M7 18h5.5M15.5 10H21M15.5 14H21M15.5 18h3" stroke="#fff" strokeWidth="2" strokeLinecap="round" /></svg>Reconcile Desk</Link>
      <nav aria-label="Main">
        <Link href="/" aria-current={at === '/' ? 'page' : undefined}><FilePlus2 size={18} />New report</Link>
        <Link href="/reports" aria-current={at === '/reports' ? 'page' : undefined}><Files size={18} />All reports</Link>
      </nav>
      {reports.length > 0 && (
        <div className="recent">
          <h2>Recent</h2>
          {reports.map((r) => (
            <Link key={r.id} href={`/reports/${r.id}`} aria-current={at === `/reports/${r.id}` ? 'page' : undefined}>
              <FileNames files={r.files} max={1} />
              <span className="kind">{r.title.replace(/ report$/, '')}, <When time={r.time} short /></span>
            </Link>
          ))}
        </div>
      )}
      {/* Only the browser knows the theme, so both labels are here and globals.css shows the one that applies. */}
      <button className="theme" onClick={flip}>
        <Moon size={18} className="to-dark" /><span className="to-dark">Dark theme</span>
        <Sun size={18} className="to-light" /><span className="to-light">Light theme</span>
      </button>
    </aside>
  );
}

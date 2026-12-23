'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { FilePlus2, Files, SunMoon } from 'lucide-react';

export default function Sidebar({ reports }) {
  const at = usePathname();
  const flip = () => {
    const h = document.documentElement;
    h.dataset.theme = h.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('theme', h.dataset.theme); } catch {}
  };
  return (
    <aside className="side">
      <Link href="/" className="brand"><svg viewBox="0 0 28 28" aria-hidden="true"><path d="M3 8h9M3 14h9M3 20h9M16 8h9M16 14h9M16 20h5" /><path className="spine" d="M14 3v22" /></svg>Reconcile Desk</Link>
      <nav aria-label="Main">
        <Link href="/" aria-current={at === '/' ? 'page' : undefined}><FilePlus2 size={18} />New report</Link>
        <Link href="/reports" aria-current={at === '/reports' ? 'page' : undefined}><Files size={18} />All reports</Link>
      </nav>
      {reports.length > 0 && (
        <div className="recent">
          <h2>Recent</h2>
          {reports.map((r) => (
            <Link key={r.id} href={`/reports/${r.id}`} aria-current={at === `/reports/${r.id}` ? 'page' : undefined}>
              <b>{r.title}</b><span>{r.files.length === 1 ? r.files[0] : `${r.files.length} files`}, {r.created}</span>
            </Link>
          ))}
        </div>
      )}
      <button className="theme" onClick={flip}><SunMoon size={18} /><span>Light or dark</span></button>
    </aside>
  );
}

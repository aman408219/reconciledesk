'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import FileNames from './FileNames';
import When from './When';

export default function Recent({ reports }) {
  const at = usePathname();
  return reports.length > 0 && (
    <div className="recent">
      <h2>Recent</h2>
      {reports.map((r) => (
        <Link key={r.id} href={`/reports/${r.id}`} aria-current={at === `/reports/${r.id}` ? 'page' : undefined}>
          {/* With many files the first name says little, so the kind of report comes first. The stored list stops at 8 names. */}
          {r.files.length > 2 ? <><span className="file-names"><span>{r.title.replace(/ report$/, '')}</span></span><span className="kind">{r.files.length}{r.files.length === 8 && '+'} files, <When time={r.time} short /></span></>
            : <><FileNames files={r.files} max={1} /><span className="kind">{r.title.replace(/ report$/, '')}, <When time={r.time} short /></span></>}
        </Link>
      ))}
    </div>
  );
}

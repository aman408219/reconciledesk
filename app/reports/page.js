import Link from 'next/link';
import DeleteButton from '@/components/DeleteButton';
import { listReports } from '@/lib/store';

export const metadata = { title: 'All reports' };

export default async function Page() {
  const reports = await listReports();
  return (
    <div className="narrow">
      <h1>All reports</h1>
      {reports.length ? (
        <ul className="all">
          {reports.map((r) => (
            <li key={r.id}>
              <Link href={`/reports/${r.id}`}>
                <b>{r.title}</b>
                <span>{r.files.slice(0, 3).join(', ')}{r.files.length > 3 && ` and ${r.files.length - 3} more`}</span>
              </Link>
              <time>{r.created}</time>
              <DeleteButton id={r.id} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty"><p>No reports yet. Upload an Excel file to create the first one.</p><Link className="btn" href="/">New report</Link></div>
      )}
    </div>
  );
}

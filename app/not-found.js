import Link from 'next/link';

export default function NotFound() {
  return <div className="narrow"><h1>Report not found</h1><p className="lead">It may have been deleted.</p><Link className="btn" href="/reports">See all reports</Link></div>;
}

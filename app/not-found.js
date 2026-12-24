import Link from 'next/link';

export default function NotFound() {
  return (
    <>
      <header className="top"><h1>Page not found</h1></header>
      <div className="page"><p>The report may have been deleted, or the link may be incomplete.</p><p className="code"><Link className="btn" href="/reports">See all reports</Link></p></div>
    </>
  );
}

import '@fontsource-variable/instrument-sans';
import './globals.css';
import './report.css';
import './noon.css';
import './details.css';
import { Suspense } from 'react';
import Recent from '@/components/Recent';
import Sidebar from '@/components/Sidebar';
import { Recent as RecentLoading } from '@/components/Skeleton';
import { listReports } from '@/lib/store';

export const metadata = { title: { default: 'Reconcile Desk', template: '%s | Reconcile Desk' }, description: 'Create reports and reconcile transactions from Excel files.' };
export const dynamic = 'force-dynamic';

const theme = `try{var t=localStorage.getItem('theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.dataset.theme=t}catch(e){}`;

// An error here would take every page down, and error.js does not cover its own layout.
async function RecentReports() {
  const reports = await listReports().catch((e) => { console.error(e); return []; });
  return <Recent reports={reports.slice(0, 6)} />;
}

// The page does not wait for the list of reports, which comes from the file storage.
export default function Layout({ children }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: theme }} /></head>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <Sidebar><Suspense fallback={<RecentLoading />}><RecentReports /></Suspense></Sidebar>
        <main id="main">{children}</main>
      </body>
    </html>
  );
}

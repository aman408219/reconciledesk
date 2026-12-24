import '@fontsource-variable/instrument-sans';
import './globals.css';
import './report.css';
import './details.css';
import Sidebar from '@/components/Sidebar';
import { listReports } from '@/lib/store';

export const metadata = { title: { default: 'Reconcile Desk', template: '%s | Reconcile Desk' }, description: 'Create reports and reconcile transactions from Excel files.' };
export const dynamic = 'force-dynamic';

const theme = `try{var t=localStorage.getItem('theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.dataset.theme=t}catch(e){}`;

export default async function Layout({ children }) {
  // An error here would take every page down, and error.js does not cover its own layout.
  const reports = await listReports().catch((e) => { console.error(e); return []; });
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: theme }} /></head>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <Sidebar reports={reports.slice(0, 6)} />
        <main id="main">{children}</main>
      </body>
    </html>
  );
}

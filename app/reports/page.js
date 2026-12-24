import ReportList from '@/components/ReportList';
import { listReports } from '@/lib/store';

export const metadata = { title: 'All reports' };

export default async function Page() {
  return <ReportList reports={await listReports()} />;
}

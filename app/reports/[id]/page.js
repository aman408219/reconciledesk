import { notFound } from 'next/navigation';
import ReportView from '@/components/ReportView';
import { getReport } from '@/lib/store';

export async function generateMetadata({ params }) {
  const r = await getReport((await params).id);
  return { title: r ? r.reports[0].title : 'Report not found' };
}

export default async function Page({ params }) {
  const r = await getReport((await params).id);
  if (!r) notFound();
  return <ReportView id={r.id} files={r.files} reports={r.reports} version={JSON.stringify(r.job.options)} created={r.job.created} />;
}

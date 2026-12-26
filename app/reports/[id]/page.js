import { cache } from 'react';
import { notFound } from 'next/navigation';
import ReportView from '@/components/ReportView';
import { aiReady, getReport } from '@/lib/store';

// The title and the page both need the report, so it is read once for both.
const read = cache(getReport);

export async function generateMetadata({ params }) {
  const r = await read((await params).id);
  return { title: r ? r.reports[0].title : 'Report not found' };
}

export default async function Page({ params }) {
  const r = await read((await params).id);
  if (!r) notFound();
  return <ReportView id={r.id} files={r.files} reports={r.reports} version={JSON.stringify(r.job.options)} created={r.job.created} ai={r.ai ?? null} aiReady={aiReady()} />;
}

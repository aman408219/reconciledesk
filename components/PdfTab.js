'use client';
import { useSyncExternalStore } from 'react';
import { ExternalLink } from 'lucide-react';

// Phone browsers often show an empty box in place of a PDF, or start a download, so they never get the frame at all.
const WIDE = '(min-width: 861px)';
const watch = (changed) => { const m = matchMedia(WIDE); m.addEventListener('change', changed); return () => m.removeEventListener('change', changed); };
const canShow = () => matchMedia(WIDE).matches && navigator.pdfViewerEnabled !== false;

export default function PdfTab({ url, version }) {
  const framed = useSyncExternalStore(watch, canShow, () => false);
  const src = `${url}.pdf?view&v=${encodeURIComponent(version)}`;
  return (
    <div className="pdf">
      <header>
        <p>The PDF shows up to 300 rows of each table. The Excel file has all of them.</p>
        <a className="btn quiet" href={src} target="_blank" rel="noreferrer"><ExternalLink size={17} />Open PDF<span className="sr"> in a new tab</span></a>
      </header>
      {framed && <iframe title="PDF report" src={src} />}
    </div>
  );
}

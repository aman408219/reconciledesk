'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LoaderCircle, Trash2 } from 'lucide-react';
import FileNames from './FileNames';
import When from './When';

export default function DeleteButton({ report, onDeleted }) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef(null);
  const router = useRouter();

  // The browser's own dialog moves focus to "Keep report", closes on Escape and gives focus back afterwards.
  useEffect(() => { if (ask) dialog.current.showModal(); }, [ask]);

  async function remove() {
    if (busy) return;
    setBusy(true); setError('');
    const res = await fetch(`/api/reports/${report.id}`, { method: 'DELETE' }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return setError('The report was not deleted. Check your connection and try again.');
    dialog.current?.close();
    onDeleted();
    router.refresh();
  }

  return (
    <>
      <button className="icon" aria-label={`Delete report: ${report.files.join(', ')}`} onClick={() => setAsk(true)}><Trash2 size={18} /></button>
      {ask && (
        <dialog ref={dialog} className="ask" aria-labelledby="ask-title" aria-describedby="ask-what" onCancel={(e) => busy && e.preventDefault()} onClose={() => { setAsk(false); setError(''); }}>
          <h2 id="ask-title">Delete this report?</h2>
          <div id="ask-what">
            <FileNames files={report.files} />
            <span className="kind">{report.title}, <When time={report.time} /></span>
            <p>The report and the copies of these files kept with it will be deleted. This cannot be undone.</p>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="choice">
            <button className="btn quiet" aria-disabled={busy} onClick={() => !busy && dialog.current.close()}>Keep report</button>
            <button className="btn danger" aria-disabled={busy} onClick={remove}>{busy && <LoaderCircle size={18} className="spin" />}{busy ? 'Deleting report' : 'Delete report'}</button>
          </div>
        </dialog>
      )}
    </>
  );
}

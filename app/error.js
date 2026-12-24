'use client';
import { useTransition } from 'react';

export default function ErrorPage({ error, retry }) {
  const [busy, start] = useTransition();
  return (
    <>
      <header className="top"><h1>This page could not be opened</h1></header>
      <div className="page">
        <p>Something went wrong while opening it. The reports may be out of reach for a moment, so wait a little and try again.</p>
        <p className="code"><button className="btn" aria-disabled={busy} onClick={() => !busy && start(() => retry())}>{busy ? 'Trying again' : 'Try again'}</button></p>
        {error?.digest && <p className="muted code">If this keeps happening, tell the person who set up the app and give them this code: {error.digest}</p>}
      </div>
    </>
  );
}

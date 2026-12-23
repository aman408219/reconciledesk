'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Trash2 } from 'lucide-react';

export default function DeleteButton({ id }) {
  const [ask, setAsk] = useState(false);
  const router = useRouter();
  if (!ask) return <button className="icon" aria-label="Delete report" onClick={() => setAsk(true)}><Trash2 size={17} /></button>;
  return (
    <span className="confirm">
      <button className="btn danger small" autoFocus onClick={async () => { await fetch(`/api/reports/${id}`, { method: 'DELETE' }); router.refresh(); }}>Delete</button>
      <button className="btn quiet small" onClick={() => setAsk(false)}>Keep</button>
    </span>
  );
}

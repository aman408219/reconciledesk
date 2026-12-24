'use client';
import { useEffect, useState } from 'react';

const full = (t, timeZone) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone });

// The server does not know the reader's time zone, so the first paint is UTC and the browser then corrects it.
export default function When({ time }) {
  const [text, setText] = useState(() => full(time, 'UTC'));
  useEffect(() => setText(full(time)), [time]);
  return <time dateTime={new Date(time).toISOString()}>{text}</time>;
}

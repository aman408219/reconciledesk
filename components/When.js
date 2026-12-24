'use client';
import { useEffect, useState } from 'react';

const DAY = { day: 'numeric', month: 'short' }, FULL = { ...DAY, year: 'numeric', hour: '2-digit', minute: '2-digit' };
const say = (t, short, timeZone) => new Date(t).toLocaleString('en-GB', { ...(short ? DAY : FULL), timeZone });

// The server does not know the reader's time zone, so the first paint is UTC and the browser then corrects it.
export default function When({ time, short = false }) {
  const [text, setText] = useState(() => say(time, short, 'UTC'));
  useEffect(() => setText(say(time, short)), [time, short]);
  return <time dateTime={new Date(time).toISOString()}>{text}</time>;
}

import { Check } from 'lucide-react';

// Where you are in making a report. A finished step is a button that leads back to it.
export default function Stepper({ steps, at, onGo }) {
  return (
    <nav className="stepper" aria-label="Steps">
      <ol>{steps.map((name, i) => {
        const state = i < at ? 'done' : i === at ? 'now' : 'later', body = <><span className="mark" aria-hidden="true">{i < at ? <Check size={15} strokeWidth={3} /> : i + 1}</span><span><span className="sr">Step {i + 1}: </span>{name}{i < at && <span className="sr">, done</span>}</span></>;
        return <li key={name} className={state} aria-current={i === at ? 'step' : undefined}>{i < at && onGo ? <button type="button" onClick={() => onGo(i)}>{body}</button> : <div>{body}</div>}</li>;
      })}</ol>
    </nav>
  );
}

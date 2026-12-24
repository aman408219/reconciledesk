// What limits the result, right under it. Every note is also under Files and notes.
export default function Cautions({ list }) {
  return list.length > 0 && (
    <section className="panel cautions">
      <h2>What to know about this result</h2>
      <ul>{list.map((n) => <li key={n} dir="auto">{n}</li>)}</ul>
    </section>
  );
}

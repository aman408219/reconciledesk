export default function FilesNotes({ files, notes }) {
  return (
    <div className="about">
      <section>
        <h2>Files used</h2>
        <ul className="used">{files.map((f, i) => (
          <li key={i}><b dir="auto">{f.name}</b><span>{f.kind}</span><span className="rows">{f.rows.toLocaleString('en-US')} {f.rows === 1 ? 'row' : 'rows'}</span></li>
        ))}</ul>
      </section>
      <section>
        <h2>Notes</h2>
        {notes.length ? <ul className="notes">{notes.map((x) => <li key={x} dir="auto">{x}</li>)}</ul> : <p className="muted">No notes for this report.</p>}
      </section>
    </div>
  );
}

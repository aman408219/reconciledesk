// Grey shapes in the place of what is still loading, so the page does not jump when it arrives.
const Bone = ({ w = '100%', h = 14, className = '' }) => <i className={`bone ${className}`} style={{ width: w, height: h }} />;
const times = (n, f) => Array.from({ length: n }, (_, i) => f(i));

function Lines({ rows = 5 }) {
  return <div className="bone-rows">{times(rows, (i) => <div key={i}><Bone w={`${62 - ((i * 13) % 28)}%`} /><Bone w={72} /></div>)}</div>;
}

/** The first page of a report: the figures, the things to check, and two panels. */
export function ReportBody() {
  return (
    <div className="overview" aria-hidden="true">
      <div className="settings">{[118, 212, 140, 168].map((w) => <Bone key={w} w={w} h={32} />)}</div>
      <div className="cards">{times(6, (i) => <div key={i} className="card bone-card"><Bone w={i ? 84 : 110} /><Bone w={i ? 124 : 210} h={i ? 22 : 30} /><Bone w={i ? 96 : 250} h={12} /></div>)}</div>
      <section className="panel inbox"><header><Bone w={150} h={18} /><Bone w={190} /></header>
        <div className="inbox-body"><div className="queue"><Lines rows={7} /></div>
          <div className="case bone-case"><Bone w={260} /><Bone w="62%" h={24} /><Bone h={66} /><Bone h={62} /><Bone h={180} /></div></div></section>
      <div className="duo"><section className="panel"><header><Bone w={150} h={18} /></header><Lines rows={5} /></section><section className="panel"><header><Bone w={110} h={18} /></header><Lines rows={5} /></section></div>
    </div>
  );
}

export function ReportPage() {
  return (
    <>
      <header className="top report-top bone-top">
        <p className="sr" role="status">Opening the report</p>
        <div className="title" aria-hidden="true"><Bone w={320} h={22} /><Bone w={360} /></div>
        <div className="acts" aria-hidden="true"><Bone w={150} h={38} /><Bone w={136} h={38} /></div>
        <div className="bone-tabs" aria-hidden="true">{[64, 72, 34, 100].map((w) => <Bone key={w} w={w} />)}</div>
      </header>
      <div className="page"><ReportBody /></div>
    </>
  );
}

export function ListPage() {
  return (
    <>
      <header className="top"><div><h1>All reports</h1><p className="lead">Open a past report, or download its PDF and Excel files.</p></div></header>
      <div className="page"><p className="sr" role="status">Loading your reports</p>
        <section className="panel" aria-hidden="true"><div className="finder"><Bone w={320} h={38} /></div><Lines rows={8} /></section></div>
    </>
  );
}

export const Recent = () => <div className="recent" aria-hidden="true"><h2>Recent</h2>{times(4, (i) => <div key={i} className="bone-recent"><Bone w={`${78 - i * 9}%`} /><Bone w="46%" h={11} /></div>)}</div>;

export const Text = ({ rows = 3 }) => <div className="bone-text" aria-hidden="true">{times(rows, (i) => <Bone key={i} w={`${92 - i * 17}%`} />)}</div>;

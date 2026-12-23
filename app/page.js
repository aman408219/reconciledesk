import Uploader from '@/components/Uploader';

export default function Page() {
  return (
    <div className="narrow">
      <h1 className="big">Create a report from your Excel files</h1>
      <p className="lead">One file becomes a report with charts. Two or more can be reconciled against each other.</p>
      <Uploader />
    </div>
  );
}

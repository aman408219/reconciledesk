export default function PdfTab({ url, version }) {
  return <iframe className="pdf" title="PDF report" src={`${url}.pdf?view&v=${encodeURIComponent(version)}`} />;
}

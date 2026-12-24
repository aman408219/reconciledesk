// The one way from a figure to the rows behind it. what: 'record' in a comparison, 'row' elsewhere.
export default function See({ count, what = 'row', about, onClick }) {
  return <button type="button" className="see" onClick={onClick}>See the {count === 1 ? what : `${count.toLocaleString('en-US')} ${what}s`}<span className="sr">: {about}</span></button>;
}

export default function Brand({ context }) {
  return <a className="brand" href="/" aria-label="Fhish home"><img src="/art/mark.webp" width="36" height="36" alt=""/><b>Fhish</b>{context && <span>{context}</span>}</a>;
}

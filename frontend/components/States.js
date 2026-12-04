export function Loading({ label = 'Loading…' }) {
  return <div className="card text-center text-slate-500">{label}</div>;
}

export function ErrorState({ error, retry }) {
  return <div className="card border-rose-200 bg-rose-50 text-rose-800"><p>{error}</p>{retry && <button className="button-danger mt-3" onClick={retry}>Try again</button>}</div>;
}

export function Empty({ children }) {
  return <div className="card text-center text-slate-500">{children}</div>;
}

export default function Loading() {
  return (
    <div className="mx-auto max-w-[1240px] space-y-6 px-5 pt-8" aria-busy="true" aria-label="Loading">
      <div className="gd-skeleton h-[35px] w-full" />
      <div className="gd-skeleton h-[353px] w-full" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="gd-skeleton aspect-[460/215] w-full" />)}</div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="gd-skeleton aspect-[460/215] w-full" />)}</div>
    </div>
  );
}

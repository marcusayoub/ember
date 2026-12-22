import { copy } from "@/copy";

/**
 * Shown the moment a tab or link is tapped, until the page is ready. It holds the shape of a page,
 * a title and rows of the usual height, so the content lands in place instead of pushing in.
 */
export default function Loading() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <p className="sr-only" role="status">
        {copy.app.loading}
      </p>
      <div aria-hidden="true" className="mb-4 flex h-12 items-end border-b border-line pb-2">
        <span className="hold block rounded-pill h-8 w-40 bg-line" />
      </div>
      {[5, 3].map((rows, s) => (
        <div key={s} aria-hidden="true" className="flex flex-col">
          <div className="flex h-8 items-center gap-3">
            <span className="block h-6 w-[3px] rounded-pill bg-line" />
            <span className="hold block rounded-pill h-5 w-32 bg-line" />
          </div>
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} className="flex h-12 items-center gap-3 border-b border-line">
              <span className="ml-2 block h-7 w-7 rounded-check border-2 border-line" />
              <span className="hold block rounded-pill h-4 bg-line" style={{ width: `${40 + ((i * 17) % 35)}%`, animationDelay: `${i * 90}ms` }} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

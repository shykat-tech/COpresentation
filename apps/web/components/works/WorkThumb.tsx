import type { WorkItem } from '@pm-deck/shared';

/** A work's cover on its project color. */
export function WorkThumb({ work }: { work: WorkItem }) {
  return (
    <div className="work-thumb" style={{ background: work.color }}>
      {work.cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={work.cover} alt="" loading="lazy" />
      ) : (
        <span style={{ color: work.color }}>{work.name}</span>
      )}
    </div>
  );
}

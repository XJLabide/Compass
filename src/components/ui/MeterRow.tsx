/** A name, a count such as "3 of 5", and a bar that shows the same thing. */
export default function MeterRow({
  label,
  value,
  share,
  barClass = "bg-accent",
}: {
  label: string;
  value: string;
  /** How full the bar is, from 0 to 1. */
  share: number;
  /** Fill colour, when bars side by side stand for different things. */
  barClass?: string;
}) {
  const percent = Math.min(100, Math.max(0, share * 100));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="line-clamp-2 min-w-0 break-words text-neutral-100">{label}</span>
        <span className="shrink-0 tabular-nums text-neutral-400">{value}</span>
      </div>
      <div aria-hidden="true" className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#2a2a2e]">
        <div
          className={`h-full rounded-full ${barClass} transition-[width] duration-300 motion-reduce:transition-none`}
          // A small share still shows, so it is not mistaken for nothing.
          style={{ width: percent === 0 ? 0 : `max(0.5rem, ${percent}%)` }}
        />
      </div>
    </div>
  );
}

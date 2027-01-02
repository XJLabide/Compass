import clsx from "clsx";

import Card from "@/components/ui/Card";

/** Three short facts about a page, shown while it has nothing else to show. */
export default function ExplainCard({
  id,
  title,
  items,
  isStacked = false,
}: {
  id: string;
  title: string;
  items: readonly { term: string; detail: string }[];
  /** One under the other on every screen, for a card in a column. */
  isStacked?: boolean;
}) {
  return (
    <Card id={id} title={title}>
      <dl
        className={clsx("grid gap-x-8 gap-y-4 pt-1 text-sm", !isStacked && "sm:grid-cols-3")}
      >
        {items.map(({ term, detail }) => (
          <div key={term}>
            <dt className="text-neutral-100">{term}</dt>
            <dd className="text-neutral-400">{detail}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

import Link from "next/link";

import { CARD_LINK_CLASS } from "@/components/ui/Card";
import { CARD_BUTTON_CLASS } from "@/lib/ui/heroStyles";

/** "Open" in a card's title row. */
export default function OpenLink({ href, name }: { href: string; name: string }) {
  return (
    <Link href={href} aria-label={`Open ${name}`} className={CARD_LINK_CLASS}>
      Open
    </Link>
  );
}

/** What a card says when it has nothing to list yet, and where to start. */
export function FirstStep({
  children,
  href,
  action,
}: {
  children: string;
  href: string;
  action: string;
}) {
  return (
    <div className="text-sm text-neutral-400">
      <p>{children}</p>
      <Link href={href} className={`${CARD_BUTTON_CLASS} mt-3`}>
        {action}
      </Link>
    </div>
  );
}

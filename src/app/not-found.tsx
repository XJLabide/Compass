import Link from "next/link";

import SignedOutPage from "@/components/auth/SignedOutPage";
import { SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";

export default function NotFound() {
  return (
    <SignedOutPage title="Page not found">
      <p className="mt-3 text-neutral-300">It may have moved, or the link is wrong.</p>
      <Link href="/today" className={`${SUBMIT_BUTTON_CLASS} mt-6 w-full`}>
        Open Today
      </Link>
    </SignedOutPage>
  );
}

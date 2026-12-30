import Link from "next/link";
import { ChevronLeft } from "lucide-react";

/** The way out of a page that is not in the tab bar. Goes before its title. */
export default function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      aria-label={label}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#202023] text-white transition-colors hover:bg-[#2a2a2e] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
    >
      <ChevronLeft aria-hidden="true" className="h-5 w-5" />
    </Link>
  );
}

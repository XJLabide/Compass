import type { ReactNode } from "react";
import Image from "next/image";

/** Pages outside the app: the logo, a title and one column to read or fill in. */
export default function SignedOutPage({
  title,
  aside,
  children,
}: {
  title: string;
  /** Beside the column on wide screens. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="flex min-h-dvh justify-center bg-bg px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(3rem,calc(env(safe-area-inset-top)+1.5rem))] text-neutral-100 md:items-center md:py-8">
      <div
        className={
          aside ? "grid w-full max-w-sm gap-10 lg:max-w-4xl lg:grid-cols-2" : "w-full max-w-sm"
        }
      >
        {aside}
        <div className="lg:py-8">
          <p className="flex items-center gap-2.5 font-semibold text-white">
            <Image
              src="/logo.png"
              alt=""
              width={42}
              height={28}
              priority
              unoptimized
              className="h-7 w-[42px] object-contain"
            />
            Compass
          </p>
          <h1 className="mt-8 text-[28px] font-semibold leading-tight tracking-tight text-white">
            {title}
          </h1>
          {children}
        </div>
      </div>
    </main>
  );
}

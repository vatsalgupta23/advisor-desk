'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** A link in the client rail that highlights itself when its page is open. */
export function RailLink({ href, children }: { href: string; children: React.ReactNode }) {
  const active = usePathname() === href;
  return (
    <Link href={href} className={`rail-link${active ? ' is-active' : ''}`} aria-current={active ? 'page' : undefined}>
      {children}
    </Link>
  );
}

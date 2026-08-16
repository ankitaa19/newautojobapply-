"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { BrandLogo } from "./brand-logo";
import { primaryNavItems, secondaryNavItems } from "./nav-items";
import { UserMenu } from "./user-menu";
import { cn } from "@/lib/utils";

export function AppSidebar() {
  return (
    <aside className="hidden w-[252px] shrink-0 border-r border-border bg-surface/85 px-4 py-5 lg:flex lg:flex-col">
      <BrandLogo />
      <nav className="mt-8 flex flex-1 flex-col gap-1">
        <NavList items={primaryNavItems} />
        <div className="my-5 h-px bg-border" />
        <NavList items={secondaryNavItems} />
      </nav>
      <UserMenu compact={false} />
    </aside>
  );
}

function NavList({ items }: { items: typeof primaryNavItems }) {
  const pathname = usePathname();
  return (
    <>
      {items.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors",
              active
                ? "bg-primary-soft text-primary"
                : "text-muted hover:bg-surface-secondary hover:text-foreground",
            )}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {item.label}
          </Link>
        );
      })}
    </>
  );
}

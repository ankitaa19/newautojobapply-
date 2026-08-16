"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { LogOut, Settings, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { initials } from "@/lib/utils";
import { useAuth } from "@/providers/auth-provider";

export function UserMenu({ compact }: { compact: boolean }) {
  const { user, signOut } = useAuth();
  const router = useRouter();
  const name =
    (user?.user_metadata?.full_name as string | undefined) ??
    user?.email?.split("@")[0] ??
    "Student";
  const email = user?.email ?? "Signed in";

  async function handleSignOut() {
    await signOut();
    router.replace("/login");
  }

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          className="flex min-w-0 items-center gap-3 rounded-2xl border border-border bg-white p-2 text-left transition-colors hover:bg-surface-secondary focus-visible:outline-2"
          aria-label="Open profile menu"
        >
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-navy text-sm font-semibold text-white">
            {initials(name)}
          </span>
          {!compact && (
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-foreground">
                {name}
              </span>
              <span className="block truncate text-xs text-muted">{email}</span>
            </span>
          )}
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          className="z-50 min-w-56 rounded-2xl border border-border bg-surface p-2 shadow-xl"
        >
          <DropdownMenu.Label className="px-3 py-2 text-xs text-muted">
            {email}
          </DropdownMenu.Label>
          <DropdownMenu.Item asChild>
            <Link
              className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-surface-secondary"
              href="/profile"
            >
              <UserRound className="h-4 w-4" /> Profile
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild>
            <Link
              className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-surface-secondary"
              href="/settings"
            >
              <Settings className="h-4 w-4" /> Settings
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          <DropdownMenu.Item asChild>
            <Button
              variant="ghost"
              className="w-full justify-start"
              onClick={handleSignOut}
            >
              <LogOut className="h-4 w-4" /> Sign out
            </Button>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

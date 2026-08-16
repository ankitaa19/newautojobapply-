"use client";

import { Bell, Menu } from "lucide-react";
import { useState } from "react";

import { BrandLogo } from "./brand-logo";
import { MobileNavigation } from "./mobile-navigation";
import { UserMenu } from "./user-menu";
import { Button } from "@/components/ui/button";

export function AppHeader() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-20 border-b border-border bg-background/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-[1500px] items-center justify-between gap-3 px-4 lg:px-8">
        <div className="flex items-center gap-3 lg:hidden">
          <Button
            variant="secondary"
            size="icon"
            aria-label="Open navigation"
            onClick={() => setMobileOpen(true)}
          >
            <Menu className="h-5 w-5" />
          </Button>
          <BrandLogo />
        </div>
        <div className="hidden lg:block">
          <p className="text-sm font-medium text-muted">Student workspace</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="secondary" size="icon" aria-label="Notifications">
            <Bell className="h-4 w-4" />
          </Button>
          <UserMenu compact />
        </div>
      </div>
      <MobileNavigation open={mobileOpen} onOpenChange={setMobileOpen} />
    </header>
  );
}

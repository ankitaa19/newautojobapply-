"use client";

import { Toaster } from "sonner";
import type { ReactNode } from "react";

import { AuthProvider } from "./auth-provider";
import { AppQueryProvider } from "./query-provider";

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <AppQueryProvider>
        {children}
        <Toaster richColors position="top-right" closeButton />
      </AppQueryProvider>
    </AuthProvider>
  );
}

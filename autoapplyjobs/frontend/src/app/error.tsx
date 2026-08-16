"use client";

import { ErrorState } from "@/components/shared/error-state";

export default function Error({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="grid min-h-screen place-items-center bg-background p-6">
      <ErrorState
        description="Something went wrong while rendering this page."
        onRetry={reset}
      />
    </main>
  );
}

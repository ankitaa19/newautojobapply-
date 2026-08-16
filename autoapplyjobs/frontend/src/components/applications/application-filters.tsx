"use client";

import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const statuses = [
  { label: "All", value: "" },
  { label: "Applied", value: "submitted" },
  { label: "Processing", value: "queued" },
  { label: "Needs Action", value: "manual_action_required" },
  { label: "Needs Review", value: "needs_review" },
  { label: "Failed", value: "failed" },
  { label: "Already Applied", value: "already_applied" },
];

export function ApplicationFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeStatus = searchParams.get("status") ?? "";
  const company = searchParams.get("company") ?? "";

  function update(next: Record<string, string>) {
    const params = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(next)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    params.delete("page");
    router.push(`${pathname}?${params.toString()}`);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {statuses.map((status) => (
          <Button
            key={status.label}
            variant={activeStatus === status.value ? "default" : "secondary"}
            size="sm"
            onClick={() => update({ status: status.value })}
          >
            {status.label}
          </Button>
        ))}
      </div>
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
        <Input
          aria-label="Search company"
          className="pl-9"
          defaultValue={company}
          placeholder="Search by company"
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              update({ company: (event.currentTarget as HTMLInputElement).value });
            }
          }}
        />
      </div>
    </div>
  );
}

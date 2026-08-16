"use client";

import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const employmentTypes = [
  { label: "Any type", value: "" },
  { label: "Full-time", value: "full_time" },
  { label: "Part-time", value: "part_time" },
  { label: "Internship", value: "internship" },
  { label: "Contract", value: "contract" },
  { label: "Temporary", value: "temporary" },
  { label: "Freelance", value: "freelance" },
];

const remoteStatuses = [
  { label: "Any mode", value: "" },
  { label: "Remote", value: "remote" },
  { label: "Hybrid", value: "hybrid" },
  { label: "On-site", value: "onsite" },
];

export function JobFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function update(next: Record<string, string>) {
    const params = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(next)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    params.delete("page");
    const query = params.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    update({
      search: String(form.get("search") ?? "").trim(),
      location: String(form.get("location") ?? "").trim(),
      employment_type: String(form.get("employment_type") ?? ""),
      remote_status: String(form.get("remote_status") ?? ""),
    });
  }

  return (
    <form className="grid gap-3 lg:grid-cols-[1.2fr_1fr_auto_auto_auto]" onSubmit={submit}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
        <Input
          aria-label="Search jobs"
          className="pl-9"
          name="search"
          defaultValue={searchParams.get("search") ?? ""}
          placeholder="Search jobs"
        />
      </div>
      <Input
        aria-label="Location"
        name="location"
        defaultValue={searchParams.get("location") ?? ""}
        placeholder="Location"
      />
      <select
        aria-label="Employment type"
        className={selectClassName}
        name="employment_type"
        defaultValue={searchParams.get("employment_type") ?? ""}
      >
        {employmentTypes.map((type) => (
          <option key={type.value} value={type.value}>
            {type.label}
          </option>
        ))}
      </select>
      <select
        aria-label="Remote, hybrid, or on-site"
        className={selectClassName}
        name="remote_status"
        defaultValue={searchParams.get("remote_status") ?? ""}
      >
        {remoteStatuses.map((status) => (
          <option key={status.value} value={status.value}>
            {status.label}
          </option>
        ))}
      </select>
      <Button type="submit">Search</Button>
    </form>
  );
}

const selectClassName = cn(
  "h-11 rounded-xl border border-border bg-white px-3 text-sm text-foreground shadow-sm",
  "focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-60",
);

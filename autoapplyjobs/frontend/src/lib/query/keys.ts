import type { ApplicationFilters, JobFilters } from "@/lib/api/types";

export const queryKeys = {
  settings: ["auto-apply-settings"] as const,
  autoApply: {
    request: (id: string | null) => ["auto-apply-request", id] as const,
  },
  applications: {
    all: ["applications"] as const,
    list: (filters: ApplicationFilters) => ["applications", filters] as const,
    detail: (id: string) => ["application", id] as const,
  },
  jobs: {
    all: ["jobs"] as const,
    list: (filters: JobFilters) => ["jobs", filters] as const,
    detail: (id: string) => ["job", id] as const,
  },
};

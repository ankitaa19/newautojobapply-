import type { APIClient } from "./client";
import type {
  JobDetail,
  JobFilters,
  JobListItem,
  JobsPagination,
} from "./types";

export async function listJobs(client: APIClient, filters: JobFilters = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const suffix = search.toString() ? `?${search.toString()}` : "";
  return client.request<{
    success: true;
    jobs: JobListItem[];
    pagination: JobsPagination;
  }>(`/api/jobs${suffix}`);
}

export async function getJob(client: APIClient, id: string) {
  return client
    .request<{ success: true; job: JobDetail }>(`/api/jobs/${id}`)
    .then((response) => response.job);
}

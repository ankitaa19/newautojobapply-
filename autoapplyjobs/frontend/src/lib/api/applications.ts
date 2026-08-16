import type { APIClient } from "./client";
import type { Application, ApplicationFilters, Pagination } from "./types";

export async function listApplications(
  client: APIClient,
  filters: ApplicationFilters = {},
) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const suffix = search.toString() ? `?${search.toString()}` : "";
  return client.request<{
    success: true;
    applications: Application[];
    pagination: Pagination;
  }>(`/api/applications${suffix}`);
}

export async function getApplication(client: APIClient, id: string) {
  return client
    .request<{ success: true; application: Application }>(`/api/applications/${id}`)
    .then((response) => response.application);
}

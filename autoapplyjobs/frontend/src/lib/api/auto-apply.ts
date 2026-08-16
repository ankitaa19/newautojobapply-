import type { APIClient } from "./client";
import type {
  AutoApplyRequest,
  AutoApplySettings,
  CancelAutoApplyResponse,
  StartAutoApplyInput,
  StartAutoApplyResponse,
} from "./types";

export async function getAutoApplySettings(client: APIClient) {
  return client
    .request<{ success: true; settings: AutoApplySettings }>("/api/auto-apply/settings")
    .then((response) => response.settings);
}

export async function updateAutoApplySettings(
  client: APIClient,
  settings: AutoApplySettings,
) {
  return client
    .request<{ success: true; settings: AutoApplySettings }>("/api/auto-apply/settings", {
      method: "PUT",
      body: JSON.stringify(settings),
    })
    .then((response) => response.settings);
}

export async function startAutoApply(
  client: APIClient,
  input: StartAutoApplyInput,
  idempotencyKey: string,
) {
  return client.request<StartAutoApplyResponse>("/api/auto-apply/start", {
    method: "POST",
    body: JSON.stringify(input),
    idempotencyKey,
  });
}

export async function getAutoApplyRequest(client: APIClient, requestId: string) {
  return client.request<AutoApplyRequest>(`/api/auto-apply/requests/${requestId}`);
}

export async function cancelAutoApplyRequest(client: APIClient, requestId: string) {
  return client.request<CancelAutoApplyResponse>(
    `/api/auto-apply/requests/${requestId}/cancel`,
    { method: "POST" },
  );
}

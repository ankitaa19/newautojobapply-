"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useRef, useState } from "react";

import {
  cancelAutoApplyRequest,
  getAutoApplyRequest,
  getAutoApplySettings,
  startAutoApply,
  updateAutoApplySettings,
} from "./auto-apply";
import { getApplication, listApplications } from "./applications";
import { getJob, listJobs } from "./jobs";
import type {
  ApplicationFilters,
  AutoApplySettings,
  JobFilters,
  CancelAutoApplyResponse,
  StartAutoApplyResponse,
  StartAutoApplyInput,
} from "./types";
import {
  shouldPollAutoApplyStatus,
} from "./auto-apply-state";
import { useAPIClient } from "./use-api-client";
import { queryKeys } from "@/lib/query/keys";

const ACTIVE_REQUEST_STORAGE_KEY = "campuspe.activeAutoApplyRequestId";
const LAST_REQUEST_STORAGE_KEY = "campuspe.lastAutoApplyRequestId";

export function useAutoApplySettings() {
  const client = useAPIClient();
  return useQuery({
    queryKey: queryKeys.settings,
    queryFn: () => getAutoApplySettings(client),
  });
}

export function useUpdateAutoApplySettings() {
  const client = useAPIClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: AutoApplySettings) =>
      updateAutoApplySettings(client, settings),
    onSuccess: (settings) => {
      queryClient.setQueryData(queryKeys.settings, settings);
      void queryClient.invalidateQueries({ queryKey: queryKeys.settings });
    },
  });
}

export function useStartAutoApply() {
  const client = useAPIClient();
  const queryClient = useQueryClient();
  const inFlightKeyRef = useRef<string | null>(null);
  const pendingPromiseRef = useRef<Promise<StartAutoApplyResponse> | null>(null);

  return useMutation({
    mutationFn: async (input: StartAutoApplyInput) => {
      if (pendingPromiseRef.current) return pendingPromiseRef.current;
      const key = inFlightKeyRef.current ?? crypto.randomUUID();
      inFlightKeyRef.current = key;
      const promise = startAutoApply(client, input, key);
      pendingPromiseRef.current = promise;
      return promise;
    },
    onSuccess: (response) => {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(ACTIVE_REQUEST_STORAGE_KEY, response.request_id);
      }
      queryClient.setQueryData(
        queryKeys.autoApply.request(response.request_id),
        response,
      );
    },
    onSettled: () => {
      inFlightKeyRef.current = null;
      pendingPromiseRef.current = null;
    },
  });
}

export function useCancelAutoApply() {
  const client = useAPIClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (requestId: string) => cancelAutoApplyRequest(client, requestId),
    onSuccess: (response: CancelAutoApplyResponse) => {
      queryClient.setQueryData(queryKeys.autoApply.request(response.request_id), {
        success: true,
        request_id: response.request_id,
        status: response.status,
        started_at: response.started_at,
        finished_at: response.finished_at,
        summary: response.summary,
      });
    },
  });
}

export function useActiveRequestId() {
  const [requestId, setRequestId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return window.localStorage.getItem(ACTIVE_REQUEST_STORAGE_KEY);
  });

  const updateRequestId = useCallback((id: string | null) => {
    setRequestId(id);
    if (typeof window === "undefined") return;
    if (id) window.localStorage.setItem(ACTIVE_REQUEST_STORAGE_KEY, id);
    else window.localStorage.removeItem(ACTIVE_REQUEST_STORAGE_KEY);
  }, []);

  return [requestId, updateRequestId] as const;
}

export function useLastRequestId() {
  const [requestId, setRequestId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return window.localStorage.getItem(LAST_REQUEST_STORAGE_KEY);
  });

  const updateRequestId = useCallback((id: string | null) => {
    setRequestId(id);
    if (typeof window === "undefined") return;
    if (id) window.localStorage.setItem(LAST_REQUEST_STORAGE_KEY, id);
    else window.localStorage.removeItem(LAST_REQUEST_STORAGE_KEY);
  }, []);

  return [requestId, updateRequestId] as const;
}

export function useAutoApplyRequest(requestId: string | null) {
  const client = useAPIClient();
  return useQuery({
    queryKey: queryKeys.autoApply.request(requestId),
    queryFn: () => getAutoApplyRequest(client, requestId as string),
    enabled: Boolean(requestId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return shouldPollAutoApplyStatus(status) ? 3_000 : false;
    },
    refetchIntervalInBackground: false,
    staleTime: (query) => {
      const status = query.state.data?.status;
      return shouldPollAutoApplyStatus(status) ? 0 : 60_000;
    },
  });
}

export function useApplications(filters: ApplicationFilters = {}) {
  const client = useAPIClient();
  const stableFilters = useMemo(() => filters, [filters]);
  return useQuery({
    queryKey: queryKeys.applications.list(stableFilters),
    queryFn: () => listApplications(client, stableFilters),
  });
}

export function useApplication(id: string) {
  const client = useAPIClient();
  return useQuery({
    queryKey: queryKeys.applications.detail(id),
    queryFn: () => getApplication(client, id),
  });
}

export function useJobs(filters: JobFilters = {}) {
  const client = useAPIClient();
  const stableFilters = useMemo(() => filters, [filters]);
  return useQuery({
    queryKey: queryKeys.jobs.list(stableFilters),
    queryFn: () => listJobs(client, stableFilters),
  });
}

export function useJob(id: string) {
  const client = useAPIClient();
  return useQuery({
    queryKey: queryKeys.jobs.detail(id),
    queryFn: () => getJob(client, id),
  });
}

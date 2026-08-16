"use client";

import { useMemo } from "react";

import { APIClient } from "./client";
import { useAuth } from "@/providers/auth-provider";

export function useAPIClient() {
  const { getAccessToken } = useAuth();
  return useMemo(() => new APIClient(getAccessToken), [getAccessToken]);
}

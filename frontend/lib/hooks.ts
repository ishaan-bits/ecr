"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import type {
  DivisionRow,
  HeadquartersDashboard,
  SettingsOptions,
} from "@/lib/api/types";

export function useOptions() {
  return useQuery({
    queryKey: ["options"],
    queryFn: () => api.get<SettingsOptions>("/settings/options/"),
    staleTime: 10 * 60 * 1000,
  });
}

export function useDivisions() {
  return useQuery({
    queryKey: ["divisions"],
    queryFn: () => api.get<{ divisions: DivisionRow[] }>("/divisions/"),
    staleTime: 60_000,
  });
}

export interface DashboardFilters {
  division?: string;
  category?: string;
  status?: string;
}

export function useHeadquartersDashboard(filters: DashboardFilters, enabled = true) {
  return useQuery({
    queryKey: ["hq-dashboard", filters],
    queryFn: () =>
      api.get<HeadquartersDashboard>("/dashboard/headquarters/", {
        query: {
          division: filters.division || undefined,
          category: filters.category || undefined,
          status: filters.status || undefined,
        },
      }),
    enabled,
  });
}

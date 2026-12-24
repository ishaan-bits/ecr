import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import type { EmployeeProfile, SessionAssignment } from "@/lib/api/types";

export interface Employee extends EmployeeProfile {
  assignments: SessionAssignment[];
  last_login: string | null;
  protected: boolean;
  must_change_password: boolean;
}

export interface Choices {
  units: { id: number; name: string; unit_type: string; parent: number | null }[];
  designations: { id: number; name: string }[];
  projects: { id: number; division: number; project_code: string; project_name: string }[];
  managers: { id: number; display_name: string }[];
  inactive: number;
  unassigned: number;
  temporary: number;
}

export interface Role {
  code: string;
  name: string;
  description: string;
  scopes: string[];
  permissions: string[];
  employees: number;
}

export function useAccountChoices() {
  return useQuery({ queryKey: ["admin", "choices"], queryFn: () => api.get<Choices>("/users/choices/") });
}

export function useRoles() {
  return useQuery({ queryKey: ["admin", "roles"], queryFn: () => api.get<{roles: Role[]}>("/roles/") });
}

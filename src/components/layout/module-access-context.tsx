"use client";

import React, { createContext, useContext } from "react";
import {
  computeModuleAccess,
  type AppRole,
  type ModuleAccessFlags,
} from "@/lib/rbac";

export interface RoleAssignmentDetail {
  role: AppRole;
  kelas?: string;
  ekskul?: string;
}

export interface ModuleAccessContextValue {
  primaryRole: AppRole;
  additionalRoles: AppRole[];
  additionalRoleDetails: RoleAssignmentDetail[];
  homeroomClasses: string[];
  allRoles: AppRole[];
  access: ModuleAccessFlags;
  loading: boolean;
}

const DEFAULT_VALUE: ModuleAccessContextValue = {
  primaryRole: "SISWA",
  additionalRoles: [],
  additionalRoleDetails: [],
  homeroomClasses: [],
  allRoles: ["SISWA"],
  access: computeModuleAccess(["SISWA"], false),
  loading: true,
};

const ModuleAccessContext =
  createContext<ModuleAccessContextValue>(DEFAULT_VALUE);

export function ModuleAccessProvider({
  value,
  children,
}: {
  value: ModuleAccessContextValue;
  children: React.ReactNode;
}) {
  return (
    <ModuleAccessContext.Provider value={value}>
      {children}
    </ModuleAccessContext.Provider>
  );
}

export function useModuleAccess(): ModuleAccessContextValue {
  return useContext(ModuleAccessContext);
}

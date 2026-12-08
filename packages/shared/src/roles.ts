export enum UserRole {
  CRM_ADMIN = 'CRM_ADMIN',
  SALES_MANAGER = 'SALES_MANAGER',
  SALES_REP = 'SALES_REP',
  MARKETING_USER = 'MARKETING_USER',
  SUPPORT_USER = 'SUPPORT_USER',
}

export type Permission =
  | 'org:manage'
  | 'staff:manage'
  | 'pipeline:manage'
  | 'automation:manage'
  | 'integration:manage'
  | 'audit:read'
  | 'jobs:manage'
  | 'ai:manage'
  | 'ai:use'
  | 'ai:approve'
  | 'lead:create'
  | 'lead:read'
  | 'lead:read_all'
  | 'lead:update'
  | 'lead:assign'
  | 'lead:convert'
  | 'lead:import'
  | 'contact:read'
  | 'contact:write'
  | 'company:read'
  | 'company:write'
  | 'opportunity:read'
  | 'opportunity:read_all'
  | 'opportunity:write'
  | 'opportunity:assign'
  | 'opportunity:collaborate'
  | 'quotation:read'
  | 'quotation:write'
  | 'payment:request'
  | 'payment:read'
  | 'campaign:read'
  | 'campaign:write'
  | 'support:read'
  | 'support:write'
  | 'task:read'
  | 'task:write'
  | 'onboarding:read'
  | 'onboarding:write'
  | 'reports:read'
  | 'reports:export';

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  [UserRole.CRM_ADMIN]: [
    'org:manage',
    'staff:manage',
    'pipeline:manage',
    'automation:manage',
    'integration:manage',
    'audit:read',
    'jobs:manage',
    'ai:manage',
    'ai:use',
    'ai:approve',
    'lead:create',
    'lead:read',
    'lead:read_all',
    'lead:update',
    'lead:assign',
    'lead:convert',
    'lead:import',
    'contact:read',
    'contact:write',
    'company:read',
    'company:write',
    'opportunity:read',
    'opportunity:read_all',
    'opportunity:write',
    'opportunity:assign',
    'opportunity:collaborate',
    'quotation:read',
    'quotation:write',
    'payment:request',
    'payment:read',
    'campaign:read',
    'campaign:write',
    'support:read',
    'support:write',
    'task:read',
    'task:write',
    'onboarding:read',
    'onboarding:write',
    'reports:read',
    'reports:export',
  ],
  [UserRole.SALES_MANAGER]: [
    'ai:use',
    'ai:approve',
    'lead:read',
    'lead:read_all',
    'lead:assign',
    'contact:read',
    'company:read',
    'opportunity:read',
    'opportunity:read_all',
    'opportunity:assign',
    'opportunity:collaborate',
    'quotation:read',
    'payment:read',
    'task:read',
    'task:write',
    'reports:read',
    'reports:export',
  ],
  [UserRole.SALES_REP]: [
    'ai:use',
    'ai:approve',
    'lead:read',
    'lead:update',
    'lead:convert',
    'contact:read',
    'contact:write',
    'company:read',
    'company:write',
    'opportunity:read',
    'opportunity:write',
    'opportunity:collaborate',
    'quotation:read',
    'quotation:write',
    'payment:request',
    'payment:read',
    'task:read',
    'task:write',
    'reports:read',
  ],
  [UserRole.MARKETING_USER]: [
    'ai:use',
    'lead:create',
    'lead:read',
    'lead:read_all',
    'lead:update',
    'lead:import',
    'contact:read',
    'company:read',
    'campaign:read',
    'campaign:write',
    'reports:read',
    'reports:export',
  ],
  [UserRole.SUPPORT_USER]: [
    'ai:use',
    'contact:read',
    'company:read',
    'support:read',
    'support:write',
    'task:read',
    'task:write',
    'onboarding:read',
    'onboarding:write',
    'reports:read',
  ],
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  [UserRole.CRM_ADMIN]: 'CRM Administrator',
  [UserRole.SALES_MANAGER]: 'Sales Manager',
  [UserRole.SALES_REP]: 'Sales Representative',
  [UserRole.MARKETING_USER]: 'Marketing Executive',
  [UserRole.SUPPORT_USER]: 'Support Executive',
};

export function formatStatusLabel(value: string | null | undefined): string {
  if (!value) return '—';
  return value
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

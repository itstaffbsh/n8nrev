/**
 * Role-based access control. The single source of truth for "who may do what".
 * The server enforces these on every page and API call; the browser uses them only to hide
 * buttons a user can't use.
 */

export const ROLES = ['super_admin', 'admin', 'analyst', 'viewer'] as const
export type Role = (typeof ROLES)[number]

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  analyst: 'Analyst',
  viewer: 'Viewer',
}

export const PERMISSIONS = {
  'dashboard:view': 'View performance dashboards',
  'forecast:view': 'View forecasts',
  'forecast:edit': 'Generate and adjust forecasts, submit for review, comment',
  'forecast:approve': 'Approve, return and override forecasts',
  'users:view': 'View users',
  'users:manage': 'Create, edit, deactivate users and reset passwords',
  'audit:view': 'View the audit log',
  'integrations:view': 'View data sync status',
  'integrations:manage': 'Run data syncs and manage integrations',
} as const
export type Permission = keyof typeof PERMISSIONS

const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  super_admin: Object.keys(PERMISSIONS) as Permission[],
  admin: [
    'dashboard:view', 'forecast:view', 'forecast:edit', 'forecast:approve',
    'users:view', 'users:manage', 'audit:view', 'integrations:view',
  ],
  analyst: ['dashboard:view', 'forecast:view', 'forecast:edit'],
  viewer: ['dashboard:view', 'forecast:view'],
}

export function can(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission)
}

export function permissionsFor(role: Role): Permission[] {
  return [...ROLE_PERMISSIONS[role]]
}

/**
 * Which roles a user may assign or manage. Admins manage Analysts and Viewers only;
 * only a Super Admin can create or change Admins and Super Admins.
 */
export function manageableRoles(actorRole: Role): Role[] {
  if (actorRole === 'super_admin') return [...ROLES]
  if (actorRole === 'admin') return ['analyst', 'viewer']
  return []
}

export function canManageUser(actorRole: Role, targetRole: Role): boolean {
  return manageableRoles(actorRole).includes(targetRole)
}

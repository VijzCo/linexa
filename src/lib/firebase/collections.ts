/**
 * Firestore collection path helpers. All tenant-scoped collections use
 * a path-building function that takes the tenant ID.
 *
 * Always import from here — never hard-code Firestore paths elsewhere.
 */

export const COLLECTIONS = {
  // Top-level
  users: 'users',
  tenants: 'tenants',
  invitations: 'invitations',
  activityLogs: 'activityLogs',

  // Per-tenant subcollections
  factories: (tenantId: string) => `tenants/${tenantId}/factories`,
  departments: (tenantId: string) => `tenants/${tenantId}/departments`,
  productionLines: (tenantId: string) => `tenants/${tenantId}/productionLines`,
  machines: (tenantId: string) => `tenants/${tenantId}/machines`,
  motionLibrary: (tenantId: string) => `tenants/${tenantId}/motionLibrary`,
  libraryOperations: (tenantId: string) => `tenants/${tenantId}/libraryOperations`,
  seamTypes: (tenantId: string) => `tenants/${tenantId}/seamTypes`,
  seamVisibility: (tenantId: string) => `tenants/${tenantId}/seamVisibility`,
  buyers: (tenantId: string) => `tenants/${tenantId}/buyers`,
  styles: (tenantId: string) => `tenants/${tenantId}/styles`,
  operations: (tenantId: string) => `tenants/${tenantId}/operations`,
  operationBulletins: (tenantId: string) => `tenants/${tenantId}/operationBulletins`,
  lineBalances: (tenantId: string) => `tenants/${tenantId}/lineBalances`,
  settings: (tenantId: string) => `tenants/${tenantId}/settings`,
  chatRooms: (tenantId: string) => `tenants/${tenantId}/chatRooms`,
  chatMessages: (tenantId: string, roomId: string) =>
    `tenants/${tenantId}/chatRooms/${roomId}/messages`,

  // Thread consumption (new)
  threadSpools: (tenantId: string) => `tenants/${tenantId}/threadSpools`,
  obThreadSpecs: (tenantId: string, obId: string) =>
    `tenants/${tenantId}/operationBulletins/${obId}/threadSpecs`,

  // Production time study (new)
  productionSessions: (tenantId: string) =>
    `tenants/${tenantId}/productionSessions`,
  productionObservations: (tenantId: string, sessionId: string) =>
    `tenants/${tenantId}/productionSessions/${sessionId}/observations`,
};

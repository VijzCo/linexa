// =============================================================================
// FIRESTORE RULES PATCH — for Thread Consumption + Time Study modules
// =============================================================================
//
// Add the following match blocks INSIDE the per-tenant subcollection section
// (after the existing `operationBulletins` block, before the chat rules):

// Thread spools — settings-tier permission
match /threadSpools/{spoolId} {
  allow read: if belongsToTenant(tenantId) && isActive() && hasPermission('settings.read');
  allow write: if belongsToTenant(tenantId) && isActive() && hasPermission('settings.write');
}

// Thread specs — subcollection on operationBulletins
// Add this INSIDE the existing `operationBulletins` block, alongside the
// existing `operations` subcollection rule:
match /threadSpecs/{operationId} {
  allow read: if belongsToTenant(tenantId) && isActive() && hasPermission('ob.read');
  allow write: if belongsToTenant(tenantId) && isActive() && hasPermission('ob.write');
}

// Production sessions
match /productionSessions/{sessionId} {
  allow read: if belongsToTenant(tenantId) && isActive() && hasPermission('reports.read');
  allow create: if belongsToTenant(tenantId) && isActive() &&
    (hasPermission('smv.write') || hasPermission('reports.export'));
  allow update: if belongsToTenant(tenantId) && isActive() &&
    (hasPermission('smv.write') || hasPermission('reports.export'));
  allow delete: if false;

  match /observations/{obsId} {
    allow read: if belongsToTenant(tenantId) && isActive() && hasPermission('reports.read');
    allow write: if belongsToTenant(tenantId) && isActive() &&
      (hasPermission('smv.write') || hasPermission('reports.export'));
  }
}

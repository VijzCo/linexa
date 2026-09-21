// =============================================================================
// SETTINGS PAGE PATCH — for src/app/(dashboard)/admin/settings/page.tsx
// =============================================================================
//
// Add this import alongside the other admin panel imports at the top:

import { ThreadSpoolsPanel } from '@/components/admin/thread-spools-panel';

// In the TABS array, add this entry (e.g. after machines):

{
  key: 'threadSpools',
  label: 'Thread Spools',
  icon: Scissors,        // add Scissors to the lucide import block
  permission: 'settings.read'
},

// Then in the render block where you switch by activeTab, add:

{activeTab === 'threadSpools' && <ThreadSpoolsPanel />}

// Also: TabKey union type needs 'threadSpools' added.

// =============================================================================
// SIDEBAR NAV PATCH — for src/components/layout/sidebar.tsx
// =============================================================================
//
// Add these entries to the PRIMARY_NAV array (in the order that makes sense
// for your layout — probably right after Line Balancing):

import { Scissors, Timer, BarChart3 } from 'lucide-react';

// In PRIMARY_NAV:
{
  href: '/thread-consumption',
  label: 'Thread Consumption',
  icon: Scissors,
  permission: 'costing.read',
},
{
  href: '/production/time-study',
  label: 'Time Study',
  icon: Timer,
  permission: 'reports.read',
},
{
  href: '/production/yamazumi',
  label: 'Yamazumi',
  icon: BarChart3, // already imported in sidebar
  permission: 'reports.read',
},

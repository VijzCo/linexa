'use client';

import { Sun, Moon, Monitor } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useTheme, type Theme } from '@/components/shared/theme-provider';
import { cn } from '@/lib/utils';

/**
 * Cycle: light → dark → system → light → ...
 * Icon shows the *current* setting (not the resolved one), so the user
 * knows whether they're on "system" or have explicitly picked dark.
 */
const ORDER: Theme[] = ['light', 'dark', 'system'];

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();

  const cycle = () => {
    const idx = ORDER.indexOf(theme);
    const next = ORDER[(idx + 1) % ORDER.length]!;
    setTheme(next);
  };

  const label =
    theme === 'light' ? 'Light mode' : theme === 'dark' ? 'Dark mode' : 'System theme';
  const Icon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={cycle}
      aria-label={`Theme: ${label} (click to change)`}
      title={label}
    >
      <Icon className={cn('h-4 w-4 transition-transform')} />
    </Button>
  );
}

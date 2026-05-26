'use client';

import { useEffect, useMemo, useState } from 'react';
import { calculateSmvFromMachine } from '@/lib/ie-engine';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { SaveToLibraryButton } from '@/components/smv/save-to-library';
import { MACHINE_TYPES, type MachineType } from '@/types';
import { fmtNumber, cn } from '@/lib/utils';

/**
 * Default RPM presets for common machine types.
 * IE managers can override per-machine in the Settings → Machines page (Phase 2).
 */
const MACHINE_RPM_DEFAULTS: Partial<Record<MachineType, number>> = {
  SNLS: 4500,
  DNLS: 4500,
  OL_3T: 6500,
  OL_4T: 7000,
  OL_5T: 7000,
  FOA: 6000,
  BARTACK: 2500,
  BUTTONHOLE: 4200,
  BUTTON_ATTACH: 1500,
  KANSAI: 5500,
  BLIND_HEM: 2500,
  FEED_OF_ARM: 3500,
  POCKET_WELT: 3000,
};

/** Display labels for the dropdown */
const MACHINE_LABELS: Record<MachineType, string> = {
  SNLS: 'SNLS — Single Needle Lockstitch',
  DNLS: 'DNLS — Double Needle Lockstitch',
  OL_3T: 'OL 3T — 3-thread Overlock',
  OL_4T: 'OL 4T — 4-thread Overlock',
  OL_5T: 'OL 5T — 5-thread Overlock',
  FOA: 'FOA — Flatlock / Coverstitch',
  BARTACK: 'Bartack',
  BUTTONHOLE: 'Buttonhole',
  BUTTON_ATTACH: 'Button Attach',
  KANSAI: 'Kansai (Multi-needle chainstitch)',
  BLIND_HEM: 'Blind Hem',
  FEED_OF_ARM: 'Feed of Arm',
  POCKET_WELT: 'Pocket Welt',
  PRESS: 'Press',
  IRON: 'Iron',
  CUTTING_STRAIGHT: 'Cutting — Straight Knife',
  CUTTING_BAND: 'Cutting — Band Knife',
  FUSING: 'Fusing',
  MANUAL: 'Manual / Helper',
  OTHER: 'Other',
};

type StitchUnit = 'cm' | 'inch';

/** 1 inch = 2.54 cm */
const CM_PER_INCH = 2.54;

export function MachineCalculator() {
  const [machineType, setMachineType] = useState<MachineType>('SNLS');
  // Internal source of truth for stitch density is always per-cm.
  // The UI displays it in whichever unit the user picked.
  const [stitchesPerCm, setStitchesPerCm] = useState('4');
  const [seamLengthCm, setSeamLengthCm] = useState('25');
  const [stitchUnit, setStitchUnit] = useState<StitchUnit>('cm');
  const [timeUnit, setTimeUnit] = useState<'min' | 'sec'>('min');
  const [machineRpm, setMachineRpm] = useState('4500');
  const [utilization, setUtilization] = useState('60');
  const [handling, setHandling] = useState('0.10');
  const [allowance, setAllowance] = useState('18');
  // Tracks whether the user has manually edited the RPM. If they have,
  // we don't overwrite it when they change the machine type.
  const [rpmDirty, setRpmDirty] = useState(false);

  // Display value for the stitch density field, converted from the cm-normalized source.
  // 1 inch contains 2.54 cm of seam, so SPI = SPCM × 2.54 (more stitches per inch than per cm)
  const stitchDensityDisplay = useMemo(() => {
    const spcm = parseFloat(stitchesPerCm);
    if (Number.isNaN(spcm)) return stitchesPerCm;
    return stitchUnit === 'cm' ? stitchesPerCm : (spcm * CM_PER_INCH).toFixed(2);
  }, [stitchesPerCm, stitchUnit]);

  const handleStitchDensityChange = (display: string) => {
    if (stitchUnit === 'cm') {
      setStitchesPerCm(display);
    } else {
      const spi = parseFloat(display);
      if (Number.isNaN(spi)) {
        setStitchesPerCm(display);
      } else {
        setStitchesPerCm(String(spi / CM_PER_INCH));
      }
    }
  };

  // When machine type changes, auto-populate RPM (unless user has overridden it)
  useEffect(() => {
    if (rpmDirty) return;
    const preset = MACHINE_RPM_DEFAULTS[machineType];
    if (preset) setMachineRpm(String(preset));
  }, [machineType, rpmDirty]);

  const result = useMemo(() => {
    try {
      return calculateSmvFromMachine({
        stitchesPerCm: parseFloat(stitchesPerCm) || 0,
        seamLengthCm: parseFloat(seamLengthCm) || 0,
        machineRpm: parseFloat(machineRpm) || 0,
        machineUtilization: (parseFloat(utilization) || 0) / 100,
        handlingTimeMinutes: parseFloat(handling) || 0,
        allowancePct: (parseFloat(allowance) || 0) / 100,
      });
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Calculation error' } as const;
    }
  }, [stitchesPerCm, seamLengthCm, machineRpm, utilization, handling, allowance]);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        {/* Machine type dropdown spans full width */}
        <div className="space-y-1.5">
          <Label htmlFor="machineType">Machine type</Label>
          <Select
            id="machineType"
            value={machineType}
            onChange={(e) => setMachineType(e.target.value as MachineType)}
          >
            {MACHINE_TYPES.map((m) => (
              <option key={m} value={m}>
                {MACHINE_LABELS[m]}
              </option>
            ))}
          </Select>
          <p className="text-xs text-muted-foreground">
            Selecting a machine type pre-fills the RPM with industry standard values.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs">Stitch density</Label>
              <div className="inline-flex rounded border bg-background p-0.5 text-[10px]">
                <button
                  type="button"
                  onClick={() => setStitchUnit('cm')}
                  className={cn(
                    'rounded px-2 py-0.5 font-medium transition-colors',
                    stitchUnit === 'cm'
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  per cm
                </button>
                <button
                  type="button"
                  onClick={() => setStitchUnit('inch')}
                  className={cn(
                    'rounded px-2 py-0.5 font-medium transition-colors',
                    stitchUnit === 'inch'
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  SPI
                </button>
              </div>
            </div>
            <Input
              type="number"
              step="0.5"
              value={stitchDensityDisplay}
              onChange={(e) => handleStitchDensityChange(e.target.value)}
              className="tabular-nums"
            />
            <p className="text-xs text-muted-foreground">
              {stitchUnit === 'cm' ? 'Lockstitch typical: 3-5' : 'Lockstitch typical: 8-13 SPI'}
            </p>
          </div>
          <NumField
            label="Seam length (cm)"
            value={seamLengthCm}
            onChange={setSeamLengthCm}
            step="1"
          />
          <NumField
            label="Machine RPM"
            value={machineRpm}
            onChange={(v) => {
              setMachineRpm(v);
              setRpmDirty(true);
            }}
            step="100"
            hint="Auto-filled from machine type"
          />
          <NumField
            label="Machine utilization (%)"
            value={utilization}
            onChange={setUtilization}
            step="1"
            min="1"
            max="100"
            hint="Real-world: 50-70%"
          />
          <NumField
            label="Handling time (min)"
            value={handling}
            onChange={setHandling}
            step="0.01"
            hint="Pick up, position, set aside"
          />
          <NumField
            label="Allowance (%)"
            value={allowance}
            onChange={setAllowance}
            step="0.5"
          />
        </div>
      </div>

      <div className="rounded-lg border bg-muted/40 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Calculated SMV
          </div>
          {result && !('error' in result) && (
            <div className="inline-flex rounded border bg-background p-0.5 text-[10px]">
              <button
                type="button"
                onClick={() => setTimeUnit('min')}
                className={cn(
                  'rounded px-2 py-0.5 font-medium transition-colors',
                  timeUnit === 'min'
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                min
              </button>
              <button
                type="button"
                onClick={() => setTimeUnit('sec')}
                className={cn(
                  'rounded px-2 py-0.5 font-medium transition-colors',
                  timeUnit === 'sec'
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                sec
              </button>
            </div>
          )}
        </div>
        {result && 'error' in result ? (
          <div className="mt-3 text-sm text-destructive">{result.error}</div>
        ) : result ? (
          <>
            <div className="mt-2 font-display text-4xl font-bold tabular-nums">
              {timeUnit === 'min'
                ? fmtNumber(result.smv, 4)
                : fmtNumber(result.smv * 60, 3)}
            </div>
            <div className="text-sm text-muted-foreground">
              {timeUnit === 'min' ? 'minutes per piece' : 'seconds per piece'}
            </div>

            <dl className="mt-6 space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Machine</dt>
                <dd className="font-medium font-mono text-xs">{machineType}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Total stitches</dt>
                <dd className="font-medium tabular-nums">{fmtNumber(result.totalStitches, 0)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Effective RPM</dt>
                <dd className="font-medium tabular-nums">{fmtNumber(result.effectiveRpm, 0)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Sewing time</dt>
                <dd className="font-medium tabular-nums">
                  {fmtTime(result.sewingTimeMinutes, timeUnit)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Handling time</dt>
                <dd className="font-medium tabular-nums">
                  {fmtTime(result.handlingTimeMinutes, timeUnit)}
                </dd>
              </div>
              <div className="flex justify-between border-t pt-2">
                <dt className="text-muted-foreground">Basic time</dt>
                <dd className="font-medium tabular-nums">
                  {fmtTime(result.basicTimeMinutes, timeUnit)}
                </dd>
              </div>
            </dl>

            <div className="mt-6 border-t pt-4">
              <SaveToLibraryButton
                defaults={{
                  smv: result.smv,
                  smvMethod: 'imported',
                  machineType,
                  section: 'sewing',
                  stitchesPerCm: parseFloat(stitchesPerCm) || undefined,
                }}
                accentTrigger
              />
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}

function NumField({
  label,
  value,
  onChange,
  hint,
  ...rest
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'>) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      <Input
        type="number"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="tabular-nums"
        {...rest}
      />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/**
 * Format a time value (stored as minutes internally) in either minutes or seconds.
 * Minutes show 4 decimals; seconds show 2 — enough precision for IE work.
 */
function fmtTime(minutes: number, unit: 'min' | 'sec'): string {
  if (unit === 'sec') {
    return `${fmtNumber(minutes * 60, 2)} sec`;
  }
  return `${fmtNumber(minutes, 4)} min`;
}

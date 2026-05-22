'use client';

import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, orderBy } from 'firebase/firestore';
import { useAuthStore } from '@/lib/stores/auth-store';
import { firestore } from '@/lib/firebase/client';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { Select } from '@/components/ui/select';
import type { Style } from '@/types';

interface StylePickerProps {
  value: string;
  onChange: (styleId: string, style: Style | null) => void;
  disabled?: boolean;
  required?: boolean;
}

export function StylePicker({ value, onChange, disabled, required }: StylePickerProps) {
  const tenant = useAuthStore((s) => s.tenant);
  const [styles, setStyles] = useState<Style[]>([]);

  useEffect(() => {
    if (!tenant) return;
    const q = query(
      collection(firestore(), COLLECTIONS.styles(tenant.id)),
      orderBy('styleNumber', 'asc')
    );
    const unsub = onSnapshot(q, (snap) => {
      setStyles(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as Style))
          .filter((s) => !s.deletedAt)
      );
    });
    return () => unsub();
  }, [tenant]);

  return (
    <Select
      value={value}
      disabled={disabled}
      onChange={(e) => {
        const id = e.target.value;
        const picked = styles.find((s) => s.id === id) ?? null;
        onChange(id, picked);
      }}
    >
      <option value="">{required ? '— Select a style —' : '— No style —'}</option>
      {styles.map((s) => (
        <option key={s.id} value={s.id}>
          {s.styleNumber} — {s.description.slice(0, 50)}
          {s.description.length > 50 ? '…' : ''}
        </option>
      ))}
    </Select>
  );
}

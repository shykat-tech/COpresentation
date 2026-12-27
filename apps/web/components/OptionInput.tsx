'use client';

import { useId, type InputHTMLAttributes } from 'react';
import type { OptionKind } from '@pm-deck/shared';
import { useOptions } from '@/lib/options';

/** A text field that offers the values used before (`kind`); a new one is remembered by the API when the form is saved. */
export function OptionInput({ kind, ...props }: { kind: OptionKind } & Omit<InputHTMLAttributes<HTMLInputElement>, 'list'>) {
  const id = useId();
  const options = useOptions()[kind];
  return (
    <>
      <input className="field" maxLength={80} {...props} list={id} />
      <datalist id={id}>
        {options.map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>
    </>
  );
}

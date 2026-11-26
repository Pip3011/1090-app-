import React, { useEffect, useState } from 'react';

export interface NumericInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: number | undefined | null;
  onChangeValue: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  fallback?: number;
  allowNegative?: boolean;
}

/**
 * Controlled numeric input that preserves raw user text while focused so
 * users can freely clear `"0"` or any existing value to empty `""`, type `"1"`
 * or decimals without cursor jumps or forced snapping, and commit/clamp cleanly on blur.
 */
export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  onChangeValue,
  min,
  max,
  step,
  integer = false,
  fallback,
  allowNegative,
  onFocus,
  onBlur,
  onKeyDown,
  disabled,
  ...rest
}) => {
  const formatProp = (v: number | undefined | null): string =>
    v !== undefined && v !== null && Number.isFinite(v) ? String(v) : '';

  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState<string>(() => formatProp(value));

  useEffect(() => {
    if (!isFocused) {
      setDraft(formatProp(value));
    }
  }, [value, isFocused]);

  const canBeNegative = allowNegative ?? (min !== undefined ? min < 0 : false);

  const clampValue = (num: number): number => {
    let next = integer ? Math.round(num) : num;
    if (min !== undefined && next < min) next = min;
    if (max !== undefined && next > max) next = max;
    return next;
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;

    // Allow clearing to empty or typing intermediate numeric prefixes
    const pattern = canBeNegative
      ? integer
        ? /^-?\d*$/
        : /^-?\d*\.?\d*$/
      : integer
      ? /^\d*$/
      : /^\d*\.?\d*$/;

    if (!pattern.test(raw)) return;

    setDraft(raw);

    if (raw === '' || raw === '-' || raw === '.' || raw === '-.') {
      return;
    }

    const parsed = integer ? parseInt(raw, 10) : parseFloat(raw);
    if (!Number.isFinite(parsed)) return;

    // Avoid firing incomplete trailing-zero decimal overwrites, but update live model
    onChangeValue(clampValue(parsed));
  };

  const commitDraft = () => {
    const trimmed = draft.trim();
    const parsed = integer ? parseInt(trimmed, 10) : parseFloat(trimmed);

    let committed: number;
    if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.' || !Number.isFinite(parsed)) {
      const defaultFallback =
        fallback !== undefined
          ? fallback
          : min !== undefined && min > 0
          ? min
          : 0;
      committed = clampValue(defaultFallback);
    } else {
      committed = clampValue(parsed);
    }

    onChangeValue(committed);
    setDraft(String(committed));
  };

  return (
    <input
      {...rest}
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      disabled={disabled}
      value={isFocused ? draft : formatProp(value)}
      onChange={handleChange}
      onFocus={(e) => {
        setIsFocused(true);
        setDraft(formatProp(value));
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setIsFocused(false);
        commitDraft();
        onBlur?.(e);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commitDraft();
          (e.currentTarget as HTMLInputElement).blur();
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const inc = step ?? (integer ? 1 : 0.1);
          const cur = Number.isFinite(parseFloat(draft))
            ? parseFloat(draft)
            : value ?? min ?? 0;
          const next = clampValue(
            Number((cur + (e.key === 'ArrowUp' ? inc : -inc)).toFixed(6))
          );
          setDraft(String(next));
          onChangeValue(next);
        }
        onKeyDown?.(e);
      }}
    />
  );
};

'use client';
import { useState } from 'react';
import { Button } from './button';

/** Copies text to the clipboard and confirms for two seconds. */
export function CopyButton({
  text,
  label,
  copiedLabel,
  variant = 'secondary',
  size = 'sm',
  onCopied,
}: {
  text: string;
  label: string;
  copiedLabel: string;
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'sm' | 'md';
  onCopied?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant={variant}
      size={size}
      onClick={async () => {
        await navigator.clipboard.writeText(text).catch(() => {});
        setCopied(true);
        onCopied?.();
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? `✓ ${copiedLabel}` : label}
    </Button>
  );
}

import type { AnchorHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary';
type Size = 'md' | 'sm';

const base =
  'inline-flex items-center justify-center gap-2 rounded-full border font-medium no-underline transition-[background,border-color,transform,box-shadow] duration-200';
const variants: Record<Variant, string> = {
  primary:
    'border-transparent bg-ink text-bg hover:-translate-y-px hover:bg-acc-strong hover:text-on-acc',
  secondary: 'border-line bg-transparent text-ink hover:border-ink2 hover:bg-card',
};
const sizes: Record<Size, string> = {
  md: 'min-h-12 px-[22px] text-[15px]',
  sm: 'min-h-11 px-[18px] text-sm',
};

/** Shared button look, also used by the (form) submit button. Disabled buttons get no hover. */
export const buttonClasses = (variant: Variant = 'primary', size: Size = 'md'): string =>
  `${base} ${variants[variant]} ${sizes[size]} disabled:pointer-events-none disabled:opacity-60`;

/** Every CTA on the site is a link (to a section or page), so the primitive is an anchor. */
export function ButtonLink({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  variant?: Variant;
  size?: Size;
  children: ReactNode;
}) {
  return (
    <a className={`${buttonClasses(variant, size)} ${className}`} {...props}>
      {children}
    </a>
  );
}

import { type ButtonHTMLAttributes } from 'react';

import { cn } from '@/common/utils';

const base =
  'inline-flex shrink-0 items-center justify-center border-0 font-semibold no-underline disabled:opacity-45';

const variants = {
  primary: 'bg-accent text-white',
  secondary: 'bg-chip text-ink-soft',
  danger: 'bg-negative text-white',
  surface: 'bg-surface text-ink-soft',
  text: 'bg-transparent text-accent',
} as const;

const sizes = {
  lg: 'h-14 rounded-2xl px-5 text-[17px]',
  md: 'h-[52px] rounded-2xl px-5 text-[17px]',
  sm: 'h-11 rounded-xl px-[18px] text-[15px]',
} as const;

/** 링크에도 같은 모양을 쓸 수 있게 클래스만 따로 내준다. */
export function buttonClass({
  variant = 'primary',
  size = 'lg',
  block = false,
  className,
}: Button.Style = {}) {
  return cn(
    base,
    variants[variant],
    sizes[size],
    variant === 'primary' && size !== 'sm' && 'shadow-cta',
    variant === 'text' && 'h-11 px-0 text-[15px]',
    block && 'flex w-full',
    className,
  );
}

export function Button({ variant, size, block, className, type, ...props }: Button.Props) {
  return (
    <button
      type={type ?? 'button'}
      className={buttonClass({ variant, size, block, className })}
      {...props}
    />
  );
}

export namespace Button {
  export type Style = {
    variant?: keyof typeof variants;
    size?: keyof typeof sizes;
    block?: boolean;
    className?: string;
  };
  export type Props = ButtonHTMLAttributes<HTMLButtonElement> & Style;
}

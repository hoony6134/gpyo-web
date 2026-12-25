import { type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react';

import { cn } from '@/common/utils';

const field =
  'bg-bg text-ink box-border w-full rounded-[14px] border-0 px-4 text-[15px] leading-[22px] disabled:opacity-60';

export function TextField({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(field, 'h-12', className)} {...props} />;
}

export function TextArea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(field, 'resize-none py-3.5', className)} {...props} />;
}

import { HugeiconsIcon, type HugeiconsIconProps } from '@hugeicons/react';
import type { ComponentProps, ReactNode } from 'react';
import { cx } from './cx.ts';

type Props = Omit<ComponentProps<'div'>, 'title'> & {
  title: ReactNode;
  icon: HugeiconsIconProps['icon'];
  tone?: 'info' | 'success' | 'warning' | 'danger';
};

export function AttentionCard({ title, icon, tone = 'info', className, children, ...props }: Props) {
  return (
    <div {...props} className={cx('card-shell', className)} data-card-treatment="attention" data-card-tone={tone}>
      <div className="card-banner">
        <HugeiconsIcon icon={icon} aria-hidden size={16} className="shrink-0" />
        {title}
      </div>
      <div className="card-inset min-w-0 px-3.5 py-3">{children}</div>
    </div>
  );
}

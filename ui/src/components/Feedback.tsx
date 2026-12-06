import type { ReactNode } from 'react';
import { WarningIcon } from './Icons';

export function ErrorBanner({
  title = 'Something went wrong',
  message,
  action,
}: {
  title?: string;
  message: string;
  action?: ReactNode;
}) {
  return (
    <div className="error-banner" role="alert">
      <WarningIcon className="error-banner__icon" />
      <div className="error-banner__body">
        <strong>{title}</strong>
        <p>{message}</p>
      </div>
      {action ? <div className="error-banner__action">{action}</div> : null}
    </div>
  );
}

export function SkeletonLines({ count = 3 }: { count?: number }) {
  return (
    <div className="skeleton" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <span key={index} style={{ width: `${92 - index * 14}%` }} />
      ))}
    </div>
  );
}

export function EmptyNote({
  icon,
  title,
  children,
}: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-note">
      {icon ? <div className="empty-note__icon">{icon}</div> : null}
      <div>
        <h4>{title}</h4>
        {children ? <div className="empty-note__body">{children}</div> : null}
      </div>
    </div>
  );
}

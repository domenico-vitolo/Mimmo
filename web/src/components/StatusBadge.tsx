import { CircleX, Clock, TriangleAlert } from 'lucide-react';
import type { ItemStatus } from '@mimmo/shared/types/item';
import './StatusBadge.css';

/** Status = icon + label, never colour only (MASTER §1). Ready items show nothing. */
export function StatusBadge({ status }: { status: ItemStatus }) {
  switch (status) {
    case 'processing':
      return (
        <span className="badge badge-proc">
          <span className="spinner" aria-hidden="true" />
          Processing…
        </span>
      );
    case 'needs_content':
      return (
        <span className="badge badge-warn">
          <TriangleAlert aria-hidden="true" className="badge-icon" />
          Needs content
        </span>
      );
    case 'queued':
      return (
        <span className="badge badge-warn">
          <Clock aria-hidden="true" className="badge-icon" />
          Queued
        </span>
      );
    case 'failed':
      return (
        <span className="badge badge-danger">
          <CircleX aria-hidden="true" className="badge-icon" />
          Failed
        </span>
      );
    default:
      return null;
  }
}

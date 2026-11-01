'use client';

import { useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { Star } from 'lucide-react';
import type { ProviderReviewCategory, ProviderReviewSubject } from '@/domain/provider-reviews';
import styles from './provider-reviews.module.css';

const ReviewDialog = dynamic(() => import('./provider-review-dialog'), { ssr: false });

export function ProviderActions({ children }: { children: ReactNode }) {
  return <div className={styles.actions}>{children}</div>;
}

export function ProviderDetails({ children }: { children: ReactNode }) {
  return <details className={styles.details}><summary>Service details</summary>{children}</details>;
}

/** Reviews and Google's SDK are requested only after a visitor opens this control. */
export function ProviderReviewsButton({ provider, category }: { provider: ProviderReviewSubject; category: ProviderReviewCategory }) {
  const [open, setOpen] = useState(false);
  return <><button className={styles.reviewButton} type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`Read reviews for ${provider.name}`}><Star size={13}/>Reviews</button>
    {open && <ReviewDialog provider={provider} category={category} onClose={() => setOpen(false)}/>}</>;
}

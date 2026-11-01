'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { APILoadingStatus, useApiLoadingStatus, useMapsLibrary } from '@vis.gl/react-google-maps';
import { mountPlaceReviews, type ReviewWidgetState } from '@/lib/google-place-reviews';
import { providerReviewQuery, providerReviewSearchUrl, type ProviderReviewCategory, type ProviderReviewSubject } from '@/domain/provider-reviews';
import { GoogleMapsProvider } from './google-maps-provider';

function ProviderReviewWidget({ query, retry, loaderFailed, onRetry }: { query: string; retry: number; loaderFailed: boolean; onRetry: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const library = useMapsLibrary('places');
  const apiStatus = useApiLoadingStatus();
  const [state, setState] = useState<ReviewWidgetState>({ phase: 'search', status: 'loading' });
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (library) return;
    const timeout = window.setTimeout(() => setSlow(true), 20_000);
    return () => window.clearTimeout(timeout);
  }, [library, retry]);
  useEffect(() => {
    if (!library || !host.current) return;
    return mountPlaceReviews({ host: host.current, library, query, onState: setState });
  }, [library, query, retry]);
  const failed = loaderFailed || apiStatus === APILoadingStatus.FAILED || apiStatus === APILoadingStatus.AUTH_FAILURE || state.status === 'error';
  const timedOut = !library && slow || state.status === 'timeout';
  const empty = state.status === 'empty';
  return <>
    {state.phase === 'search' && !failed && !timedOut && !empty && <p className="apartment-review-match-help">Choose the business with the correct name and location to read its reviews.</p>}
    {!failed && !timedOut && state.status === 'loading' && <p role="status" className="apartment-review-status">{state.phase === 'search' ? 'Finding the Google listing…' : 'Loading Google reviews…'}</p>}
    {(failed || timedOut || empty) && <div role="status" className="apartment-review-status"><strong>{failed ? 'Google reviews could not load.' : timedOut ? 'Google is taking longer than expected.' : 'No matching Google listing was returned.'}</strong>
      <p>Try again, or search for the company on Google Maps below. Some online providers do not have a public business listing.</p><button type="button" className="button button-outline" onClick={onRetry}>Try again</button></div>}
    <div ref={host} className="apartment-review-widget" translate="no" hidden={failed || timedOut || empty}/>
    {state.status === 'ready' && state.phase === 'details' && <p className="apartment-review-note">Reviews are supplied by Google. Google may show a selection of reviews; open the full listing below for more.</p>}
  </>;
}

export default function ProviderReviewDialog({ provider, category, onClose }: { provider: ProviderReviewSubject; category: ProviderReviewCategory; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const description = useId();
  const [retry, setRetry] = useState(0);
  const [loaderFailed, setLoaderFailed] = useState(false);
  const onError = useCallback(() => setLoaderFailed(true), []);
  const configured = process.env.NEXT_PUBLIC_GOOGLE_REVIEWS_ENABLED === 'true' && !!process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim();
  const query = providerReviewQuery(provider, category);
  useEffect(() => {
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); if (trigger?.isConnected) trigger.focus(); };
  }, []);
  return createPortal(<dialog ref={dialog} className="apartment-review-dialog" aria-labelledby={heading} aria-describedby={description} onCancel={event => { event.preventDefault(); onClose(); }}>
    <header><div><p className="eyebrow">RATINGS & REVIEWS</p><h2 id={heading} translate="no">{provider.name}</h2>{provider.address && <p translate="no">{provider.address}</p>}</div><button type="button" autoFocus className="discovery-close" aria-label="Close reviews" onClick={onClose}><X size={21}/></button></header>
    <div className="apartment-review-body"><p id={description} className="apartment-review-match-help">Customer reviews describe the selected business or branch. They do not guarantee the quality, price or availability of a particular plan.</p>
      {configured ? <GoogleMapsProvider onError={onError}><ProviderReviewWidget key={retry} query={query} retry={retry} loaderFailed={loaderFailed} onRetry={() => { setLoaderFailed(false); setRetry(value => value + 1); }}/></GoogleMapsProvider>
        : <div role="status" className="apartment-review-status"><strong>In-site Google reviews are not connected yet.</strong><p>Search for this company’s reviews on Google Maps below.</p></div>}
      <a className="apartment-review-external" href={providerReviewSearchUrl(provider, category)} target="_blank" rel="noopener noreferrer">Find listing & reviews on Google Maps ↗</a>
      <p className="apartment-review-note">Check the business name, website and location before relying on a review. CampusBridge does not copy, store or create customer ratings.</p>
      <a className="apartment-review-external" href={provider.url} target="_blank" rel="noopener noreferrer">Check the provider’s official website ↗</a>
    </div>
  </dialog>, document.body);
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { providerReviewQuery, providerReviewSearchUrl } from '../src/domain/provider-reviews.ts';
import { INTERNET_PROVIDERS, CAR_TRANSPORTERS } from '../src/data/service-options.ts';
import { ELECTRICITY_PROVIDERS } from '../src/data/local-options.ts';
import { CELLULAR_PROVIDERS } from '../src/data/cellular-options.ts';
import { RENTAL_OPTIONS } from '../src/data/transport-options.ts';

test('rental review searches preserve branch identity instead of silently selecting a national brand', () => {
  for (const provider of RENTAL_OPTIONS) {
    assert.equal(providerReviewQuery(provider, 'rental'), `${provider.name}, ${provider.address}`);
    const url = new URL(providerReviewSearchUrl(provider, 'rental'));
    assert.equal(url.hostname, 'www.google.com');
    assert.equal(url.pathname, '/maps/search/');
    assert.equal(url.searchParams.get('query'), `${provider.name}, ${provider.address}`);
    assert.equal(url.searchParams.has('query_place_id'), false);
  }
});

test('every service category opens an encoded company search without inventing ratings or listing IDs', () => {
  const categories = [[INTERNET_PROVIDERS, 'internet'], [ELECTRICITY_PROVIDERS, 'electricity'], [CELLULAR_PROVIDERS, 'cellular'], [CAR_TRANSPORTERS, 'shipping']] as const;
  for (const [providers, category] of categories) for (const provider of providers) {
    const url = new URL(providerReviewSearchUrl(provider, category));
    assert.ok(url.searchParams.get('query')?.startsWith(provider.name));
    assert.equal(url.searchParams.get('api'), '1');
    assert.equal(url.searchParams.has('query_place_id'), false);
    assert.ok(!providerReviewQuery(provider, category).includes('undefined'));
  }
});

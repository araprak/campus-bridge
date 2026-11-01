export type ProviderReviewCategory = 'internet' | 'electricity' | 'cellular' | 'rental' | 'shipping';
export type ProviderReviewSubject = { name: string; url: string; address?: string };

const categorySearch: Record<ProviderReviewCategory, string> = {
  internet: 'internet provider', electricity: 'electricity company', cellular: 'mobile phone service',
  rental: 'car rental', shipping: 'auto transport',
};

/** A search is not a verified listing. The visitor chooses the matching business. */
export function providerReviewQuery(subject: ProviderReviewSubject, category: ProviderReviewCategory) {
  return subject.address ? `${subject.name}, ${subject.address}` : `${subject.name} ${categorySearch[category]}`;
}

export function providerReviewSearchUrl(subject: ProviderReviewSubject, category: ProviderReviewCategory) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(providerReviewQuery(subject, category))}`;
}

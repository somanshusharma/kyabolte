/** Brand identity lives here. The server reads BRAND_NAME for link previews. */
export const brand = {
  name: 'KyaBolte',
  /** The wordmark is set in two tones: "Kya" + "Bolte". */
  wordmark: ['Kya', 'Bolte'] as const,
  tagline: 'See Where You Stand.',
  supporting: "Your opinion. Everyone else's. Discover the difference.",
  hero: 'Interesting questions. Real opinions. Discover what people across India think.',
  message: 'One question. Thousands of opinions. See where you stand.',
  lockup: 'KyaBolte — See Where You Stand.',
  disclaimer: 'Results show the opinions of KyaBolte users who voted, not all of India.',
};

export const siteHost = () => window.location.host;
export const pollUrl = (slug: string, shared = false) =>
  `${window.location.origin}/p/${slug}${shared ? '?ref=share' : ''}`;

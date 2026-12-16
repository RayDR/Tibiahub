// Canonical TH brand identity (BRAND_SYSTEM.md › Logo). Identical in every theme.
// The name is a proper noun and is never translated.
export const BRAND_NAME = 'TibiaHub';

export const BRAND_LOGO = {
  navLockup: { src: '/assets/brand/tibiahub-lockup-nav.svg', width: 265, height: 64 },
  mark: { src: '/assets/brand/tibiahub-mark.svg', width: 64, height: 64 },
  // Full logo (estandarte): rule and gem on top, banner hanging from them. Minimum 48 px tall; never in the navbar.
  banner: { src: '/assets/brand/tibiahub-banner.svg', width: 312, height: 399 },
} as const;

export const BRAND_SOCIAL_IMAGE = { path: '/assets/brand/tibiahub-social-1200x630.png', type: 'image/png', width: 1200, height: 630 } as const;

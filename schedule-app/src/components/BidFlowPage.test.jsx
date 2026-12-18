import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../lib/appControls.js', () => ({
  refreshControls: vi.fn(),
  useAppControls: () => ({
    status: 'fresh',
    source: 'network',
    checkedAt: '2026-12-16T10:00:00Z',
    publishedAt: '2026-12-16T09:00:00Z',
    payload: {
      bidflow: {
        enabled: true,
        cohort: 'PGP2 2026',
        term: 'Term 4',
        minCredits: 15,
        maxCredits: 21,
        courses: [],
      },
    },
  }),
}));

import BidFlowPage from './BidFlowPage.jsx';

describe('BidFlowPage', () => {
  it('renders a theme toggle button in the top navigation bar for light and dark themes', () => {
    const lightHtml = renderToStaticMarkup(createElement(BidFlowPage, {
      userId: 'u1',
      onBack: () => {},
      theme: 'light',
      onThemeChange: () => {},
    }));
    expect(lightHtml).toContain('bidflow-page-nav');
    expect(lightHtml).toContain('Back to Planner');
    expect(lightHtml).toContain('Dark mode');
    expect(lightHtml).toContain('aria-label="Switch to dark mode"');

    const darkHtml = renderToStaticMarkup(createElement(BidFlowPage, {
      userId: 'u1',
      onBack: () => {},
      theme: 'dark',
      onThemeChange: () => {},
    }));
    expect(darkHtml).toContain('Light mode');
    expect(darkHtml).toContain('aria-label="Switch to light mode"');
  });
});

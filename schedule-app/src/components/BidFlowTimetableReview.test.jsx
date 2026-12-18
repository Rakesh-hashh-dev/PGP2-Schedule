import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import BidFlowTimetableReview from './BidFlowTimetableReview.jsx';

describe('BidFlowTimetableReview', () => {
  it('renders collapsed by default with pick and unavailable status', () => {
    const html = renderToStaticMarkup(createElement(BidFlowTimetableReview, {
      review: {
        unavailable: true,
        rows: [
          {
            course: { id: 'c1', code: 'FIN1', name: 'Security Analysis', term: 'Term IV' },
            note: 'Timetable is unavailable for this catalog',
          },
        ],
        eligible: {},
        clashes: [],
        scheduledCodes: new Set(),
      },
      onSection: () => {},
      onApply: () => {},
    }));
    expect(html).toContain('data-collapsed="true"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('Review timetable picks');
    expect(html).toContain('1 pick');
    expect(html).toContain('Timetable unavailable');
    expect(html).toContain('hidden=""');
    expect(html).not.toContain('Add to setup');
  });

  it('shows ready count and action button when timetable picks are eligible', () => {
    const html = renderToStaticMarkup(createElement(BidFlowTimetableReview, {
      review: {
        unavailable: false,
        rows: [
          {
            course: { id: 'c1', code: 'FIN1', name: 'Security Analysis', term: 'Term V' },
            options: ['A', 'B'],
            section: 'A',
          },
        ],
        eligible: { FIN1: 'A' },
        clashes: [],
        scheduledCodes: new Set(['FIN1']),
      },
      onSection: () => {},
      onApply: () => {},
    }));
    expect(html).toContain('1 ready');
    expect(html).toContain('Add 1 to setup');
  });
});

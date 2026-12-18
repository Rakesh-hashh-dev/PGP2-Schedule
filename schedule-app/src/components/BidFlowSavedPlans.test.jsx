import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import BidFlowSavedPlans from './BidFlowSavedPlans.jsx';

const courseMap = {
  sapm: { code: 'SAPM', name: 'Security Analysis and Portfolio Management', area: 'F&A', credits: 3, term: 'Term 4' },
  fpwm: { code: 'FPWM', name: 'Financial Planning and Wealth Management', area: 'F&A', credits: 3, term: 'Term 4' },
};

describe('BidFlowSavedPlans', () => {
  it('renders empty state and save form with slot count', () => {
    const html = renderToStaticMarkup(createElement(BidFlowSavedPlans, {
      saved: [],
      plan: { primary: ['sapm'], backup: [] },
      courseMap,
      onSave: () => {},
      onLoad: () => {},
      onRename: () => {},
      onDelete: () => {},
      onUpdate: () => {},
    }));
    expect(html).toContain('0/5 saved');
    expect(html).toContain('Save current plan');
    expect(html).toContain('Save a named copy of your current plan to revisit it later.');
  });

  it('renders saved plan pills and compare section when two plans are saved', () => {
    const html = renderToStaticMarkup(createElement(BidFlowSavedPlans, {
      saved: [
        { id: 'p1', name: 'Finance Focus', plan: { primary: ['sapm'], backup: ['fpwm'] } },
        { id: 'p2', name: 'Balanced Track', plan: { primary: ['fpwm'], backup: [] } },
      ],
      plan: { primary: ['sapm'], backup: [] },
      courseMap,
      onSave: () => {},
      onLoad: () => {},
      onRename: () => {},
      onDelete: () => {},
      onUpdate: () => {},
    }));
    expect(html).toContain('2/5 saved');
    expect(html).toContain('Finance Focus');
    expect(html).toContain('1 primary');
    expect(html).toContain('1 backup');
    expect(html).toContain('3.0 cr');
    expect(html).toContain('Compare plans');
  });
});

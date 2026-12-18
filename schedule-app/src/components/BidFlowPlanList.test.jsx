import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import BidFlowPlanList from './BidFlowPlanList.jsx';

const courseMap = {
  sapm: { code: 'SAPM', name: 'Security Analysis and Portfolio Management', area: 'F&A', credits: 3, faculty: 'Prof. Soumya Guha Deb', facultyType: 'Internal', term: 'Term 4' },
  ai: { code: 'AI', name: 'Working with AI', area: 'STM', credits: 1.5, faculty: 'Dr. Preet Deep Singh', facultyType: 'Visiting', term: 'Term 4' },
};

describe('BidFlowPlanList', () => {
  it('renders ranked picks with credit totals, drag handles, and one-click move to backup', () => {
    const html = renderToStaticMarkup(createElement(BidFlowPlanList, {
      list: 'primary',
      title: 'Primary choices',
      ids: ['sapm', 'ai'],
      courseMap,
      onMove: () => {},
      onReorder: () => {},
      onMoveToList: () => {},
      onRemove: () => {},
      onBrowse: () => {},
    }));
    expect(html).toContain('Primary choices');
    expect(html).toContain('2 picks');
    expect(html).toContain('4.5 cr');
    expect(html).toContain('Drag to reorder SAPM · Term 4');
    expect(html).toContain('Move SAPM · Term 4 to backup');
    expect(html).toContain('Area <strong>F&amp;A</strong>');
    expect(html).toContain('Prof. Soumya Guha Deb');
    expect(html).toContain('Internal');
  });

  it('hides drag/up-down controls when a list has only one pick and shows empty state when empty', () => {
    const single = renderToStaticMarkup(createElement(BidFlowPlanList, {
      list: 'backup',
      title: 'Backup choices',
      ids: ['sapm'],
      courseMap,
      onMove: () => {},
      onReorder: () => {},
      onMoveToList: () => {},
      onRemove: () => {},
      onBrowse: () => {},
    }));
    expect(single).toContain('1 pick');
    expect(single).toContain('Move SAPM · Term 4 to primary');
    expect(single).not.toContain('Drag to reorder');

    const empty = renderToStaticMarkup(createElement(BidFlowPlanList, {
      list: 'backup',
      title: 'Backup choices',
      ids: [],
      courseMap,
      onMove: () => {},
      onReorder: () => {},
      onMoveToList: () => {},
      onRemove: () => {},
      onBrowse: () => {},
    }));
    expect(empty).toContain('No backup choices yet.');
    expect(empty).toContain('Browse electives');
  });
});

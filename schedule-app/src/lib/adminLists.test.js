import { describe, expect, it } from 'vitest';
import { putBack, syncQueue } from './adminLists.js';

const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(id => ({ id }));

describe('undoing a removal', () => {
  it('puts items back where they were', () => {
    expect(putBack([a, c], [a, b, c], [b])).toEqual([a, b, c]);
    expect(putBack([b], [a, b, c], [a, c])).toEqual([a, b, c]);
    expect(putBack(undefined, [a], [a])).toEqual([a]);
  });
  it('keeps what was added or edited since', () => {
    const edited = { id: 'c', text: 'new' };
    expect(putBack([a, edited, d], [a, b, c], [b])).toEqual([a, b, edited, d]);
  });
  it('does not add an item twice', () => { expect(putBack([a, b], [a, b], [b])).toEqual([a, b]); });
  it('works for items without an id', () => {
    const old = { title: 'Old link' };
    expect(putBack([a], [old, a], [old])).toEqual([old, a]);
  });
});

describe('catching up with the push queue', () => {
  it('drops a push the server has sent', () => { expect(syncQueue([a, b], [a, b], [b])).toEqual([b]); });
  it('keeps unpublished additions and removals', () => {
    expect(syncQueue([a, d], [a, b], [a, b])).toEqual([a, d]);
    expect(syncQueue([d], [a], [])).toEqual([d]);
  });
  it('adds a push another admin planned', () => { expect(syncQueue([a], [a], [a, c])).toEqual([a, c]); });
  it('copes with missing lists', () => { expect(syncQueue(undefined, undefined, undefined)).toEqual([]); });
});

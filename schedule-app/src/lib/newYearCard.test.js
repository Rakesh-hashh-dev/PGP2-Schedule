import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadNewYearCard, newYearFor } from './newYearCard.js';

// A canvas that accepts any paint call and records the words written on it.
function browserDoubles({ blobFailure = false, noContext = false } = {}) {
  const gradient = { addColorStop() {} };
  const painted = {
    createLinearGradient: () => gradient, createRadialGradient: () => gradient,
    measureText: text => ({ width: text.length * 20 }), fillText: vi.fn(), drawImage: vi.fn(),
  };
  const context = new Proxy(painted, { get: (target, key) => key in target ? target[key] : () => {}, set: () => true });
  const link = { click: vi.fn(), remove: vi.fn() };
  const canvas = { getContext: () => noContext ? null : context, toBlob: callback => callback(blobFailure ? null : new Blob(['png'], { type: 'image/png' })) };
  vi.stubGlobal('document', { createElement: tag => tag === 'canvas' ? canvas : link, body: { append: vi.fn() } });
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:offline-card'), revokeObjectURL: vi.fn() });
  vi.stubGlobal('setTimeout', callback => { callback(); return 0; });
  const words = () => painted.fillText.mock.calls.map(call => call[0]);
  return { link, words, canvas };
}
afterEach(() => vi.unstubAllGlobals());

describe('the year being welcomed', () => {
  it('is the coming year on 31 December and the current one on 1 January, in IST', () => {
    expect(newYearFor(new Date('2026-12-31T10:00:00+05:30'))).toBe(2027);
    expect(newYearFor(new Date('2027-01-01T00:05:00+05:30'))).toBe(2027);
    // Still 31 December in UTC, already 1 January in India.
    expect(newYearFor(new Date('2026-12-31T20:00:00Z'))).toBe(2027);
    expect(newYearFor(new Date('2027-12-31T12:00:00+05:30'))).toBe(2028);
  });
});

describe('local New Year card download', () => {
  it('writes the greeting, year and sender, then downloads a 1200px PNG', async () => {
    const { link, words, canvas } = browserDoubles();
    await downloadNewYearCard({ name: '  आशा   Rao ', year: 2027 });
    expect(words()).toEqual(expect.arrayContaining(['Happy New Year', '2027', 'From आशा Rao', 'Made with TermFlow']));
    expect([canvas.width, canvas.height]).toEqual([1200, 1200]);
    expect(link.download).toBe('termflow-new-year-2027.png');
    expect(link.click).toHaveBeenCalledOnce();
    expect(link.remove).toHaveBeenCalledOnce();
  });
  it('falls back safely for a missing name and trims a very long one to fit', async () => {
    const missing = browserDoubles();
    await downloadNewYearCard({ name: '   ', year: 2027 });
    expect(missing.words()).toContain('From A friend');
    const long = browserDoubles();
    await downloadNewYearCard({ name: 'Venkatanarasimharajuvaripeta'.repeat(5), year: 2027 });
    const sender = long.words().find(word => word.startsWith('From '));
    expect(sender.endsWith('…')).toBe(true);
    expect(sender.length * 20).toBeLessThanOrEqual(860);
  });
  it('never claims a download when the canvas cannot be used or exported', async () => {
    const broken = browserDoubles({ blobFailure: true });
    await expect(downloadNewYearCard({ year: 2027 })).rejects.toThrow('Could not create');
    expect(broken.link.click).not.toHaveBeenCalled();
    browserDoubles({ noContext: true });
    await expect(downloadNewYearCard({ year: 2027 })).rejects.toThrow('unavailable');
  });
});

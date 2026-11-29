import { describe, expect, it } from 'vitest';
import { bundleName, isBusy } from '../lib/autoUpdate.js';

describe('auto update', () => {
  it('reads the app bundle name from a page', () => {
    expect(bundleName('<script type="module" src="/assets/index-Cd_b-65.js"></script>')).toBe('/assets/index-Cd_b-65.js');
    expect(bundleName('<html>offline</html>')).toBeNull();
  });
  it('waits while the user is typing or a window is open', () => {
    const doc = document.implementation.createHTMLDocument('');
    doc.body.innerHTML = '<input type="text"><input type="checkbox" checked>';
    expect(isBusy(doc)).toBe(false);
    doc.querySelector('input').value = 'مكيف';
    expect(isBusy(doc)).toBe(true);
    doc.body.innerHTML = '<div role="dialog"></div>';
    expect(isBusy(doc)).toBe(true);
  });
});

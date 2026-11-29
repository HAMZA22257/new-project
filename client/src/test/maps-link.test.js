import { describe, expect, it } from 'vitest';
import { parseMapsLink } from '../lib/maps.js';

describe('parseMapsLink', () => {
  const spot = { lat: 24.713612, lng: 46.675296 };
  it('reads Google Maps links and plain coordinates', () => {
    for (const text of [
      'https://www.google.com/maps?q=24.713612,46.675296',
      'https://maps.google.com/?q=24.713612%2C46.675296',
      'https://www.google.com/maps/search/24.713612,+46.675296?entry=tts',
      'https://www.google.com/maps/place/Home/@24.9,46.9,17z/data=!3m1!4b1!3d24.713612!4d46.675296',
      'https://www.google.com/maps/@24.713612,46.675296,17z',
      '24.713612, 46.675296',
    ]) expect(parseMapsLink(text), text).toEqual(spot);
  });
  it('rejects short links, junk and places outside Saudi Arabia', () => {
    for (const text of ['https://maps.app.goo.gl/abc123', 'hello', '', '51.5, -0.12', '100%']) expect(parseMapsLink(text), text).toBeNull();
  });
});

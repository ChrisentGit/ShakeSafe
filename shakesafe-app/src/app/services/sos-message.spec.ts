import { buildSosMessage, mapsLinkFor } from './sos-message';

describe('buildSosMessage', () => {
  const now = new Date('2026-11-20T10:30:00+08:00');
  const fix = { lat: 14.5995, lng: 120.9842, accuracy: 12.4, timestamp: now.getTime() };

  it('includes the Google Maps link and accuracy', () => {
    const msg = buildSosMessage('Help!', fix, 'gps', now);
    expect(msg).toContain('Help! My location: https://maps.google.com/?q=14.599500%2C120.984200');
    expect(msg).toContain('(accuracy 12 m)');
    expect(msg).toContain('Sent from ShakeSafe at');
  });

  it('says the location is unavailable without a fix', () => {
    expect(buildSosMessage('Help!', null, 'none', now)).toContain('My location is unavailable.');
  });

  it('labels an old saved fix with its age', () => {
    const old = { ...fix, timestamp: now.getTime() - 30 * 60_000 };
    expect(buildSosMessage('Help!', old, 'saved', now)).toContain('My last known location (30 min old)');
  });

  it('encodes the maps query', () => {
    expect(mapsLinkFor({ lat: -1, lng: 2 })).toBe('https://maps.google.com/?q=-1.000000%2C2.000000');
  });
});

/*
 * Class topic: INTENTS (the text we hand to the SMS / Share intents).
 * Pure function so it can be unit tested.
 */
import { LocationFix, LocationSource } from './location.service';

export function mapsLinkFor(fix: Pick<LocationFix, 'lat' | 'lng'>): string {
  const q = `${fix.lat.toFixed(6)},${fix.lng.toFixed(6)}`;
  return `https://maps.google.com/?q=${encodeURIComponent(q)}`;
}

export function formatAge(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 1) return 'less than a minute';
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} h`;
  return `${Math.round(h / 24)} days`;
}

export function formatTime(date: Date): string {
  return date.toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * "{custom message} My location: https://maps.google.com/?q={lat},{lng}
 *  (accuracy {n} m). Sent from ShakeSafe at {time}."
 */
export function buildSosMessage(
  customMessage: string,
  fix: LocationFix | null,
  source: LocationSource,
  now: Date,
): string {
  const time = formatTime(now);
  if (!fix || source === 'none') {
    return `${customMessage} My location is unavailable. Sent from ShakeSafe at ${time}.`;
  }
  const label =
    source === 'saved'
      ? `My last known location (${formatAge(now.getTime() - fix.timestamp)} old)`
      : 'My location';
  return `${customMessage} ${label}: ${mapsLinkFor(fix)} (accuracy ${Math.round(fix.accuracy)} m). Sent from ShakeSafe at ${time}.`;
}

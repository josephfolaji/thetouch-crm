// Deep-link helpers for tel:, sms:, mailto:. Wrap Linking.canOpenURL so
// callers don't have to handle platform quirks themselves:
//   - tel: is unavailable on iPad (no phone app)
//   - mailto: returns false on devices with no mail app configured
//   - sms: body parameter is iOS-only — Android ignores it silently
//
// All helpers return a boolean: true if the OS handed off to an app,
// false if the user should see an inline error ("can't place calls
// from this device").

import * as Linking from 'expo-linking';
import { normalizePhone } from './phone';

async function openIfSupported(url: string): Promise<boolean> {
  const supported = await Linking.canOpenURL(url);
  if (!supported) return false;
  await Linking.openURL(url);
  return true;
}

export async function callPhone(phone: string): Promise<boolean> {
  const n = normalizePhone(phone);
  if (!n) return false;
  return openIfSupported(`tel:${n}`);
}

export async function smsPhone(phone: string, body?: string): Promise<boolean> {
  const n = normalizePhone(phone);
  if (!n) return false;
  // Body is silently dropped on Android — that's fine, the SMS app opens.
  const suffix = body ? `?body=${encodeURIComponent(body)}` : '';
  return openIfSupported(`sms:${n}${suffix}`);
}

export async function emailAddress(
  address: string,
  subject?: string,
  body?: string
): Promise<boolean> {
  const trimmed = address.trim();
  if (!trimmed) return false;
  const params: string[] = [];
  if (subject) params.push(`subject=${encodeURIComponent(subject)}`);
  if (body) params.push(`body=${encodeURIComponent(body)}`);
  const suffix = params.length ? `?${params.join('&')}` : '';
  return openIfSupported(`mailto:${trimmed}${suffix}`);
}

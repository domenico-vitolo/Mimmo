import { defineSecret } from 'firebase-functions/params';
import { realGemini, type Gemini } from './gemini';
import { fakeGemini } from './geminiFake';

export const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');

/** Real Gemini; the fake only in local emulators without a key (plan §3.3). */
export function gemini(): Gemini {
  const key = GEMINI_API_KEY.value();
  if (!key && process.env.FUNCTIONS_EMULATOR === 'true') return fakeGemini();
  return realGemini(key);
}

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { PAYMENT_DISABLED_MESSAGE } from '../../server/paypalDisabled.ts';

export default function handler(_req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(503).json({ error: PAYMENT_DISABLED_MESSAGE });
}

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handlePayPalCourseSubscriptionRequest } from '../../server/paypalCourseSubscriptions.ts';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const result = await handlePayPalCourseSubscriptionRequest({
    method: req.method,
    action: req.body?.action,
    body: req.body,
    authorization: req.headers.authorization,
    headers: new Headers(req.headers as Record<string, string>),
  });
  return res.status(result.status).json(result.body);
}

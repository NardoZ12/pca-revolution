import type { VercelRequest, VercelResponse } from '@vercel/node';
import { redeemStudentEnrollmentCode } from '../../server/studentEnrollment.ts';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const result = await redeemStudentEnrollmentCode({
    authorization: req.headers.authorization,
    body: req.body,
  });
  return res.status(result.status).json(result.body);
}

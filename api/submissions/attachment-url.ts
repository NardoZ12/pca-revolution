import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getStudentTaskAttachmentUrl } from '../../server/studentTaskAttachment.ts';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed.' });
  const result = await getStudentTaskAttachmentUrl({
    authorization: req.headers.authorization,
    submissionId: req.query.submissionId,
  });
  return res.status(result.status).json(result.body);
}

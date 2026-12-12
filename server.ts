import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { getLiveKitTokenResponse } from './server/livekitAccess.ts';
import { disabledPayPalHandler } from './server/paypalDisabled.ts';
import { handlePayPalCourseSubscriptionRequest } from './server/paypalCourseSubscriptions.ts';
import { handleTeacherApprovalRequest } from './server/teacherApproval.ts';
import { redeemStudentEnrollmentCode } from './server/studentEnrollment.ts';
import { getStudentTaskAttachmentUrl } from './server/studentTaskAttachment.ts';

dotenv.config({ path: ['.env.local', '.env'] });

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json());

app.post('/api/livekit/token', async (req, res) => {
  const result = await getLiveKitTokenResponse(req.headers.authorization, req.body);
  return res.status(result.status).json(result.body);
});

app.post('/api/paypal/course-subscription', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const result = await handlePayPalCourseSubscriptionRequest({
    method: req.method,
    action: req.body?.action,
    body: req.body,
    authorization: req.headers.authorization,
    headers: new Headers(req.headers as Record<string, string>),
  });
  return res.status(result.status).json(result.body);
});

app.post('/api/paypal/webhook', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const result = await handlePayPalCourseSubscriptionRequest({
    method: req.method,
    action: 'webhook',
    body: req.body,
    headers: new Headers(req.headers as Record<string, string>),
  });
  return res.status(result.status).json(result.body);
});

app.post('/api/admin/teacher-approval', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const result = await handleTeacherApprovalRequest({
    authorization: req.headers.authorization,
    body: req.body,
  });
  return res.status(result.status).json(result.body);
});

app.post('/api/student/redeem-code', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const result = await redeemStudentEnrollmentCode({
    authorization: req.headers.authorization,
    body: req.body,
  });
  return res.status(result.status).json(result.body);
});

app.get('/api/submissions/attachment-url', async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization');
  const result = await getStudentTaskAttachmentUrl({
    authorization: req.headers.authorization,
    submissionId: req.query.submissionId,
  });
  return res.status(result.status).json(result.body);
});

app.use('/api/paypal', disabledPayPalHandler);

// Start dev or production server
async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  const host = process.env.HOST || '0.0.0.0';
  app.listen(PORT, host, () => {
    console.log(`Punta Cana Academy Server running on http://${host}:${PORT}`);
  });
}

startServer();

import type { RequestHandler } from 'express';

export const PAYMENT_DISABLED_MESSAGE = 'Los pagos están temporalmente suspendidos.';

export const disabledPayPalHandler: RequestHandler = (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.status(503).json({
    error: PAYMENT_DISABLED_MESSAGE,
  });
};

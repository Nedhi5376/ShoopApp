import dotenv from 'dotenv';

dotenv.config();

// Development defaults are only allowed when NODE_ENV says so.
if (!['development', 'test'].includes(process.env.NODE_ENV ?? '')) {
  for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'ADMIN_API_KEY']) {
    const value = process.env[key];
    if (!value || value.startsWith('change-me')) {
      throw new Error(`Set a real ${key} before starting the server.`);
    }
  }
}

export const backendConfig = {
  port: Number(process.env.PORT ?? 4000),
  jwtAccessSecret:
    process.env.JWT_ACCESS_SECRET ?? 'dev-access-secret-digital-shop-book-2026',
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET ?? 'dev-refresh-secret-digital-shop-book-2026',
  adminApiKey: process.env.ADMIN_API_KEY ?? 'dsb-platform-admin-dev-key',
  defaultLicenseFee: Number(process.env.DEFAULT_LICENSE_FEE ?? 200),
  defaultCurrency: process.env.DEFAULT_CURRENCY ?? 'ETB',
  corsOrigins: (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  accessTokenExpiresIn: '15m' as const,
  refreshTokenExpiresIn: '30d' as const,
  smtp: {
    host: process.env.SMTP_HOST ?? '',
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER ?? '',
    pass: process.env.SMTP_PASS ?? '',
    from: process.env.SMTP_FROM ?? process.env.SMTP_USER ?? 'no-reply@digitalshopbook.et',
  },
  resendApiKey: process.env.RESEND_API_KEY ?? '',
};

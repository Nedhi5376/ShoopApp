import dotenv from 'dotenv';

dotenv.config();

export const backendConfig = {
  port: Number(process.env.PORT ?? 4000),
  jwtAccessSecret:
    process.env.JWT_ACCESS_SECRET ?? 'dev-access-secret-digital-shop-book-2026',
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET ?? 'dev-refresh-secret-digital-shop-book-2026',
  adminApiKey: process.env.ADMIN_API_KEY ?? 'dsb-platform-admin-dev-key',
  defaultLicenseFee: Number(process.env.DEFAULT_LICENSE_FEE ?? 200),
  defaultCurrency: process.env.DEFAULT_CURRENCY ?? 'ETB',
  accessTokenExpiresIn: '15m' as const,
  refreshTokenExpiresIn: '30d' as const,
};

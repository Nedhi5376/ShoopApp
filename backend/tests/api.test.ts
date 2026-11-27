import request from 'supertest';

import { createApp } from '../src/app';
import { backendConfig } from '../src/config';
import { InMemoryBackendStore } from '../src/repositories/inMemoryStore';

describe('Phase 5: Digital Shop Book SaaS API (Shop Owner + App Owner Admin)', () => {
  it('supports shop owner auth, tenant isolation, idempotent sync, and app-owner license code flow', async () => {
    const store = new InMemoryBackendStore();
    const app = createApp(store);

    // 1. Health check
    const health = await request(app).get('/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');

    // 2. Register Shop Owner A and Shop Owner B
    const regA = await request(app).post('/api/v1/auth/register').send({
      phone: '+251911000001',
      password: 'password123',
    });
    expect(regA.status).toBe(201);
    const tokenA = regA.body.accessToken as string;
    const refreshA = regA.body.refreshToken as string;

    const regB = await request(app).post('/api/v1/auth/register').send({
      phone: '+251911000002',
      password: 'password123',
    });
    expect(regB.status).toBe(201);
    const tokenB = regB.body.accessToken as string;

    // 3. Create Shop A (starts in 30-day free trial) and Shop B
    const createShopA = await request(app)
      .post('/api/v1/shops')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Baraka Store', ownerName: 'Ahmed', businessType: 'grocery' });
    expect(createShopA.status).toBe(201);
    expect(createShopA.body.license.status).toBe('trial');
    const shopAId = createShopA.body.shop.id as string;

    const createShopB = await request(app)
      .post('/api/v1/shops')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ name: 'Selam Mart', ownerName: 'Sara', businessType: 'grocery' });
    expect(createShopB.status).toBe(201);
    const shopBId = createShopB.body.shop.id as string;

    // 4. Tenant isolation: Shop Owner B cannot access Shop A
    const forbiddenRead = await request(app)
      .get(`/api/v1/shops/${shopAId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(forbiddenRead.status).toBe(403);

    // 5. Shop Owner cannot access App Owner Admin routes
    const forbiddenAdmin = await request(app)
      .post('/api/v1/admin/licenses/generate')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ count: 1 });
    expect(forbiddenAdmin.status).toBe(403);

    // 6. App Owner (Platform Admin) generates single-use 200 ETB activation code
    const genCodes = await request(app)
      .post('/api/v1/admin/licenses/generate')
      .set('x-admin-key', backendConfig.adminApiKey)
      .send({ count: 2, feeAmount: 200, currency: 'ETB', notes: 'Telebirr batch' });
    expect(genCodes.status).toBe(201);
    expect(genCodes.body.codes).toHaveLength(2);
    const code1 = genCodes.body.codes[0].activationCode as string;

    // 7. Shop Owner A redeems code1 -> Shop A becomes Premium Active
    const redeemA = await request(app)
      .post(`/api/v1/shops/${shopAId}/licenses/redeem`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        activationCode: code1,
        deviceId: 'ANDROID-A',
        linkedAccountPhone: '+251911000001',
      });
    expect(redeemA.status).toBe(200);
    expect(redeemA.body.license.status).toBe('active');
    expect(redeemA.body.license.linkedAccountPhone).toBe('+251911000001');

    // 8. Reusing same code on Shop B fails with 409 ALREADY_USED
    const reuseB = await request(app)
      .post(`/api/v1/shops/${shopBId}/licenses/redeem`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ activationCode: code1, deviceId: 'ANDROID-B' });
    expect(reuseB.status).toBe(409);
    expect(reuseB.body.error).toBe('ALREADY_USED');

    // 9. App Owner overview reflects 2 shops (1 active, 1 trial), 200 ETB revenue
    const overview = await request(app)
      .get('/api/v1/admin/overview')
      .set('x-admin-key', backendConfig.adminApiKey);
    expect(overview.status).toBe(200);
    expect(overview.body.overview.totalShops).toBe(2);
    expect(overview.body.overview.activePremiumShops).toBe(1);
    expect(overview.body.overview.trialShops).toBe(1);
    expect(overview.body.overview.unusedCodes).toBe(1);
    expect(overview.body.overview.redeemedCodes).toBe(1);
    expect(overview.body.overview.totalLicenseRevenue).toBe(200);

    // 10. Idempotent Sync Push + Pull
    const push1 = await request(app)
      .post(`/api/v1/shops/${shopAId}/sync/push`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        deviceId: 'ANDROID-A',
        mutations: [
          {
            entityType: 'product',
            entityId: 'prod-100',
            operationType: 'create',
            idempotencyKey: 'idem-prod-100-v1',
            payload: { name: 'Sugar 1kg', buyingPrice: 90, sellingPrice: 115, currentStock: 20 },
          },
        ],
      });
    expect(push1.status).toBe(200);
    expect(push1.body.accepted).toBe(1);
    expect(push1.body.duplicates).toBe(0);

    // Retry same idempotencyKey -> deduplicated!
    const pushRetry = await request(app)
      .post(`/api/v1/shops/${shopAId}/sync/push`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        deviceId: 'ANDROID-A',
        mutations: [
          {
            entityType: 'product',
            entityId: 'prod-100',
            operationType: 'create',
            idempotencyKey: 'idem-prod-100-v1',
            payload: { name: 'Sugar 1kg', buyingPrice: 90, sellingPrice: 115, currentStock: 20 },
          },
        ],
      });
    expect(pushRetry.status).toBe(200);
    expect(pushRetry.body.accepted).toBe(0);
    expect(pushRetry.body.duplicates).toBe(1);

    const pull = await request(app)
      .get(`/api/v1/shops/${shopAId}/sync/pull?since=0`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(pull.status).toBe(200);
    expect(pull.body.events).toHaveLength(1);

    // 11. Refresh token rotation & logout revocation
    const refreshed = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: refreshA });
    expect(refreshed.status).toBe(200);
    const nextRefreshA = refreshed.body.refreshToken as string;

    await request(app).post('/api/v1/auth/logout').send({ refreshToken: nextRefreshA });
    const afterLogout = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: nextRefreshA });
    expect(afterLogout.status).toBe(401);
  });
});

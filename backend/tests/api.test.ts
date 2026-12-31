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

    // Non-premium (trial) shopB cannot sync until it upgrades to active premium
    const trialPush = await request(app)
      .post(`/api/v1/shops/${shopBId}/sync/push`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        deviceId: 'ANDROID-B',
        mutations: [
          {
            entityType: 'product',
            entityId: 'prod-200',
            operationType: 'create',
            idempotencyKey: 'idem-prod-200-v1',
            payload: { name: 'Salt 1kg', buyingPrice: 30, sellingPrice: 45, currentStock: 10 },
          },
        ],
      });
    expect(trialPush.status).toBe(403);
    expect(trialPush.body.error).toBe('PREMIUM_REQUIRED');

    const trialPull = await request(app)
      .get(`/api/v1/shops/${shopBId}/sync/pull?since=0`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(trialPull.status).toBe(403);
    expect(trialPull.body.error).toBe('PREMIUM_REQUIRED');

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

  it('supports manual payment verification (Method A & B), receipt uploads, admin approval/rejection, user access & settings', async () => {
    const store = new InMemoryBackendStore();
    const app = createApp(store);

    // 1. Public payment accounts check
    const acctsRes = await request(app).get('/api/payment-accounts');
    expect(acctsRes.status).toBe(200);
    expect(acctsRes.body.subscriptionFee).toBe(499);
    expect(acctsRes.body.pricing.currentTier).toBe('EARLY_ADOPTER');
    expect(acctsRes.body.pricing.earlyAdopterPrice).toBe(499);
    expect(acctsRes.body.pricing.earlyAdopterLimit).toBe(100);
    expect(acctsRes.body.pricing.standardPrice).toBe(999);
    expect(acctsRes.body.accounts).toHaveLength(4);
    const cbe = acctsRes.body.accounts.find((a: { providerKey: string }) => a.providerKey === 'CBE');
    const telebirr = acctsRes.body.accounts.find((a: { providerKey: string }) => a.providerKey === 'Telebirr');
    expect(cbe.accountNumber).toBe('1000397908961');
    expect(cbe.accountName).toBe('Nadhii Jemal Abdulla');
    expect(telebirr.accountNumber).toBe('0924736862');

    // 2. Register two shop owners + admin user
    const u1Res = await request(app).post('/api/auth/register').send({
      phone: '+251911223344',
      fullName: 'Abebe Bikila',
      password: 'password123',
    });
    expect(u1Res.status).toBe(201);
    const token1 = u1Res.body.accessToken as string;
    const user1Id = u1Res.body.user.id as string;

    const shop1Res = await request(app)
      .post('/api/shops')
      .set('Authorization', `Bearer ${token1}`)
      .send({ name: 'Abebe Mart', ownerName: 'Abebe Bikila', businessType: 'grocery' });
    expect(shop1Res.status).toBe(201);
    const shop1Id = shop1Res.body.shop.id as string;

    const u2Res = await request(app).post('/api/auth/register').send({
      phone: '+251922334455',
      fullName: 'Chaltu Gemechu',
      password: 'password123',
    });
    expect(u2Res.status).toBe(201);
    const token2 = u2Res.body.accessToken as string;

    const adminRes = await request(app)
      .post('/api/auth/register')
      .set('x-admin-key', backendConfig.adminApiKey)
      .send({
        email: 'admin@digitalshopbook.et',
        fullName: 'Platform Owner',
        password: 'adminpassword123',
      });
    expect(adminRes.status).toBe(201);
    expect(adminRes.body.user.role).toBe('platform_admin');
    const adminToken = adminRes.body.accessToken as string;

    // 3. User 1 submits Method A (Transaction Info)
    const sub1 = await request(app)
      .post('/api/payments/submit')
      .set('Authorization', `Bearer ${token1}`)
      .send({
        fullName: 'Abebe Bikila',
        paymentMethod: 'CBE',
        verificationMethod: 'transaction_info',
        transactionNumber: 'FT23458796',
        amountPaid: 499,
        shopId: shop1Id,
      });
    expect(sub1.status).toBe(201);
    expect(sub1.body.submission.status).toBe('pending');
    const payment1Id = sub1.body.submission.id as string;

    // Duplicate submission while pending is blocked with 409
    const dup1 = await request(app)
      .post('/api/payments/submit')
      .set('Authorization', `Bearer ${token1}`)
      .send({
        fullName: 'Abebe Bikila',
        paymentMethod: 'CBE',
        verificationMethod: 'transaction_info',
        transactionNumber: 'FT99999999',
        amountPaid: 499,
      });
    expect(dup1.status).toBe(409);
    expect(dup1.body.error).toBe('PENDING_PAYMENT_EXISTS');

    // 4. User 2 submits Method B (Receipt Screenshot via multipart upload)
    const tinyPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
      'base64'
    );
    const sub2 = await request(app)
      .post('/api/payments/submit')
      .set('Authorization', `Bearer ${token2}`)
      .field('fullName', 'Chaltu Gemechu')
      .field('paymentMethod', 'Telebirr')
      .field('verificationMethod', 'screenshot')
      .field('amountPaid', '499')
      .attach('receiptImage', tinyPng, { filename: 'receipt.png', contentType: 'image/png' });
    expect(sub2.status).toBe(201);
    expect(sub2.body.submission.receiptImageUrl).toMatch(/^\/uploads\/receipts\/receipt-/);
    const payment2Id = sub2.body.submission.id as string;

    // Verify uploaded receipt is served statically
    const receiptFetch = await request(app).get(sub2.body.submission.receiptImageUrl as string);
    expect(receiptFetch.status).toBe(200);

    // 5. Admin inspects stats & pending queue
    const statsBefore = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(statsBefore.status).toBe(200);
    expect(statsBefore.body.pendingVerifications).toBe(2);
    expect(statsBefore.body.totalUsers).toBe(2);

    const pendingList = await request(app)
      .get('/api/admin/payments?status=pending&paymentMethod=CBE')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(pendingList.status).toBe(200);
    expect(pendingList.body.payments).toHaveLength(1);
    expect(pendingList.body.payments[0].transactionNumber).toBe('FT23458796');

    // 6. Admin approves Payment 1 -> automatically activates User 1 & Shop 1 license
    const approveRes = await request(app)
      .patch(`/api/admin/payments/${payment1Id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ adminNote: 'Verified in CBE statement' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.payment.status).toBe('approved');
    expect(approveRes.body.user.subscriptionStatus).toBe('active');
    expect(approveRes.body.license.status).toBe('active');

    // User 1 checks my-status
    const myStatus1 = await request(app)
      .get('/api/payments/my-status')
      .set('Authorization', `Bearer ${token1}`);
    expect(myStatus1.status).toBe(200);
    expect(myStatus1.body.subscriptionStatus).toBe('active');
    expect(myStatus1.body.latestSubmission.status).toBe('approved');

    // 7. Admin rejects Payment 2 with reason
    const rejectRes = await request(app)
      .patch(`/api/admin/payments/${payment2Id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Screenshot is unreadable' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.payment.status).toBe('rejected');
    expect(rejectRes.body.payment.adminNote).toBe('Screenshot is unreadable');

    const statsAfter = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(statsAfter.status).toBe(200);
    expect(statsAfter.body.pendingVerifications).toBe(0);
    expect(statsAfter.body.totalRevenue).toBe(499);
    expect(statsAfter.body.activePaidUsers).toBe(1);

    // 8. Admin manages users (deactivate & reactivate)
    const usersList = await request(app)
      .get('/api/admin/users?search=Abebe')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(usersList.status).toBe(200);
    expect(usersList.body.users).toHaveLength(1);
    expect(usersList.body.users[0].totalPaid).toBe(499);

    const deactivateRes = await request(app)
      .patch(`/api/admin/users/${user1Id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.user.isActive).toBe(false);

    const disabledLogin = await request(app).post('/api/auth/login').send({
      phone: '+251911223344',
      password: 'password123',
    });
    expect(disabledLogin.status).toBe(403);
    expect(disabledLogin.body.error).toBe('ACCOUNT_DISABLED');

    // 9. Admin updates settings & payment account dynamically
    const updateAcct = await request(app)
      .patch('/api/admin/payment-accounts/Telebirr')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ accountNumber: '0911000099' });
    expect(updateAcct.status).toBe(200);
    expect(updateAcct.body.account.accountNumber).toBe('0911000099');

    const updateSettings = await request(app)
      .put('/api/admin/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ subscriptionFee: 250 });
    expect(updateSettings.status).toBe(200);
    expect(updateSettings.body.settings.subscriptionFee).toBe(250);

    const updatedPublic = await request(app).get('/api/payment-accounts');
    expect(updatedPublic.body.subscriptionFee).toBe(250);
  });

  it('scopes premium licenses per shop (Option B) and preserves shop license on ownership transfer', async () => {
    const store = new InMemoryBackendStore();
    const app = createApp(store);

    const regA = await request(app).post('/api/auth/register').send({
      fullName: 'Owner A',
      phone: '+251922000001',
      password: 'password123',
    });
    expect(regA.status).toBe(201);
    const tokenA = regA.body.accessToken as string;

    const shop1Res = await request(app)
      .post('/api/shops')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Shop One', ownerName: 'Owner A', businessType: 'general_grocery' });
    expect(shop1Res.status).toBe(201);
    const shop1Id = shop1Res.body.shop.id as string;

    const regB = await request(app).post('/api/auth/register').send({
      fullName: 'Owner B',
      phone: '+251922000002',
      password: 'password123',
    });
    expect(regB.status).toBe(201);
    const tokenB = regB.body.accessToken as string;

    // Owner A pays for Shop One and gets approved
    const payRes = await request(app)
      .post('/api/payments/submit')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        fullName: 'Owner A',
        paymentMethod: 'CBE',
        verificationMethod: 'transaction_info',
        transactionNumber: 'FT99887766',
        amountPaid: 499,
        shopId: shop1Id,
      });
    expect(payRes.status).toBe(201);

    const approveRes = await request(app)
      .patch(`/api/admin/payments/${payRes.body.submission.id}/approve`)
      .set('x-admin-key', backendConfig.adminApiKey)
      .send({});
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.license.status).toBe('active');

    // Owner A creates Shop Two -> must start as trial (not inherit active)
    const shop2Res = await request(app)
      .post('/api/shops')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Shop Two', ownerName: 'Owner A', businessType: 'general_grocery' });
    expect(shop2Res.status).toBe(201);
    const shop2Id = shop2Res.body.shop.id as string;
    expect(shop2Res.body.license.status).toBe('trial');

    const statusShop1 = await request(app)
      .get(`/api/payments/my-status?shopId=${shop1Id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(statusShop1.body.subscriptionStatus).toBe('active');

    const statusShop2 = await request(app)
      .get(`/api/payments/my-status?shopId=${shop2Id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(statusShop2.body.subscriptionStatus).toBe('trial');

    // Owner A transfers Shop One to Owner B -> Shop One stays active for Owner B, Owner A loses access
    const transferRes = await request(app)
      .post(`/api/shops/${shop1Id}/transfer`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ phone: '+251922000002' });
    expect(transferRes.status).toBe(200);

    const ownerAList = await request(app)
      .get('/api/shops')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(ownerAList.body.shops.some((s: { id: string }) => s.id === shop1Id)).toBe(false);

    const ownerBStatusShop1 = await request(app)
      .get(`/api/payments/my-status?shopId=${shop1Id}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(ownerBStatusShop1.body.subscriptionStatus).toBe('active');
  });
});

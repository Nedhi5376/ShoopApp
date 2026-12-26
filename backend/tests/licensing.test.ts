import request from 'supertest';

import { createApp } from '../src/app';
import { backendConfig } from '../src/config';
import { InMemoryBackendStore } from '../src/repositories/inMemoryStore';

describe('Final Premium Licensing Architecture (Account Trial + Shop Lifetime License)', () => {
  const adminKey = backendConfig.adminApiKey;

  async function registerUser(
    app: ReturnType<typeof createApp>,
    phone: string,
    password = 'password123'
  ) {
    const res = await request(app).post('/api/v1/auth/register').send({ phone, password });
    expect(res.status).toBe(201);
    return {
      userId: res.body.user.id as string,
      token: res.body.accessToken as string,
    };
  }

  async function createShop(
    app: ReturnType<typeof createApp>,
    token: string,
    name: string,
    deviceId: string
  ) {
    const res = await request(app)
      .post('/api/v1/shops')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name,
        ownerName: 'Owner',
        businessType: 'general_grocery',
        deviceId,
      });
    expect(res.status).toBe(201);
    return { shop: res.body.shop, license: res.body.license };
  }

  it('enforces one shared 15-day account trial across 6 shops and flags device reuse', async () => {
    const store = new InMemoryBackendStore();
    const app = createApp(store);

    const owner = await registerUser(app, '+251911000101');
    const shops = [];
    for (let i = 1; i <= 6; i++) {
      shops.push(await createShop(app, owner.token, `Branch ${i}`, 'DEV-SHARED-1'));
    }

    const firstTrialEnd = shops[0].license.trialEndsAt;
    expect(firstTrialEnd).toBeTruthy();
    for (const s of shops) {
      expect(s.license.trialEndsAt).toBe(firstTrialEnd);
      expect(s.license.licenseType).toBe('LIFETIME');
      expect(s.license.expiresAt).toBeNull();
    }

    // Second account on the exact same device inherits earliest trialEndsAt and flags abuse
    const abuser = await registerUser(app, '+251911000102');
    const abuserShop = await createShop(app, abuser.token, 'Second Account Shop', 'DEV-SHARED-1');
    expect(abuserShop.license.trialEndsAt).toBe(firstTrialEnd);

    const auditRes = await request(app)
      .get('/api/v1/admin/audit-logs?action=TRIAL_ABUSE_FLAGGED')
      .set('x-admin-key', adminKey);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.logs.length).toBeGreaterThanOrEqual(1);
  });

  it('isolates LIFETIME Premium per shop, blocks duplicate payments, and requires admin auth', async () => {
    const store = new InMemoryBackendStore();
    const app = createApp(store);

    const owner = await registerUser(app, '+251911000201');
    const shopA = await createShop(app, owner.token, 'Shop A', 'DEV-A');
    const shopB = await createShop(app, owner.token, 'Shop B', 'DEV-A');

    // Submit payment for Shop A
    const payRes = await request(app)
      .post('/api/v1/payments/submit')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        fullName: 'Owner',
        paymentMethod: 'Telebirr',
        verificationMethod: 'transaction_info',
        transactionNumber: 'TXN-UNIQUE-1001',
        amountPaid: 499,
        shopId: shopA.shop.id,
      });
    expect(payRes.status).toBe(201);
    const paymentId = payRes.body.submission.id as string;

    // Pending payment must NOT activate Shop A
    const statusPending = await request(app)
      .get(`/api/v1/payments/my-status?shopId=${shopA.shop.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(statusPending.body.subscriptionStatus).toBe('trial');

    // Duplicate transaction reference for Shop B must be rejected
    const dupTx = await request(app)
      .post('/api/v1/payments/submit')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        fullName: 'Owner',
        paymentMethod: 'Telebirr',
        verificationMethod: 'transaction_info',
        transactionNumber: 'TXN-UNIQUE-1001',
        amountPaid: 499,
        shopId: shopB.shop.id,
      });
    expect(dupTx.status).toBe(409);
    expect(dupTx.body.error).toBe('DUPLICATE_TRANSACTION');

    // Non-admin cannot approve payment
    const unauthApprove = await request(app)
      .patch(`/api/v1/admin/payments/${paymentId}/approve`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ adminNote: 'self-approve' });
    expect([401, 403]).toContain(unauthApprove.status);

    // Admin approves payment -> activates ONLY Shop A as LIFETIME (expiresAt = null)
    const approveRes = await request(app)
      .patch(`/api/v1/admin/payments/${paymentId}/approve`)
      .set('x-admin-key', adminKey)
      .send({ adminNote: 'Verified Telebirr SMS' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.license.status).toBe('active');
    expect(approveRes.body.license.licenseType).toBe('LIFETIME');
    expect(approveRes.body.license.expiresAt).toBeNull();
    expect(approveRes.body.license.shopId).toBe(shopA.shop.id);

    // Re-approving the same payment must be rejected (409)
    const reApprove = await request(app)
      .patch(`/api/v1/admin/payments/${paymentId}/approve`)
      .set('x-admin-key', adminKey)
      .send({ adminNote: 'duplicate' });
    expect(reApprove.status).toBe(409);
    expect(reApprove.body.error).toBe('ALREADY_PROCESSED');

    // Shop A is ACTIVE; Shop B is STILL on trial (NOT activated by Shop A's payment!)
    const statusA = await request(app)
      .get(`/api/v1/payments/my-status?shopId=${shopA.shop.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    const statusB = await request(app)
      .get(`/api/v1/payments/my-status?shopId=${shopB.shop.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(statusA.body.subscriptionStatus).toBe('active');
    expect(statusB.body.subscriptionStatus).toBe('trial');
  });

  it('supports authorized revoke, restore, refund, and device transfer with full audit logs', async () => {
    const store = new InMemoryBackendStore();
    const app = createApp(store);

    const owner = await registerUser(app, '+251911000301');
    const shopA = await createShop(app, owner.token, 'Lifecycle Shop', 'DEV-OLD-PHONE');

    const payRes = await request(app)
      .post('/api/v1/payments/submit')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        fullName: 'Owner',
        paymentMethod: 'CBE',
        verificationMethod: 'transaction_info',
        transactionNumber: 'FT-LIFE-999',
        amountPaid: 499,
        shopId: shopA.shop.id,
      });
    const paymentId = payRes.body.submission.id as string;

    await request(app)
      .patch(`/api/v1/admin/payments/${paymentId}/approve`)
      .set('x-admin-key', adminKey)
      .send({ adminNote: 'OK' });

    // Device transfer to replacement phone
    const transferRes = await request(app)
      .post(`/api/v1/admin/shops/${shopA.shop.id}/license/transfer-device`)
      .set('x-admin-key', adminKey)
      .send({ newDeviceFingerprint: 'DEV-NEW-PHONE', notes: 'Lost phone replacement' });
    expect(transferRes.status).toBe(200);
    expect(transferRes.body.license.deviceId).toBe('DEV-NEW-PHONE');

    // Revoke requires a reason
    const badRevoke = await request(app)
      .post(`/api/v1/admin/shops/${shopA.shop.id}/license/revoke`)
      .set('x-admin-key', adminKey)
      .send({});
    expect(badRevoke.status).toBe(400);

    const revokeRes = await request(app)
      .post(`/api/v1/admin/shops/${shopA.shop.id}/license/revoke`)
      .set('x-admin-key', adminKey)
      .send({ notes: 'Chargeback review' });
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.license.status).toBe('revoked');

    // Restore brings lifetime license back
    const restoreRes = await request(app)
      .post(`/api/v1/admin/shops/${shopA.shop.id}/license/restore`)
      .set('x-admin-key', adminKey)
      .send({ notes: 'Review cleared' });
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.license.status).toBe('active');
    expect(restoreRes.body.license.expiresAt).toBeNull();

    // Refund marks license and payment refunded
    const refundRes = await request(app)
      .post(`/api/v1/admin/shops/${shopA.shop.id}/license/refund`)
      .set('x-admin-key', adminKey)
      .send({ notes: 'Customer requested refund' });
    expect(refundRes.status).toBe(200);
    expect(refundRes.body.license.status).toBe('refunded');
    expect(refundRes.body.payment.status).toBe('refunded');

    // Audit log records every transition
    const logsRes = await request(app)
      .get(`/api/v1/admin/audit-logs?shopId=${shopA.shop.id}`)
      .set('x-admin-key', adminKey);
    expect(logsRes.status).toBe(200);
    const actions = logsRes.body.logs.map((l: { action: string }) => l.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'LICENSE_CREATED',
        'PAYMENT_VERIFIED',
        'LICENSE_ACTIVATED',
        'DEVICE_TRANSFERRED',
        'LICENSE_REVOKED',
        'LICENSE_RESTORED',
        'PAYMENT_REFUNDED',
        'LICENSE_REFUNDED',
      ])
    );
  });

  it('enforces configurable Early Adopter (499 ETB) -> Standard (999 ETB) pricing without altering historical records', async () => {
    const store = new InMemoryBackendStore();
    const app = createApp(store);

    // Default authoritative pricing is 499 ETB Early Adopter (first 100), 999 ETB Standard
    const initialPub = await request(app).get('/api/v1/payment-accounts');
    expect(initialPub.status).toBe(200);
    expect(initialPub.body.pricing).toMatchObject({
      currentPrice: 499,
      currentTier: 'EARLY_ADOPTER',
      earlyAdopterPrice: 499,
      earlyAdopterLimit: 100,
      standardPrice: 999,
      qualifyingCount: 0,
      earlyAdopterRemaining: 100,
    });

    // Lower campaign limit to 2 for boundary testing
    const cfgRes = await request(app)
      .put('/api/v1/admin/settings')
      .set('x-admin-key', adminKey)
      .send({ earlyAdopterPrice: 499, earlyAdopterLimit: 2, standardPrice: 999 });
    expect(cfgRes.status).toBe(200);

    const owner = await registerUser(app, '+251911000401');
    const shop1 = await createShop(app, owner.token, 'Early Shop 1', 'DEV-P1');
    const shop2 = await createShop(app, owner.token, 'Early Shop 2', 'DEV-P1');
    const shop3 = await createShop(app, owner.token, 'Standard Shop 3', 'DEV-P1');

    // Rejected payment MUST NOT count toward Early Adopter slots
    const rejPay = await request(app)
      .post('/api/v1/payments/submit')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        fullName: 'Owner',
        paymentMethod: 'Telebirr',
        verificationMethod: 'transaction_info',
        transactionNumber: 'TXN-REJ-1',
        amountPaid: 499,
        shopId: shop1.shop.id,
      });
    expect(rejPay.status).toBe(201);
    await request(app)
      .patch(`/api/v1/admin/payments/${rejPay.body.submission.id}/reject`)
      .set('x-admin-key', adminKey)
      .send({ adminNote: 'Blurry SMS' });

    // Resubmitting same transaction reference after rejection must succeed
    const pay1 = await request(app)
      .post('/api/v1/payments/submit')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        fullName: 'Owner',
        paymentMethod: 'Telebirr',
        verificationMethod: 'transaction_info',
        transactionNumber: 'TXN-REJ-1',
        amountPaid: 499,
        shopId: shop1.shop.id,
      });
    expect(pay1.status).toBe(201);

    // Pending payment must NOT count toward Early Adopter slots
    const pubWhilePending = await request(app).get('/api/v1/payment-accounts');
    expect(pubWhilePending.body.pricing.qualifyingCount).toBe(0);

    // Approve Shop 1 -> qualifyingCount = 1 (still Early Adopter)
    await request(app)
      .patch(`/api/v1/admin/payments/${pay1.body.submission.id}/approve`)
      .set('x-admin-key', adminKey)
      .send({ adminNote: 'OK 1' });

    const pubAfter1 = await request(app).get('/api/v1/payment-accounts');
    expect(pubAfter1.body.pricing.qualifyingCount).toBe(1);
    expect(pubAfter1.body.pricing.currentPrice).toBe(499);
    expect(pubAfter1.body.pricing.earlyAdopterRemaining).toBe(1);

    // Submit & approve Shop 2 -> qualifyingCount = 2 -> switches to Standard (999 ETB)
    const pay2 = await request(app)
      .post('/api/v1/payments/submit')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        fullName: 'Owner',
        paymentMethod: 'CBE',
        verificationMethod: 'transaction_info',
        transactionNumber: 'TXN-EARLY-2',
        amountPaid: 499,
        shopId: shop2.shop.id,
      });
    expect(pay2.status).toBe(201);
    await request(app)
      .patch(`/api/v1/admin/payments/${pay2.body.submission.id}/approve`)
      .set('x-admin-key', adminKey)
      .send({ adminNote: 'OK 2' });

    const pubAfter2 = await request(app).get('/api/v1/payment-accounts');
    expect(pubAfter2.body.pricing.qualifyingCount).toBe(2);
    expect(pubAfter2.body.pricing.currentTier).toBe('STANDARD');
    expect(pubAfter2.body.pricing.currentPrice).toBe(999);
    expect(pubAfter2.body.pricing.earlyAdopterRemaining).toBe(0);

    // Shop 3 default payment amount (when omitted) uses authoritative 999 ETB Standard price
    const pay3 = await request(app)
      .post('/api/v1/payments/submit')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        fullName: 'Owner',
        paymentMethod: 'Telebirr',
        verificationMethod: 'transaction_info',
        transactionNumber: 'TXN-STD-3',
        shopId: shop3.shop.id,
      });
    expect(pay3.status).toBe(201);
    expect(pay3.body.submission.amountPaid).toBe(999);

    // Historical Shop 1 license fee remains 499 ETB (never repriced to 999 ETB)
    const lic1 = await request(app)
      .get(`/api/v1/shops/${shop1.shop.id}/license`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(lic1.status).toBe(200);
    expect(lic1.body.license.feeAmount).toBe(499);
    expect(lic1.body.license.expiresAt).toBeNull();

    // Frontend price manipulation must be rejected with 400 PRICE_MISMATCH
    const spoofPay = await request(app)
      .post('/api/v1/payments/submit')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        fullName: 'Owner',
        paymentMethod: 'CBE',
        verificationMethod: 'transaction_info',
        transactionNumber: 'TXN-SPOOF-1',
        amountPaid: 10,
        shopId: shop3.shop.id,
      });
    expect(spoofPay.status).toBe(400);
    expect(spoofPay.body.error).toBe('PRICE_MISMATCH');

    // Disabling Early Adopter campaign immediately enforces Standard price even with slots remaining
    await request(app)
      .put('/api/v1/admin/settings')
      .set('x-admin-key', adminKey)
      .send({ earlyAdopterLimit: 100, earlyAdopterEnabled: false, standardPrice: 999 });
    const disabledPub = await request(app).get('/api/v1/payment-accounts');
    expect(disabledPub.body.pricing.currentTier).toBe('STANDARD');
    expect(disabledPub.body.pricing.currentPrice).toBe(999);
    expect(disabledPub.body.pricing.earlyAdopterRemaining).toBe(0);
  });
});

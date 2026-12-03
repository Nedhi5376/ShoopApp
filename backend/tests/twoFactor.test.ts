import request from 'supertest';

import { createApp } from '../src/app';
import { backendConfig } from '../src/config';
import { InMemoryBackendStore } from '../src/repositories/inMemoryStore';
import { generateTotpCode } from '../src/utils/totp';

describe('Admin Web 2FA (TOTP + Recovery Codes)', () => {
  it('enforces 2FA on login, supports recovery codes, and allows disabling 2FA', async () => {
    const store = new InMemoryBackendStore();
    const app = createApp(store);

    // 1. Register platform_admin
    const reg = await request(app)
      .post('/api/v1/auth/register')
      .set('x-admin-key', backendConfig.adminApiKey)
      .send({
        email: 'admin2fa@digitalshopbook.et',
        fullName: 'Admin 2FA',
        password: 'StrongPassword!1',
      });
    expect(reg.status).toBe(201);
    expect(reg.body.user.role).toBe('platform_admin');
    expect(reg.body.user.twoFactorEnabled).toBe(false);
    const token = reg.body.accessToken as string;

    // 2. Start 2FA setup
    const setup = await request(app)
      .post('/api/v1/auth/2fa/setup')
      .set('Authorization', `Bearer ${token}`);
    expect(setup.status).toBe(200);
    expect(typeof setup.body.secret).toBe('string');
    expect(setup.body.otpauthUri).toContain('otpauth://totp/');
    expect(typeof setup.body.setupToken).toBe('string');

    const secret = setup.body.secret as string;
    const setupToken = setup.body.setupToken as string;

    // 3. Reject invalid code on enable
    const badEnable = await request(app)
      .post('/api/v1/auth/2fa/enable')
      .set('Authorization', `Bearer ${token}`)
      .send({ setupToken, code: '000000' });
    expect(badEnable.status).toBe(400);
    expect(badEnable.body.error).toBe('INVALID_2FA_CODE');

    // 4. Enable 2FA with valid TOTP code
    const validTotp = generateTotpCode(secret);
    const enable = await request(app)
      .post('/api/v1/auth/2fa/enable')
      .set('Authorization', `Bearer ${token}`)
      .send({ setupToken, code: validTotp });
    expect(enable.status).toBe(200);
    expect(enable.body.enabled).toBe(true);
    expect(enable.body.recoveryCodes).toHaveLength(8);
    const recoveryCodes = enable.body.recoveryCodes as string[];

    // 5. Status shows enabled with 8 recovery codes
    const status1 = await request(app)
      .get('/api/v1/auth/2fa/status')
      .set('Authorization', `Bearer ${token}`);
    expect(status1.status).toBe(200);
    expect(status1.body.enabled).toBe(true);
    expect(status1.body.recoveryCodesRemaining).toBe(8);

    // 6. Login now returns requiresTwoFactor without accessToken
    const login1 = await request(app).post('/api/v1/auth/login').send({
      email: 'admin2fa@digitalshopbook.et',
      password: 'StrongPassword!1',
    });
    expect(login1.status).toBe(200);
    expect(login1.body.requiresTwoFactor).toBe(true);
    expect(login1.body.accessToken).toBeUndefined();
    const twoFactorToken = login1.body.twoFactorToken as string;

    // 7. Wrong 2FA code fails
    const badVerify = await request(app).post('/api/v1/auth/2fa/verify-login').send({
      twoFactorToken,
      code: '000000',
    });
    expect(badVerify.status).toBe(401);
    expect(badVerify.body.error).toBe('INVALID_2FA_CODE');

    // 8. Valid TOTP completes login
    const goodVerify = await request(app).post('/api/v1/auth/2fa/verify-login').send({
      twoFactorToken,
      code: generateTotpCode(secret),
    });
    expect(goodVerify.status).toBe(200);
    expect(typeof goodVerify.body.accessToken).toBe('string');
    expect(goodVerify.body.usedRecoveryCode).toBe(false);

    // 9. Recovery code works once and is consumed
    const login2 = await request(app).post('/api/v1/auth/login').send({
      email: 'admin2fa@digitalshopbook.et',
      password: 'StrongPassword!1',
    });
    const recoveryVerify = await request(app).post('/api/v1/auth/2fa/verify-login').send({
      twoFactorToken: login2.body.twoFactorToken,
      code: recoveryCodes[0],
    });
    expect(recoveryVerify.status).toBe(200);
    expect(recoveryVerify.body.usedRecoveryCode).toBe(true);

    // Reusing same recovery code fails
    const reuseRecovery = await request(app).post('/api/v1/auth/2fa/verify-login').send({
      twoFactorToken: login2.body.twoFactorToken,
      code: recoveryCodes[0],
    });
    expect(reuseRecovery.status).toBe(401);

    // Remaining count is 7
    const status2 = await request(app)
      .get('/api/v1/auth/2fa/status')
      .set('Authorization', `Bearer ${recoveryVerify.body.accessToken}`);
    expect(status2.body.recoveryCodesRemaining).toBe(7);

    // 10. Disable 2FA requires password + valid code
    const disable = await request(app)
      .post('/api/v1/auth/2fa/disable')
      .set('Authorization', `Bearer ${recoveryVerify.body.accessToken}`)
      .send({
        password: 'StrongPassword!1',
        code: generateTotpCode(secret),
      });
    expect(disable.status).toBe(200);
    expect(disable.body.enabled).toBe(false);

    // 11. Login issues accessToken directly again
    const login3 = await request(app).post('/api/v1/auth/login').send({
      email: 'admin2fa@digitalshopbook.et',
      password: 'StrongPassword!1',
    });
    expect(login3.status).toBe(200);
    expect(login3.body.requiresTwoFactor).toBeUndefined();
    expect(typeof login3.body.accessToken).toBe('string');
  });
});

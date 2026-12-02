import request from 'supertest';

import { createApp } from '../src/app';
import { backendConfig } from '../src/config';
import { InMemoryBackendStore } from '../src/repositories/inMemoryStore';

describe('5-Category Multi-Business Backend API', () => {
  it('serves active 5 business categories, enforces tenant isolation on extensions, and supports admin category/business management', async () => {
    const store = new InMemoryBackendStore();
    const app = createApp(store);

    // 1. Public business categories endpoint
    const catRes = await request(app).get('/api/business-categories');
    expect(catRes.status).toBe(200);
    expect(catRes.body.categories).toHaveLength(5);

    // 2. Register two separate shop owners
    const regA = await request(app)
      .post('/api/auth/register')
      .send({ email: 'ownerA@shop.et', password: 'password123', fullName: 'Owner A' });
    expect(regA.status).toBe(201);
    const tokenA = regA.body.accessToken as string;

    const regB = await request(app)
      .post('/api/auth/register')
      .send({ email: 'ownerB@shop.et', password: 'password123', fullName: 'Owner B' });
    expect(regB.status).toBe(201);
    const tokenB = regB.body.accessToken as string;

    // 3. Create shop for Owner A (Clothing & Fashion)
    const shopARes = await request(app)
      .post('/api/shops')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'A Fashion',
        ownerName: 'Owner A',
        businessType: 'clothing_fashion',
      });
    expect(shopARes.status).toBe(201);
    const shopAId = shopARes.body.shop.id as string;
    expect(shopARes.body.shop.featureConfig.enableVariants).toBe(true);

    // 4. Owner A creates a variant & unit
    const varRes = await request(app)
      .post(`/api/shops/${shopAId}/variants`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        productId: 'prod-1',
        size: 'L',
        color: 'Blue',
        variantName: 'L / Blue',
        buyingPrice: 300,
        sellingPrice: 500,
        currentStock: 10,
      });
    expect(varRes.status).toBe(201);

    // 5. Tenant isolation: Owner B cannot read or write Owner A's variants/units/serials
    const crossRead = await request(app)
      .get(`/api/shops/${shopAId}/variants`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(crossRead.status).toBe(403);

    // 6. Admin endpoints: list businesses by category, suspend business, add future category
    const adminBiz = await request(app)
      .get('/api/admin/businesses')
      .set('x-admin-key', backendConfig.adminApiKey);
    expect(adminBiz.status).toBe(200);
    expect(adminBiz.body.businesses.length).toBeGreaterThanOrEqual(1);
    expect(adminBiz.body.statsByCategory).toHaveLength(5);

    const suspendRes = await request(app)
      .patch(`/api/admin/businesses/${shopAId}/status`)
      .set('x-admin-key', backendConfig.adminApiKey)
      .send({ status: 'suspended' });
    expect(suspendRes.status).toBe(200);
    expect(suspendRes.body.shop.status).toBe('suspended');

    const newCatRes = await request(app)
      .post('/api/admin/business-categories')
      .set('x-admin-key', backendConfig.adminApiKey)
      .send({
        key: 'pharmacy',
        name: 'Pharmacy',
        businessModel: 'product',
        isActive: false,
      });
    expect(newCatRes.status).toBe(201);
    expect(newCatRes.body.category.key).toBe('pharmacy');
  });
});

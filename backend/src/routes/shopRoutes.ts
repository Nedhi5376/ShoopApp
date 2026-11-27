import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';

import {
  requireAuth,
  requireShopMember,
  type AuthenticatedRequest,
} from '../middleware/auth';
import type { BackendStore } from '../repositories/types';
import { hashCode } from '../utils/auth';

const createShopSchema = z.object({
  name: z.string().trim().min(2),
  ownerName: z.string().trim().min(2).default('Shop Owner'),
  phone: z.string().optional(),
  address: z.string().optional(),
  businessType: z.string().min(1).default('general_merchandise'),
  currency: z.string().min(1).default('ETB'),
  defaultLanguage: z.enum(['om', 'am', 'en']).default('om'),
  deviceId: z.string().optional(),
});

const redeemLicenseSchema = z.object({
  activationCode: z.string().trim().min(6),
  deviceId: z.string().min(1).default('ANDROID-DEVICE'),
  linkedAccountPhone: z.string().optional(),
});

const productSchema = z.object({
  id: z.string().optional(),
  categoryId: z.string().min(1),
  name: z.string().trim().min(1),
  description: z.string().optional(),
  buyingPrice: z.number().min(0),
  sellingPrice: z.number().min(0),
  unit: z.string().default('pcs'),
  currentStock: z.number().min(0).default(0),
  minimumStock: z.number().min(0).default(0),
  barcode: z.string().optional(),
  isActive: z.boolean().default(true),
});

const partySchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1),
  phone: z.string().optional(),
  address: z.string().optional(),
  notes: z.string().optional(),
});

export function createShopRouter(store: BackendStore): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req: AuthenticatedRequest, res) => {
    const shops = await store.listShopsForUser(req.auth!.userId);
    res.json({ shops });
  });

  router.post('/', async (req: AuthenticatedRequest, res) => {
    const parsed = createShopSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const { deviceId, ...shopData } = parsed.data;
    const shop = await store.createShop(
      { ...shopData, ownerId: req.auth!.userId },
      deviceId
    );
    const license = await store.getShopLicense(shop.id);
    res.status(201).json({ shop, license });
  });

  router.get('/:id', requireShopMember(store, 'id'), async (req, res) => {
    const id = String(req.params.id);
    const shop = await store.getShopById(id);
    if (!shop) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Shop not found.' });
      return;
    }
    const license = await store.getShopLicense(id);
    res.json({ shop, license });
  });

  router.patch('/:id', requireShopMember(store, 'id'), async (req, res) => {
    const id = String(req.params.id);
    const partialSchema = createShopSchema.partial();
    const parsed = partialSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const updated = await store.updateShop(id, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Shop not found.' });
      return;
    }
    res.json({ shop: updated });
  });

  // Products
  router.get('/:shopId/products', requireShopMember(store), async (req, res) => {
    const products = await store.listProducts(String(req.params.shopId));
    res.json({ products });
  });

  router.post('/:shopId/products', requireShopMember(store), async (req, res) => {
    const parsed = productSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const now = new Date().toISOString();
    const product = await store.upsertProduct({
      ...parsed.data,
      id: parsed.data.id ?? crypto.randomUUID(),
      shopId: String(req.params.shopId),
      createdAt: now,
      updatedAt: now,
    });
    res.status(201).json({ product });
  });

  router.delete('/:shopId/products/:productId', requireShopMember(store), async (req, res) => {
    const archived = await store.archiveProduct(
      String(req.params.shopId),
      String(req.params.productId)
    );
    if (!archived) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Product not found.' });
      return;
    }
    res.json({ product: archived });
  });

  // Customers & Suppliers
  router.get('/:shopId/customers', requireShopMember(store), async (req, res) => {
    const customers = await store.listCustomers(String(req.params.shopId));
    res.json({ customers });
  });

  router.post('/:shopId/customers', requireShopMember(store), async (req, res) => {
    const parsed = partySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const now = new Date().toISOString();
    const customer = await store.upsertCustomer({
      ...parsed.data,
      id: parsed.data.id ?? crypto.randomUUID(),
      shopId: String(req.params.shopId),
      createdAt: now,
      updatedAt: now,
    });
    res.status(201).json({ customer });
  });

  router.get('/:shopId/suppliers', requireShopMember(store), async (req, res) => {
    const suppliers = await store.listSuppliers(String(req.params.shopId));
    res.json({ suppliers });
  });

  router.post('/:shopId/suppliers', requireShopMember(store), async (req, res) => {
    const parsed = partySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const now = new Date().toISOString();
    const supplier = await store.upsertSupplier({
      ...parsed.data,
      id: parsed.data.id ?? crypto.randomUUID(),
      shopId: String(req.params.shopId),
      createdAt: now,
      updatedAt: now,
    });
    res.status(201).json({ supplier });
  });

  // Sales, Purchases, Payments, Expenses
  router.get('/:shopId/sales', requireShopMember(store), async (req, res) => {
    res.json({ sales: await store.listSales(String(req.params.shopId)) });
  });

  router.get('/:shopId/purchases', requireShopMember(store), async (req, res) => {
    res.json({ purchases: await store.listPurchases(String(req.params.shopId)) });
  });

  router.get('/:shopId/payments', requireShopMember(store), async (req, res) => {
    res.json({ payments: await store.listPayments(String(req.params.shopId)) });
  });

  router.get('/:shopId/expenses', requireShopMember(store), async (req, res) => {
    res.json({ expenses: await store.listExpenses(String(req.params.shopId)) });
  });

  // Shop Owner License View & Activation Code Redemption
  router.get('/:shopId/license', requireShopMember(store), async (req, res) => {
    const license = await store.getShopLicense(String(req.params.shopId));
    if (!license) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'License not found.' });
      return;
    }
    res.json({ license });
  });

  router.post('/:shopId/licenses/redeem', requireShopMember(store), async (req, res) => {
    const parsed = redeemLicenseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }

    const result = await store.redeemActivationCode({
      shopId: String(req.params.shopId),
      codeHash: hashCode(parsed.data.activationCode),
      deviceId: parsed.data.deviceId,
      linkedAccountPhone: parsed.data.linkedAccountPhone,
    });

    if (!result.ok) {
      const status =
        result.reason === 'ALREADY_USED' ? 409 : result.reason === 'SHOP_NOT_FOUND' ? 404 : 400;
      res.status(status).json({ error: result.reason, message: `License redemption failed: ${result.reason}` });
      return;
    }

    res.json({ license: result.license });
  });

  return router;
}

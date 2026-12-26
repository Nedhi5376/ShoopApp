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

const featureConfigSchema = z
  .object({
    enableBarcode: z.boolean().optional(),
    enableExpiry: z.boolean().optional(),
    enableVariants: z.boolean().optional(),
    enableMultipleImages: z.boolean().optional(),
    enableSerialImei: z.boolean().optional(),
    enableWarranty: z.boolean().optional(),
    enableWholesalePricing: z.boolean().optional(),
    enableCustomerPricing: z.boolean().optional(),
    enableUnitConversions: z.boolean().optional(),
    enableWeightLength: z.boolean().optional(),
  })
  .optional();

const createShopSchema = z.object({
  name: z.string().trim().min(2),
  ownerName: z.string().trim().min(2).default('Shop Owner'),
  phone: z.string().optional(),
  address: z.string().optional(),
  businessType: z.string().min(1).default('general_grocery'),
  businessCategoryId: z.string().optional(),
  businessSubcategoryId: z.string().optional(),
  businessModel: z.enum(['product', 'service', 'hybrid']).optional(),
  featureConfig: featureConfigSchema,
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
  wholesalePrice: z.number().min(0).optional(),
  minWholesaleQty: z.number().min(0).optional(),
  unit: z.string().default('pcs'),
  currentStock: z.number().min(0).default(0),
  minimumStock: z.number().min(0).default(0),
  barcode: z.string().optional(),
  expiryDate: z.string().optional(),
  warrantyMonths: z.number().int().min(0).optional(),
  hasVariants: z.boolean().optional(),
  trackSerials: z.boolean().optional(),
  lengthUnit: z.string().optional(),
  weightUnit: z.string().optional(),
  imageUris: z.array(z.string()).optional(),
  isActive: z.boolean().default(true),
});

const variantSchema = z.object({
  id: z.string().optional(),
  productId: z.string().min(1),
  sku: z.string().optional(),
  size: z.string().optional(),
  color: z.string().optional(),
  variantName: z.string().trim().min(1),
  buyingPrice: z.number().min(0).default(0),
  sellingPrice: z.number().min(0).default(0),
  wholesalePrice: z.number().min(0).optional(),
  currentStock: z.number().min(0).default(0),
  minimumStock: z.number().min(0).default(0),
  barcode: z.string().optional(),
  imageUri: z.string().optional(),
  isActive: z.boolean().default(true),
});

const productUnitSchema = z.object({
  id: z.string().optional(),
  productId: z.string().min(1),
  unitName: z.string().trim().min(1),
  conversionFactor: z.number().positive(),
  isBaseUnit: z.boolean().default(false),
  retailPrice: z.number().min(0),
  wholesalePrice: z.number().min(0).optional(),
  barcode: z.string().optional(),
});

const productSerialSchema = z.object({
  id: z.string().optional(),
  productId: z.string().min(1),
  variantId: z.string().optional(),
  serialNumber: z.string().trim().min(1),
  imei: z.string().optional(),
  status: z.enum(['in_stock', 'sold', 'returned', 'warranty_claim']).default('in_stock'),
  purchaseId: z.string().optional(),
  saleId: z.string().optional(),
  warrantyEndsAt: z.string().optional(),
  notes: z.string().optional(),
});

const customerPriceSchema = z.object({
  id: z.string().optional(),
  customerId: z.string().min(1),
  productId: z.string().min(1),
  unitName: z.string().default('pcs'),
  customPrice: z.number().min(0),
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
      {
        ...shopData,
        featureConfig: shopData.featureConfig
          ? {
              enableBarcode: shopData.featureConfig.enableBarcode ?? true,
              enableExpiry: shopData.featureConfig.enableExpiry ?? false,
              enableVariants: shopData.featureConfig.enableVariants ?? false,
              enableMultipleImages: shopData.featureConfig.enableMultipleImages ?? false,
              enableSerialImei: shopData.featureConfig.enableSerialImei ?? false,
              enableWarranty: shopData.featureConfig.enableWarranty ?? false,
              enableWholesalePricing: shopData.featureConfig.enableWholesalePricing ?? false,
              enableCustomerPricing: shopData.featureConfig.enableCustomerPricing ?? false,
              enableUnitConversions: shopData.featureConfig.enableUnitConversions ?? false,
              enableWeightLength: shopData.featureConfig.enableWeightLength ?? false,
            }
          : undefined,
        ownerId: req.auth!.userId,
      },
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
    const existing = await store.getShopById(id);
    const updated = await store.updateShop(id, {
      ...parsed.data,
      featureConfig: parsed.data.featureConfig
        ? {
            enableBarcode: parsed.data.featureConfig.enableBarcode ?? existing?.featureConfig?.enableBarcode ?? true,
            enableExpiry: parsed.data.featureConfig.enableExpiry ?? existing?.featureConfig?.enableExpiry ?? false,
            enableVariants: parsed.data.featureConfig.enableVariants ?? existing?.featureConfig?.enableVariants ?? false,
            enableMultipleImages: parsed.data.featureConfig.enableMultipleImages ?? existing?.featureConfig?.enableMultipleImages ?? false,
            enableSerialImei: parsed.data.featureConfig.enableSerialImei ?? existing?.featureConfig?.enableSerialImei ?? false,
            enableWarranty: parsed.data.featureConfig.enableWarranty ?? existing?.featureConfig?.enableWarranty ?? false,
            enableWholesalePricing: parsed.data.featureConfig.enableWholesalePricing ?? existing?.featureConfig?.enableWholesalePricing ?? false,
            enableCustomerPricing: parsed.data.featureConfig.enableCustomerPricing ?? existing?.featureConfig?.enableCustomerPricing ?? false,
            enableUnitConversions: parsed.data.featureConfig.enableUnitConversions ?? existing?.featureConfig?.enableUnitConversions ?? false,
            enableWeightLength: parsed.data.featureConfig.enableWeightLength ?? existing?.featureConfig?.enableWeightLength ?? false,
          }
        : undefined,
    });
    if (!updated) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Shop not found.' });
      return;
    }
    res.json({ shop: updated });
  });

  router.post('/:shopId/transfer', requireShopMember(store), async (req: AuthenticatedRequest, res) => {
    const transferSchema = z
      .object({
        phone: z.string().trim().min(3).optional(),
        email: z.string().trim().email().optional(),
      })
      .refine((v) => Boolean(v.phone || v.email), {
        message: 'Provide target user phone or email.',
      });
    const parsed = transferSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const result = await store.transferShopOwnership({
      shopId: String(req.params.shopId),
      fromUserId: req.auth!.userId,
      targetPhone: parsed.data.phone,
      targetEmail: parsed.data.email,
    });
    if (!result.ok) {
      const statusMap: Record<typeof result.reason, number> = {
        SHOP_NOT_FOUND: 404,
        FORBIDDEN: 403,
        TARGET_USER_NOT_FOUND: 404,
        SAME_OWNER: 400,
      };
      res.status(statusMap[result.reason]).json({ error: result.reason });
      return;
    }
    res.json({ shop: result.shop });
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
  router.get('/:shopId/license', requireShopMember(store), async (req: AuthenticatedRequest, res) => {
    const shopId = String(req.params.shopId);
    const [license, accountTrial] = await Promise.all([
      store.getShopLicense(shopId),
      store.getAccountTrial(req.auth!.userId),
    ]);
    if (!license) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'License not found.' });
      return;
    }
    res.json({ license, accountTrial, serverTime: new Date().toISOString() });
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

  // Category-specific Product Extensions (Tenant-isolated via requireShopMember)
  router.get('/:shopId/variants', requireShopMember(store), async (req, res) => {
    const productId = typeof req.query.productId === 'string' ? req.query.productId : undefined;
    const variants = await store.listProductVariants(String(req.params.shopId), productId);
    res.json({ variants });
  });

  router.post('/:shopId/variants', requireShopMember(store), async (req, res) => {
    const parsed = variantSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const now = new Date().toISOString();
    const saved = await store.upsertProductVariant({
      ...parsed.data,
      id: parsed.data.id ?? crypto.randomUUID(),
      shopId: String(req.params.shopId),
      createdAt: now,
      updatedAt: now,
    });
    res.status(201).json({ variant: saved });
  });

  router.get('/:shopId/units', requireShopMember(store), async (req, res) => {
    const productId = typeof req.query.productId === 'string' ? req.query.productId : undefined;
    const units = await store.listProductUnits(String(req.params.shopId), productId);
    res.json({ units });
  });

  router.post('/:shopId/units', requireShopMember(store), async (req, res) => {
    const parsed = productUnitSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const now = new Date().toISOString();
    const saved = await store.upsertProductUnit({
      ...parsed.data,
      id: parsed.data.id ?? crypto.randomUUID(),
      shopId: String(req.params.shopId),
      createdAt: now,
      updatedAt: now,
    });
    res.status(201).json({ unit: saved });
  });

  router.get('/:shopId/serials', requireShopMember(store), async (req, res) => {
    const productId = typeof req.query.productId === 'string' ? req.query.productId : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const serials = await store.listProductSerials(String(req.params.shopId), productId, status);
    res.json({ serials });
  });

  router.post('/:shopId/serials', requireShopMember(store), async (req, res) => {
    const parsed = productSerialSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const now = new Date().toISOString();
    const saved = await store.upsertProductSerial({
      ...parsed.data,
      id: parsed.data.id ?? crypto.randomUUID(),
      shopId: String(req.params.shopId),
      createdAt: now,
      updatedAt: now,
    });
    res.status(201).json({ serial: saved });
  });

  router.get('/:shopId/customer-prices', requireShopMember(store), async (req, res) => {
    const customerId = typeof req.query.customerId === 'string' ? req.query.customerId : undefined;
    const prices = await store.listCustomerProductPrices(String(req.params.shopId), customerId);
    res.json({ prices });
  });

  router.post('/:shopId/customer-prices', requireShopMember(store), async (req, res) => {
    const parsed = customerPriceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const now = new Date().toISOString();
    const saved = await store.upsertCustomerProductPrice({
      ...parsed.data,
      id: parsed.data.id ?? crypto.randomUUID(),
      shopId: String(req.params.shopId),
      createdAt: now,
      updatedAt: now,
    });
    res.status(201).json({ price: saved });
  });

  return router;
}

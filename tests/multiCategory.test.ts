import {
  BUSINESS_CATEGORIES_V1,
  resolveCategoryDef,
  resolveFeatureConfig,
} from '@/constants/businessCategories';
import { resolveEffectiveLinePrice } from '@/services/pricingService';
import { usePrototypeStore } from '@/store/usePrototypeStore';

describe('5-Category Multi-Business Platform', () => {
  beforeEach(() => {
    const store = usePrototypeStore.getState();
    store.completeShopSetup({
      id: 'shop-001',
      name: 'Baraka General Store',
      ownerName: 'Ahmed Hassan',
      businessType: 'general_grocery',
      currency: 'ETB',
      defaultLanguage: 'om',
    });
  });

  it('defines exactly 5 active main business categories and resolves legacy keys safely', () => {
    expect(BUSINESS_CATEGORIES_V1).toHaveLength(5);
    expect(BUSINESS_CATEGORIES_V1.map((c) => c.key)).toEqual([
      'general_grocery',
      'clothing_fashion',
      'electronics_mobile',
      'wholesale_bulk',
      'hardware_building',
    ]);

    expect(resolveCategoryDef('grocery').key).toBe('general_grocery');
    expect(resolveCategoryDef('clothing').key).toBe('clothing_fashion');
    expect(resolveCategoryDef('electronics').key).toBe('electronics_mobile');
    expect(resolveCategoryDef('building_materials').key).toBe('hardware_building');

    const clothingCfg = resolveFeatureConfig('clothing_fashion');
    expect(clothingCfg.enableVariants).toBe(true);
    expect(clothingCfg.enableMultipleImages).toBe(true);

    const electronicsCfg = resolveFeatureConfig('electronics_mobile');
    expect(electronicsCfg.enableSerialImei).toBe(true);
    expect(electronicsCfg.enableWarranty).toBe(true);
  });

  it('supports creating all 5 business categories, switching businesses, and isolating tenant data', () => {
    const store = usePrototypeStore.getState();

    const groceryShop = store.createBusiness({
      name: 'Abdi Mini Market',
      ownerName: 'Abdi',
      businessType: 'general_grocery',
      businessSubcategoryKey: 'mini_market',
    });
    const groceryProd = store.upsertProduct({
      categoryId: 'cat-1',
      name: 'Milk 1L',
      buyingPrice: 40,
      sellingPrice: 55,
      unit: 'liter',
      currentStock: 20,
      minimumStock: 5,
      expiryDate: '2027-01-15',
    });

    const clothingShop = store.createBusiness({
      name: 'Hawi Fashion',
      ownerName: 'Hawi',
      businessType: 'clothing_fashion',
      businessSubcategoryKey: 'shoes',
    });
    const shoeProd = store.upsertProduct({
      categoryId: 'cat-1',
      name: 'Running Shoe',
      buyingPrice: 1200,
      sellingPrice: 1800,
      unit: 'pcs',
      currentStock: 10,
      minimumStock: 2,
      hasVariants: true,
    });
    const variant = store.upsertProductVariant({
      productId: shoeProd.id,
      size: '42',
      color: 'Black',
      variantName: '42 / Black',
      buyingPrice: 1200,
      sellingPrice: 1800,
      currentStock: 5,
      minimumStock: 1,
      isActive: true,
    });

    expect(usePrototypeStore.getState().products.map((p) => p.id)).toContain(shoeProd.id);
    expect(usePrototypeStore.getState().products.map((p) => p.id)).not.toContain(groceryProd.id);
    expect(variant.shopId).toBe(clothingShop.id);

    // Switch back to grocery shop -> isolated
    store.switchShop(groceryShop.id);
    expect(usePrototypeStore.getState().shop.id).toBe(groceryShop.id);
    expect(usePrototypeStore.getState().products.map((p) => p.id)).not.toContain(shoeProd.id);
  });

  it('handles wholesale pricing, customer-specific pricing, unit conversions, and stock updates', () => {
    const store = usePrototypeStore.getState();
    store.createBusiness({
      name: 'Oromia Wholesale',
      ownerName: 'Bikila',
      businessType: 'wholesale_bulk',
      businessSubcategoryKey: 'food_wholesale',
    });

    const sugar = store.upsertProduct({
      categoryId: 'cat-1',
      name: 'Sugar Pack',
      buyingPrice: 80,
      sellingPrice: 100,
      wholesalePrice: 90,
      minWholesaleQty: 10,
      unit: 'pcs',
      currentStock: 100,
      minimumStock: 10,
    });

    const cartonUnit = store.upsertProductUnit({
      productId: sugar.id,
      unitName: 'carton',
      conversionFactor: 12,
      isBaseUnit: false,
      retailPrice: 1150,
      wholesalePrice: 1050,
    });

    const vipCustomer = store.addCustomer({ name: 'VIP Retailer' });
    const customPrice = store.upsertCustomerPrice({
      customerId: vipCustomer.id,
      productId: sugar.id,
      unitName: 'carton',
      customPrice: 1000,
    });

    const vipResolved = resolveEffectiveLinePrice({
      product: sugar,
      quantity: 2,
      unitName: 'carton',
      productUnits: [cartonUnit],
      customerId: vipCustomer.id,
      customerPrices: [customPrice],
      preferWholesale: true,
    });
    expect(vipResolved.priceTier).toBe('customer_specific');
    expect(vipResolved.unitPrice).toBe(1000);
    expect(vipResolved.conversionFactor).toBe(12);

    const wholesaleResolved = resolveEffectiveLinePrice({
      product: sugar,
      quantity: 2,
      unitName: 'carton',
      productUnits: [cartonUnit],
      preferWholesale: true,
    });
    expect(wholesaleResolved.priceTier).toBe('wholesale');
    expect(wholesaleResolved.unitPrice).toBe(1050);

    // Sell 2 cartons (= 24 base pcs) on partial credit
    const sale = store.recordSale({
      customerId: vipCustomer.id,
      items: [
        {
          product: sugar,
          quantity: 2,
          unit: 'carton',
          unitPrice: vipResolved.unitPrice,
          priceTier: vipResolved.priceTier,
          conversionFactor: vipResolved.conversionFactor,
        },
      ],
      discount: 0,
      paidAmount: 500,
      paymentMethod: 'credit',
    });

    expect(sale.totalAmount).toBe(2000);
    expect(sale.paidAmount).toBe(500);
    const updatedSugar = usePrototypeStore.getState().products.find((p) => p.id === sugar.id);
    expect(updatedSugar?.currentStock).toBe(76); // 100 - (2 * 12)
  });

  it('tracks electronics IMEI/serial numbers and warranty on sale', () => {
    const store = usePrototypeStore.getState();
    store.createBusiness({
      name: 'Finfinne Mobile',
      ownerName: 'Dara',
      businessType: 'electronics_mobile',
      businessSubcategoryKey: 'mobile_phones',
    });

    const phone = store.upsertProduct({
      categoryId: 'cat-1',
      name: 'Galaxy A15',
      buyingPrice: 14000,
      sellingPrice: 17500,
      unit: 'pcs',
      currentStock: 2,
      minimumStock: 1,
      warrantyMonths: 12,
      trackSerials: true,
    });

    const supplier = store.addSupplier({ name: 'Tech Distributor' });
    store.recordPurchase({
      supplierId: supplier.id,
      items: [
        {
          product: phone,
          quantity: 1,
          unitCost: 14000,
          serialNumbers: ['IMEI-999000111'],
        },
      ],
      discount: 0,
      paidAmount: 14000,
    });

    expect(usePrototypeStore.getState().productSerials.some((s) => s.serialNumber === 'IMEI-999000111')).toBe(true);

    store.recordSale({
      items: [
        {
          product: phone,
          quantity: 1,
          serialNumbers: ['IMEI-999000111'],
        },
      ],
      discount: 0,
      paidAmount: 17500,
      paymentMethod: 'cash',
    });

    const soldSerial = usePrototypeStore
      .getState()
      .productSerials.find((s) => s.serialNumber === 'IMEI-999000111');
    expect(soldSerial?.status).toBe('sold');
    expect(soldSerial?.warrantyEndsAt).toBeTruthy();
  });

  it('updates categories on completeShopSetup businessType change, supports custom categories, and deletes sub-items', () => {
    const store = usePrototypeStore.getState();

    // Even when products exist, changing businessType in setup updates default product categories
    store.completeShopSetup({ businessType: 'clothing_fashion' });
    const catNames = usePrototypeStore.getState().categories.map((c) => c.name);
    expect(catNames).toContain("Men's Clothing");
    expect(catNames).not.toContain('Grains & Sugar');

    // Custom category creation (deduplicated case-insensitively)
    const custom = store.addCategory('Sportswear');
    expect(usePrototypeStore.getState().categories.some((c) => c.id === custom.id)).toBe(true);
    const duplicate = store.addCategory('sportswear');
    expect(duplicate.id).toBe(custom.id);

    // Deleting variants, units, serials, and customer prices
    const prod = store.upsertProduct({
      categoryId: custom.id,
      name: 'Jersey',
      buyingPrice: 300,
      sellingPrice: 500,
      unit: 'pcs',
      currentStock: 5,
      minimumStock: 1,
      imageUris: ['file:///jersey-1.jpg'],
    });
    expect(prod.imageUris).toEqual(['file:///jersey-1.jpg']);

    const variant = store.upsertProductVariant({
      productId: prod.id,
      variantName: 'M / Blue',
      buyingPrice: 300,
      sellingPrice: 500,
      currentStock: 5,
      minimumStock: 1,
      isActive: true,
    });
    const unit = store.upsertProductUnit({
      productId: prod.id,
      unitName: 'carton',
      conversionFactor: 10,
      isBaseUnit: false,
      retailPrice: 4500,
    });
    const serial = store.upsertProductSerial({
      productId: prod.id,
      serialNumber: 'SN-123',
      status: 'in_stock',
    });
    const cust = store.addCustomer({ name: 'Team Buyer' });
    const cp = store.upsertCustomerPrice({
      customerId: cust.id,
      productId: prod.id,
      unitName: 'pcs',
      customPrice: 450,
    });

    store.deleteProductVariant(variant.id);
    store.deleteProductUnit(unit.id);
    store.deleteProductSerial(serial.id);
    store.deleteCustomerPrice(cp.id);

    const after = usePrototypeStore.getState();
    expect(after.productVariants.some((v) => v.id === variant.id)).toBe(false);
    expect(after.productUnits.some((u) => u.id === unit.id)).toBe(false);
    expect(after.productSerials.some((s) => s.id === serial.id)).toBe(false);
    expect(after.customerPrices.some((p) => p.id === cp.id)).toBe(false);

    // Safe category deletion: blocked when in use, allowed when empty, blocked for last category
    expect(store.deleteCategory(custom.id)).toEqual({ ok: false, reason: 'in_use' });
    const emptyCat = store.addCategory('Temp Empty');
    expect(store.deleteCategory(emptyCat.id)).toEqual({ ok: true });
    expect(usePrototypeStore.getState().categories.some((c) => c.id === emptyCat.id)).toBe(false);

    // Delete all other empty categories in a fresh business until only 1 remains
    store.createBusiness({
      name: 'Clean Shop',
      ownerName: 'Chaltu',
      businessType: 'clothing_fashion',
    });
    const cleanCats = usePrototypeStore.getState().categories;
    for (let i = 1; i < cleanCats.length; i += 1) {
      expect(store.deleteCategory(cleanCats[i].id)).toEqual({ ok: true });
    }
    expect(usePrototypeStore.getState().categories).toHaveLength(1);
    expect(store.deleteCategory(cleanCats[0].id)).toEqual({ ok: false, reason: 'last_category' });
  });
});

import type { SQLiteDatabaseLike } from '@/database/client';
import type {
  CategoryRepository,
  LicenseRepository,
  SettingsRepository,
  ShopRepository,
} from '@/database/repositories/types';
import { APP_CONFIG } from '@/constants/config';
import {
  resolveFeatureConfig,
  type BusinessFeatureConfig,
  type BusinessModel,
} from '@/constants/businessCategories';
import type { Category, LanguageCode, LicenseInfo, LicenseStatus, ShopProfile } from '@/types/domain';
import { AppError } from '@/utils/errors';
import { generateId } from '@/utils/crypto';

export class SqliteSettingsRepository implements SettingsRepository {
  constructor(private readonly db: SQLiteDatabaseLike) {}

  async get(key: string): Promise<string | null> {
    try {
      const row = await this.db.getFirstAsync<{ value: string }>(
        'SELECT value FROM app_settings WHERE key = ?',
        key
      );
      return row?.value ?? null;
    } catch (error) {
      throw new AppError('DATABASE_ERROR', `Failed to read setting "${key}".`, error);
    }
  }

  async set(key: string, value: string): Promise<void> {
    try {
      const now = new Date().toISOString();
      await this.db.runAsync(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        key,
        value,
        now
      );
    } catch (error) {
      throw new AppError('DATABASE_ERROR', `Failed to save setting "${key}".`, error);
    }
  }

  async getBoolean(key: string, fallback = false): Promise<boolean> {
    const val = await this.get(key);
    if (val === null) return fallback;
    return val === 'true' || val === '1';
  }

  async setBoolean(key: string, value: boolean): Promise<void> {
    await this.set(key, value ? 'true' : 'false');
  }

  async getLanguage(fallback: LanguageCode = 'om'): Promise<LanguageCode> {
    const val = await this.get('language');
    if (val === 'om' || val === 'am' || val === 'en') {
      return val;
    }
    return fallback;
  }

  async setLanguage(language: LanguageCode): Promise<void> {
    await this.set('language', language);
  }
}

interface ShopRow {
  id: string;
  owner_id: string;
  owner_name: string;
  name: string;
  phone: string | null;
  address: string | null;
  business_type: string;
  business_category_id: string | null;
  business_subcategory_id: string | null;
  business_subcategory_key: string | null;
  business_model: string | null;
  feature_config: string | null;
  status: string | null;
  currency: string;
  default_language: string;
  created_at: string;
}

function mapShopRow(row: ShopRow): ShopProfile {
  const lang: LanguageCode =
    row.default_language === 'am' || row.default_language === 'en' ? row.default_language : 'om';
  let parsedConfig: Partial<BusinessFeatureConfig> | undefined;
  if (row.feature_config) {
    try {
      parsedConfig = JSON.parse(row.feature_config) as Partial<BusinessFeatureConfig>;
    } catch {
      parsedConfig = undefined;
    }
  }
  return {
    id: row.id,
    name: row.name,
    ownerName: row.owner_name,
    phone: row.phone ?? undefined,
    address: row.address ?? undefined,
    businessType: row.business_type,
    businessCategoryId: row.business_category_id ?? undefined,
    businessSubcategoryId: row.business_subcategory_id ?? undefined,
    businessSubcategoryKey: row.business_subcategory_key ?? undefined,
    businessModel: (row.business_model as BusinessModel) ?? 'product',
    featureConfig: resolveFeatureConfig(row.business_type, parsedConfig),
    status: (row.status as 'active' | 'suspended') ?? 'active',
    currency: row.currency,
    defaultLanguage: lang,
    createdAt: row.created_at,
  };
}

const SHOP_SELECT_COLS =
  'id, owner_id, owner_name, name, phone, address, business_type, business_category_id, business_subcategory_id, business_subcategory_key, business_model, feature_config, status, currency, default_language, created_at';

export class SqliteShopRepository implements ShopRepository {
  constructor(private readonly db: SQLiteDatabaseLike) {}

  async listShops(): Promise<ShopProfile[]> {
    try {
      const rows = await this.db.getAllAsync<ShopRow>(
        `SELECT ${SHOP_SELECT_COLS} FROM shops ORDER BY created_at ASC`
      );
      return rows.map(mapShopRow);
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to list shops.', error);
    }
  }

  async setActiveShopId(shopId: string): Promise<void> {
    try {
      await this.db.runAsync(
        `INSERT INTO app_settings (key, value, updated_at) VALUES ('active_shop_id', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        shopId,
        new Date().toISOString()
      );
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to set active shop id.', error);
    }
  }

  async getActiveShop(): Promise<ShopProfile | null> {
    try {
      const preferred = await this.db.getFirstAsync<{ value: string }>(
        "SELECT value FROM app_settings WHERE key = 'active_shop_id'"
      );
      let row: ShopRow | null = null;
      if (preferred?.value) {
        row = await this.db.getFirstAsync<ShopRow>(
          `SELECT ${SHOP_SELECT_COLS} FROM shops WHERE id = ? LIMIT 1`,
          preferred.value
        );
      }
      if (!row) {
        row = await this.db.getFirstAsync<ShopRow>(
          `SELECT ${SHOP_SELECT_COLS} FROM shops ORDER BY created_at ASC LIMIT 1`
        );
      }
      if (!row) return null;
      return mapShopRow(row);
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to load active shop profile.', error);
    }
  }

  async upsertShop(shop: ShopProfile, ownerId: string): Promise<ShopProfile> {
    try {
      const now = new Date().toISOString();
      const resolvedConfig = resolveFeatureConfig(shop.businessType, shop.featureConfig);
      await this.db.withTransactionAsync(async () => {
        await this.db.runAsync(
          `INSERT INTO users (id, phone, created_at, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET phone = COALESCE(excluded.phone, users.phone), updated_at = excluded.updated_at`,
          ownerId,
          shop.phone ?? null,
          shop.createdAt || now,
          now
        );

        await this.db.runAsync(
          `INSERT INTO shops (
            id, owner_id, owner_name, name, phone, address, business_type,
            business_category_id, business_subcategory_id, business_subcategory_key,
            business_model, feature_config, status, currency, default_language, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            owner_name = excluded.owner_name,
            name = excluded.name,
            phone = excluded.phone,
            address = excluded.address,
            business_type = excluded.business_type,
            business_category_id = excluded.business_category_id,
            business_subcategory_id = excluded.business_subcategory_id,
            business_subcategory_key = excluded.business_subcategory_key,
            business_model = excluded.business_model,
            feature_config = excluded.feature_config,
            status = excluded.status,
            currency = excluded.currency,
            default_language = excluded.default_language,
            updated_at = excluded.updated_at`,
          shop.id,
          ownerId,
          shop.ownerName,
          shop.name,
          shop.phone ?? null,
          shop.address ?? null,
          shop.businessType,
          shop.businessCategoryId ?? null,
          shop.businessSubcategoryId ?? null,
          shop.businessSubcategoryKey ?? null,
          shop.businessModel ?? 'product',
          JSON.stringify(resolvedConfig),
          shop.status ?? 'active',
          shop.currency,
          shop.defaultLanguage,
          shop.createdAt || now,
          now
        );

        const existingLink = await this.db.getFirstAsync<{ id: string }>(
          'SELECT id FROM shop_users WHERE shop_id = ? AND user_id = ?',
          shop.id,
          ownerId
        );
        if (!existingLink) {
          await this.db.runAsync(
            'INSERT INTO shop_users (id, shop_id, user_id, role, created_at) VALUES (?, ?, ?, ?, ?)',
            generateId(),
            shop.id,
            ownerId,
            'owner',
            now
          );
        }
      });
      return { ...shop, featureConfig: resolvedConfig };
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to save shop profile.', error);
    }
  }
}

interface CategoryRow {
  id: string;
  shop_id: string;
  name: string;
}

export class SqliteCategoryRepository implements CategoryRepository {
  constructor(private readonly db: SQLiteDatabaseLike) {}

  async listByShop(shopId: string): Promise<Category[]> {
    try {
      const rows = await this.db.getAllAsync<CategoryRow>(
        'SELECT id, shop_id, name FROM categories WHERE shop_id = ? ORDER BY name ASC',
        shopId
      );
      return rows.map((r) => ({ id: r.id, shopId: r.shop_id, name: r.name }));
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to list categories.', error);
    }
  }

  async upsert(category: Category): Promise<Category> {
    try {
      const now = new Date().toISOString();
      await this.db.runAsync(
        `INSERT INTO categories (id, shop_id, name, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at`,
        category.id,
        category.shopId,
        category.name,
        now,
        now
      );
      return category;
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to save category.', error);
    }
  }
}

interface LicenseRow {
  id: string;
  shop_id: string;
  activation_code_hint: string | null;
  status: string;
  activated_at: string | null;
  device_id: string;
  trial_ends_at: string | null;
  linked_account_phone: string | null;
  fee_amount: number | null;
  currency: string | null;
}

export class SqliteLicenseRepository implements LicenseRepository {
  constructor(private readonly db: SQLiteDatabaseLike) {}

  async getByShop(shopId: string): Promise<LicenseInfo | null> {
    try {
      const row = await this.db.getFirstAsync<LicenseRow>(
        `SELECT id, shop_id, activation_code_hint, status, activated_at, device_id,
                trial_ends_at, linked_account_phone, fee_amount, currency
         FROM licenses WHERE shop_id = ? LIMIT 1`,
        shopId
      );
      if (!row) return null;
      const status: LicenseStatus =
        row.status === 'active' || row.status === 'free_basic' ? row.status : 'trial';
      return {
        status,
        activationCode: row.activation_code_hint ?? undefined,
        activatedAt: row.activated_at ?? undefined,
        trialEndsAt: row.trial_ends_at ?? undefined,
        linkedAccountPhone: row.linked_account_phone ?? undefined,
        deviceId: row.device_id,
        feeAmount: row.fee_amount ?? APP_CONFIG.license.defaultActivationFee,
        currency: row.currency ?? APP_CONFIG.license.currency,
      };
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to read shop license.', error);
    }
  }

  async upsert(
    shopId: string,
    license: LicenseInfo,
    activationCodeHash?: string
  ): Promise<LicenseInfo> {
    try {
      const now = new Date().toISOString();
      const existing = await this.db.getFirstAsync<{ id: string }>(
        'SELECT id FROM licenses WHERE shop_id = ? LIMIT 1',
        shopId
      );
      const id = existing?.id ?? generateId();

      await this.db.runAsync(
        `INSERT INTO licenses (
          id, shop_id, activation_code_hash, activation_code_hint, status,
          activated_at, device_id, trial_ends_at, linked_account_phone,
          fee_amount, currency, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(shop_id) DO UPDATE SET
          activation_code_hash = COALESCE(excluded.activation_code_hash, licenses.activation_code_hash),
          activation_code_hint = excluded.activation_code_hint,
          status = excluded.status,
          activated_at = excluded.activated_at,
          device_id = excluded.device_id,
          trial_ends_at = excluded.trial_ends_at,
          linked_account_phone = excluded.linked_account_phone,
          fee_amount = excluded.fee_amount,
          currency = excluded.currency`,
        id,
        shopId,
        activationCodeHash ?? null,
        license.activationCode ?? null,
        license.status,
        license.activatedAt ?? null,
        license.deviceId,
        license.trialEndsAt ?? null,
        license.linkedAccountPhone ?? null,
        license.feeAmount,
        license.currency,
        now
      );

      return license;
    } catch (error) {
      throw new AppError('DATABASE_ERROR', 'Failed to save shop license.', error);
    }
  }
}

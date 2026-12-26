import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { ProductCard } from '@/components/cards/ProductCard';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SearchBar } from '@/components/ui/SearchBar';
import { EmptyState } from '@/components/ui/StateViews';
import { Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';
import { usePrototypeStore } from '@/store/usePrototypeStore';

export default function ProductsTabScreen() {
  const { colors: Colors } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const router = useRouter();
  const { t } = useTranslation();

  const products = usePrototypeStore((s) => s.products);
  const categories = usePrototypeStore((s) => s.categories);
  const currency = usePrototypeStore((s) => s.shop.currency);

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      const matchesCat = selectedCategory === 'all' || p.categoryId === selectedCategory;
      const matchesQuery =
        q.length === 0 ||
        p.name.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q));
      return matchesCat && matchesQuery;
    });
  }, [products, query, selectedCategory]);

  return (
    <View style={styles.container}>
      <ScreenHeader
        title={t('products.title')}
        subtitle={`${products.filter((p) => p.isActive).length} ${t('products.inStock')}`}
        showMenu
        rightSlot={
          <Pressable
            onPress={() => router.push('/products/form')}
            style={styles.addBtn}
            accessibilityRole="button"
            accessibilityLabel={t('products.addProduct')}
            hitSlop={6}
            testID="add-product-btn">
            <Ionicons name="add" size={22} color={Colors.textOnPrimary} />
          </Pressable>
        }
      />

      <View style={styles.filters}>
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder={t('products.searchPlaceholder')}
        />
        <ChipSelector
          selected={selectedCategory}
          onSelect={setSelectedCategory}
          options={[
            { value: 'all', label: t('common.all') },
            ...categories.map((c) => ({ value: c.id, label: c.name })),
          ]}
        />
      </View>

      {filtered.length === 0 ? (
        <EmptyState
          icon="cube-outline"
          title={t('products.emptyTitle')}
          description={t('products.emptyDesc')}
          actionLabel={t('products.addProduct')}
          onAction={() => router.push('/products/form')}
        />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          ItemSeparatorComponent={() => <View style={styles.sep} />}
          renderItem={({ item }) => (
            <ProductCard
              product={item}
              categoryName={categoryMap.get(item.categoryId)}
              currency={currency}
              onPress={() => router.push(`/products/${item.id}`)}
            />
          )}
        />
      )}
    </View>
  );
}

const createStyles = (Colors: ThemeColors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  addBtn: {
    width: 44,
    height: 44,
    borderRadius: Radius.full,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filters: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
    gap: Spacing.sm,
  },
  listContent: {
    padding: Spacing.lg,
    paddingTop: Spacing.sm,
  },
  sep: {
    height: Spacing.sm,
  },
});

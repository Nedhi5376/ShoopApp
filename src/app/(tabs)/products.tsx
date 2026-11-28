import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { ProductCard } from '@/components/cards/ProductCard';
import { ChipSelector } from '@/components/ui/ChipSelector';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SearchBar } from '@/components/ui/SearchBar';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  StatePreviewBar,
  type ViewStateMode,
} from '@/components/ui/StateViews';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { usePrototypeStore } from '@/store/usePrototypeStore';

export default function ProductsTabScreen() {
  const router = useRouter();
  const { t } = useTranslation();

  const products = usePrototypeStore((s) => s.products);
  const categories = usePrototypeStore((s) => s.categories);
  const currency = usePrototypeStore((s) => s.shop.currency);

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [viewMode, setViewMode] = useState<ViewStateMode>('normal');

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
        showBack
        rightSlot={
          <Pressable
            onPress={() => router.push('/products/form')}
            style={styles.addBtn}
            accessibilityRole="button"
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
        <StatePreviewBar mode={viewMode} onChange={setViewMode} />
      </View>

      {viewMode === 'loading' ? (
        <LoadingState />
      ) : viewMode === 'error' ? (
        <ErrorState onRetry={() => setViewMode('normal')} />
      ) : viewMode === 'empty' || filtered.length === 0 ? (
        <EmptyState
          icon="cube-outline"
          title={t('products.emptyTitle')}
          description={t('products.emptyDesc')}
          actionLabel={t('products.addProduct')}
          onAction={() => {
            setViewMode('normal');
            router.push('/products/form');
          }}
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

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  addBtn: {
    width: 40,
    height: 40,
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

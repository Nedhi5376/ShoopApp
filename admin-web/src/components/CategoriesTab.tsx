import { useState } from 'react';
import { FolderTree, Plus } from 'lucide-react';

import type { BusinessCategoryRecord } from '../types';

interface CategoriesTabProps {
  categories: BusinessCategoryRecord[];
  onSaveCategory: (input: {
    id?: string;
    key: string;
    name: string;
    description?: string;
    businessModel?: 'product' | 'service' | 'hybrid';
    isActive?: boolean;
  }) => Promise<void>;
  onSaveSubcategory: (input: {
    id?: string;
    businessCategoryId: string;
    key: string;
    name: string;
    isActive?: boolean;
  }) => Promise<void>;
}

export function CategoriesTab({
  categories,
  onSaveCategory,
  onSaveSubcategory,
}: CategoriesTabProps) {
  const [catName, setCatName] = useState('');
  const [catKey, setCatKey] = useState('');
  const [catModel, setCatModel] = useState<'product' | 'service' | 'hybrid'>('product');
  const [subName, setSubName] = useState('');
  const [subKey, setSubKey] = useState('');
  const [selectedCatId, setSelectedCatId] = useState<string>(categories[0]?.id ?? '');
  const [saving, setSaving] = useState(false);

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim() || !catKey.trim()) return;
    setSaving(true);
    try {
      await onSaveCategory({
        key: catKey.trim().toLowerCase().replace(/\s+/g, '_'),
        name: catName.trim(),
        businessModel: catModel,
        isActive: true,
      });
      setCatName('');
      setCatKey('');
    } finally {
      setSaving(false);
    }
  };

  const handleAddSubcategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCatId = selectedCatId || categories[0]?.id;
    if (!targetCatId || !subName.trim() || !subKey.trim()) return;
    setSaving(true);
    try {
      await onSaveSubcategory({
        businessCategoryId: targetCatId,
        key: subKey.trim().toLowerCase().replace(/\s+/g, '_'),
        name: subName.trim(),
        isActive: true,
      });
      setSubName('');
      setSubKey('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form
          onSubmit={handleAddCategory}
          className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Plus className="w-4 h-4 text-emerald-600" />
            <span>Add / Update Business Category</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="Category Name"
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              value={catKey}
              onChange={(e) => setCatKey(e.target.value)}
              placeholder="key (e.g. pharmacy)"
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <select
              value={catModel}
              onChange={(e) => setCatModel(e.target.value as 'product' | 'service' | 'hybrid')}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <option value="product">Product</option>
              <option value="service">Service</option>
              <option value="hybrid">Hybrid</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-emerald-600 text-white px-4 py-2 text-sm font-medium hover:bg-emerald-700 disabled:opacity-50">
            Save Category
          </button>
        </form>

        <form
          onSubmit={handleAddSubcategory}
          className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <FolderTree className="w-4 h-4 text-emerald-600" />
            <span>Add Subcategory</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              value={selectedCatId || categories[0]?.id || ''}
              onChange={(e) => setSelectedCatId(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm">
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              value={subName}
              onChange={(e) => setSubName(e.target.value)}
              placeholder="Subcategory Name"
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              value={subKey}
              onChange={(e) => setSubKey(e.target.value)}
              placeholder="key (e.g. tools)"
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-slate-900 text-white px-4 py-2 text-sm font-medium hover:bg-slate-800 disabled:opacity-50">
            Add Subcategory
          </button>
        </form>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {categories.map((cat) => (
          <div
            key={cat.id}
            className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-900">{cat.name}</h3>
                <p className="text-xs text-slate-500">
                  key: <span className="font-mono">{cat.key}</span> • model: {cat.businessModel}
                </p>
              </div>
              <button
                onClick={() =>
                  void onSaveCategory({
                    id: cat.id,
                    key: cat.key,
                    name: cat.name,
                    isActive: !cat.isActive,
                  })
                }
                className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                  cat.isActive
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-slate-100 text-slate-600'
                }`}>
                {cat.isActive ? 'Active' : 'Inactive'}
              </button>
            </div>

            {cat.description ? (
              <p className="text-xs text-slate-600">{cat.description}</p>
            ) : null}

            <div className="flex flex-wrap gap-1.5 pt-1">
              {cat.subcategories.map((sub) => (
                <button
                  key={sub.id}
                  onClick={() =>
                    void onSaveSubcategory({
                      id: sub.id,
                      businessCategoryId: cat.id,
                      key: sub.key,
                      name: sub.name,
                      isActive: !sub.isActive,
                    })
                  }
                  title="Click to toggle active/inactive"
                  className={`px-2.5 py-1 rounded-lg text-xs border ${
                    sub.isActive
                      ? 'bg-slate-50 border-slate-200 text-slate-700'
                      : 'bg-red-50 border-red-200 text-red-600 line-through'
                  }`}>
                  {sub.name}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

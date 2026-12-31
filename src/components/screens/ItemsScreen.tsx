import { useMemo, useState } from 'react';
import {
  Plus,
  Save,
  Pencil,
  Trash2,
  Printer,
  FileDown,
  Search,
  ArrowUpDown,
  FileSpreadsheet,
  Lock,
} from 'lucide-react';
import type { Category, Item, RestaurantInfo } from '../../types/pos';
import { exportToCsv, formatCurrency, formatDateOnly, triggerSheetPrint } from '../../utils/format';
import { ConfirmModal } from '../ConfirmModal';

interface ItemsScreenProps {
  items: Item[];
  categories: Category[];
  restaurant: RestaurantInfo;
  nextCode: string;
  canManage: boolean;
  canPrintExport: boolean;
  onSaveItem: (payload: {
    code?: string;
    name: string;
    categoryId: string;
    price: number;
    active: boolean;
  }) => { item?: Item; error?: string } | Promise<{ item?: Item; error?: string }>;
  onUpdateItem: (
    id: string,
    payload: {
      code?: string;
      name: string;
      categoryId: string;
      price: number;
      active: boolean;
    }
  ) => { error?: string } | Promise<{ error?: string }>;
  onDeleteItem: (id: string) => void | Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

type SortField = 'code' | 'name' | 'category' | 'price';

export function ItemsScreen({
  items,
  categories,
  restaurant,
  nextCode,
  canManage,
  canPrintExport,
  onSaveItem,
  onUpdateItem,
  onDeleteItem,
  onNotify,
}: ItemsScreenProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || '');
  const [price, setPrice] = useState('');
  const [active, setActive] = useState(true);

  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState('all');
  const [sortField, setSortField] = useState<SortField>('code');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [deleteTarget, setDeleteTarget] = useState<Item | null>(null);

  const categoryMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of categories) map[c.id] = c.name;
    return map;
  }, [categories]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      const catMatch = filterCategory === 'all' || item.categoryId === filterCategory;
      const searchMatch =
        !q ||
        item.code.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        (categoryMap[item.categoryId] || '').toLowerCase().includes(q);
      return catMatch && searchMatch;
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'code') cmp = a.code.localeCompare(b.code, 'en', { numeric: true });
      else if (sortField === 'name') cmp = a.name.localeCompare(b.name, 'ar');
      else if (sortField === 'category') {
        cmp = (categoryMap[a.categoryId] || '').localeCompare(categoryMap[b.categoryId] || '', 'ar');
      } else {
        cmp = a.price - b.price;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [items, search, filterCategory, sortField, sortDir, categoryMap]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const handleNew = () => {
    setSelectedId(null);
    setCode('');
    setName('');
    setCategoryId(categories[0]?.id || '');
    setPrice('');
    setActive(true);
  };

  const handleSelectRow = (item: Item) => {
    setSelectedId(item.id);
    setCode(item.code);
    setName(item.name);
    setCategoryId(item.categoryId);
    setPrice(String(item.price));
    setActive(item.active);
  };

  const handleSave = async () => {
    if (!canManage) {
      onNotify('error', 'ليس لديك صلاحية إضافة أصناف جديدة.');
      return;
    }
    const parsedPrice = parseFloat(price);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      onNotify('error', 'يرجى إدخال سعر بيع صحيح.');
      return;
    }
    const res = await onSaveItem({ name, categoryId, price: parsedPrice, active });
    if (res.error) {
      onNotify('error', res.error);
      return;
    }
    onNotify('success', `تم حفظ الصنف "${name}" بالكود التلقائي ${res.item?.code || nextCode}.`);
    handleNew();
  };

  const handleUpdate = async () => {
    if (!canManage) {
      onNotify('error', 'ليس لديك صلاحية تعديل الأصناف.');
      return;
    }
    if (!selectedId) {
      onNotify('info', 'اختر صنفاً من الجدول أولاً لتعديله.');
      return;
    }
    const parsedPrice = parseFloat(price);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      onNotify('error', 'يرجى إدخال سعر بيع صحيح.');
      return;
    }
    const res = await onUpdateItem(selectedId, { code, name, categoryId, price: parsedPrice, active });
    if (res.error) {
      onNotify('error', res.error);
      return;
    }
    onNotify('success', `تم تعديل بيانات الصنف "${name}".`);
  };

  const handleRequestDelete = () => {
    if (!canManage) {
      onNotify('error', 'ليس لديك صلاحية حذف الأصناف.');
      return;
    }
    if (!selectedId) {
      onNotify('info', 'اختر صنفاً من الجدول أولاً لحذفه.');
      return;
    }
    const target = items.find((i) => i.id === selectedId);
    if (target) setDeleteTarget(target);
  };

  const handlePrint = () => {
    if (!canPrintExport) {
      onNotify('error', 'ليس لديك صلاحية الطباعة والتصدير.');
      return;
    }
    triggerSheetPrint();
  };

  const handleExportPdf = () => {
    if (!canPrintExport) {
      onNotify('error', 'ليس لديك صلاحية تصدير PDF.');
      return;
    }
    onNotify('info', 'اختر "حفظ بتنسيق PDF" من نافذة الطباعة لتصدير ملف PDF عربي واضح.');
    setTimeout(() => triggerSheetPrint(), 150);
  };

  const handleExportCsv = () => {
    if (!canPrintExport) {
      onNotify('error', 'ليس لديك صلاحية تصدير البيانات.');
      return;
    }
    exportToCsv(
      'قائمة_أصناف_الرضوان',
      ['كود الصنف', 'اسم الصنف', 'التصنيف', 'سعر البيع', 'الحالة'],
      filteredItems.map((i) => [
        i.code,
        i.name,
        categoryMap[i.categoryId] || '—',
        i.price.toFixed(2),
        i.active ? 'متاح' : 'متوقف',
      ])
    );
    onNotify('success', 'تم تصدير قائمة الأصناف بصيغة CSV بنجاح.');
  };

  return (
    <div className="space-y-5">
      {/* Header & Summary */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">
            تسجيل صنف وإدارة القائمة
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-0.5">
            {items.length} صنف مسجل · {items.filter((i) => i.active).length} متاح للبيع ·{' '}
            {categories.length} تصنيفات
          </p>
        </div>

        {!canManage && (
          <div className="inline-flex items-center gap-2 text-xs font-medium text-amber-800 dark:text-amber-300">
            <Lock className="w-3.5 h-3.5" />
            <span>وضع العرض فقط — التعديل محظور لصلاحيتك الحالية</span>
          </div>
        )}
      </div>

      {/* Item Entry Form */}
      <div className="no-print rounded-xl bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] p-5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              كود الصنف <span className="text-[11px] font-normal text-amber-700 dark:text-amber-400">(تلقائي)</span>
            </label>
            <input
              type="text"
              readOnly
              value={selectedId ? code : nextCode}
              className="w-full h-10 px-3 rounded-lg bg-zinc-100 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-sm font-mono font-bold tabular-nums text-zinc-600 dark:text-zinc-300 cursor-not-allowed"
            />
          </div>

          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              اسم الصنف
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={!canManage}
              placeholder="أدخل اسم الصنف كما سيظهر بالفاتورة"
              className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600 disabled:opacity-60"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              التصنيف
            </label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              disabled={!canManage}
              className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600 disabled:opacity-60"
            >
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              سعر البيع ({restaurant.currency})
            </label>
            <input
              type="number"
              min="0"
              step="0.5"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              disabled={!canManage}
              placeholder="0.00"
              className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-sm font-mono tabular-nums text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600 disabled:opacity-60"
            />
          </div>

          <div className="md:col-span-1 flex items-center h-10">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                disabled={!canManage}
                className="w-4 h-4 accent-amber-700 rounded cursor-pointer"
              />
              <span>متاح</span>
            </label>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 mt-4 border-t border-zinc-200 dark:border-[#282D38]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1E222B] text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>جديد</span>
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!canManage || Boolean(selectedId)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-amber-700 hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500 text-white disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              <span>حفظ</span>
            </button>
            <button
              type="button"
              onClick={handleUpdate}
              disabled={!canManage || !selectedId}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
            >
              <Pencil className="w-4 h-4" />
              <span>تعديل</span>
            </button>
            <button
              type="button"
              onClick={handleRequestDelete}
              disabled={!canManage || !selectedId}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-4 h-4" />
              <span>حذف</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              disabled={!canPrintExport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={!canPrintExport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileDown className="w-4 h-4" />
              <span>تصدير PDF</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!canPrintExport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>تصدير Excel</span>
            </button>
          </div>
        </div>
      </div>

      {/* Printable DataGridView Section */}
      <div
        id="printable-sheet-area"
        className="rounded-xl bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] overflow-hidden"
      >
        <div className="hidden print-only p-4 border-b border-zinc-300 mb-2">
          <h1 className="text-lg font-bold">{restaurant.name} — قائمة الأصناف والأسعار</h1>
          <p className="text-xs text-zinc-600">
            {restaurant.branchName} · إجمالي الأصناف: {filteredItems.length} · تاريخ الطباعة:{' '}
            {formatDateOnly(new Date().toISOString())}
          </p>
        </div>

        {/* Table search & filter */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 p-4 border-b border-zinc-200 dark:border-[#282D38]">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالكود أو اسم الصنف أو التصنيف..."
              className="w-full h-9 pr-9 pl-3 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-600/35 focus:border-amber-600"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            <button
              type="button"
              onClick={() => setFilterCategory('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                filterCategory === 'all'
                  ? 'bg-zinc-900 text-white dark:bg-amber-600 dark:text-white'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              الكل ({items.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setFilterCategory(cat.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  filterCategory === cat.id
                    ? 'bg-zinc-900 text-white dark:bg-amber-600 dark:text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right border-collapse">
            <thead className="bg-zinc-50 dark:bg-[#12151B] border-b border-zinc-200 dark:border-[#282D38] text-xs font-bold text-zinc-600 dark:text-zinc-300">
              <tr>
                <th className="py-3 px-4 w-28">
                  <button
                    type="button"
                    onClick={() => handleSort('code')}
                    className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                  >
                    <span>كود الصنف</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="py-3 px-4">
                  <button
                    type="button"
                    onClick={() => handleSort('name')}
                    className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                  >
                    <span>اسم الصنف</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="py-3 px-4">
                  <button
                    type="button"
                    onClick={() => handleSort('category')}
                    className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                  >
                    <span>التصنيف</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="py-3 px-4 text-left w-36">
                  <button
                    type="button"
                    onClick={() => handleSort('price')}
                    className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                  >
                    <span>سعر البيع</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="py-3 px-4 w-28 text-center">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/80 dark:divide-[#282D38]">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-zinc-500 dark:text-zinc-400">
                    لا توجد أصناف مطابقة لبحثك الحالي.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const isSelected = selectedId === item.id;
                  return (
                    <tr
                      key={item.id}
                      onClick={() => handleSelectRow(item)}
                      className={`h-11 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-amber-600/12 dark:bg-amber-500/15 text-zinc-950 dark:text-white'
                          : 'hover:bg-zinc-50 dark:hover:bg-[#1E222B] text-zinc-800 dark:text-zinc-200'
                      }`}
                    >
                      <td className="px-4 font-mono tabular-nums font-semibold text-zinc-700 dark:text-zinc-300">
                        {item.code}
                      </td>
                      <td className="px-4 font-semibold">{item.name}</td>
                      <td className="px-4 text-zinc-600 dark:text-zinc-400">
                        {categoryMap[item.categoryId] || '—'}
                      </td>
                      <td className="px-4 text-left font-mono tabular-nums font-bold text-zinc-900 dark:text-zinc-100">
                        {formatCurrency(item.price, restaurant.currency)}
                      </td>
                      <td className="px-4 text-center text-xs font-semibold">
                        <span
                          className={
                            item.active
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-700 dark:text-red-400'
                          }
                        >
                          {item.active ? 'متاح' : 'متوقف'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="تأكيد حذف الصنف"
        message={
          deleteTarget
            ? `هل أنت متأكد من حذف الصنف "${deleteTarget.name}" (كود ${deleteTarget.code}) من قائمة المطعم؟ الفواتير السابقة لن تتأثر.`
            : ''
        }
        confirmLabel="حذف الصنف"
        cancelLabel="تراجع"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            onDeleteItem(deleteTarget.id);
            onNotify('success', `تم حذف الصنف "${deleteTarget.name}".`);
            if (selectedId === deleteTarget.id) handleNew();
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}

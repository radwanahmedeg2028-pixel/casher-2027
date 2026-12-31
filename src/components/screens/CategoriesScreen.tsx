import { useMemo, useRef, useState } from 'react';
import {
  Plus,
  Save,
  Pencil,
  Trash2,
  Printer,
  FileSpreadsheet,
  Search,
  ArrowUpDown,
  Lock,
  Upload,
  X,
  Flame,
  Sandwich,
  Salad,
  CupSoda,
  UtensilsCrossed,
  CakeSlice,
  Pizza,
  Coffee,
  Soup,
} from 'lucide-react';
import type { Category, Item, RestaurantInfo } from '../../types/pos';
import { CATEGORY_IMAGE_PRESETS } from '../../data/seedData';
import { exportToCsv, formatDateOnly, triggerSheetPrint } from '../../utils/format';
import { ConfirmModal } from '../ConfirmModal';

interface CategoriesScreenProps {
  categories: Category[];
  items: Item[];
  restaurant: RestaurantInfo;
  nextCode: string;
  canManage: boolean;
  canPrintExport: boolean;
  onSaveCategory: (payload: {
    name: string;
    iconName: string;
    imageUrl?: string;
    active: boolean;
  }) => { category?: Category; error?: string } | Promise<{ category?: Category; error?: string }>;
  onUpdateCategory: (
    id: string,
    payload: {
      name: string;
      iconName: string;
      imageUrl?: string;
      active: boolean;
    }
  ) => { error?: string } | Promise<{ error?: string }>;
  onDeleteCategory: (id: string) => { error?: string } | Promise<{ error?: string }>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const ICON_OPTIONS = [
  { id: 'Flame', label: 'مشويات / لهب', Icon: Flame },
  { id: 'Sandwich', label: 'ساندوتشات / شاورما', Icon: Sandwich },
  { id: 'Salad', label: 'مقبلات / سلطات', Icon: Salad },
  { id: 'CupSoda', label: 'مشروبات باردة', Icon: CupSoda },
  { id: 'Coffee', label: 'مشروبات ساخنة', Icon: Coffee },
  { id: 'Pizza', label: 'معجنات / بيتزا', Icon: Pizza },
  { id: 'Soup', label: 'شوربات / طواجن', Icon: Soup },
  { id: 'UtensilsCrossed', label: 'وجبات رئيسية', Icon: UtensilsCrossed },
  { id: 'CakeSlice', label: 'حلويات', Icon: CakeSlice },
];

export function CategoryGlyph({ iconName, className }: { iconName: string; className?: string }) {
  const match = ICON_OPTIONS.find((opt) => opt.id === iconName);
  const Icon = match?.Icon || UtensilsCrossed;
  return <Icon className={className} />;
}

/**
 * Resizes and compresses an uploaded image to keep localStorage fast and compact.
 */
function resizeImageToDataUrl(file: File, maxDimension = 480): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('الملف المختار ليس صورة صالحة.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const outputType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(outputType, 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function CategoriesScreen({
  categories,
  items,
  restaurant,
  nextCode,
  canManage,
  canPrintExport,
  onSaveCategory,
  onUpdateCategory,
  onDeleteCategory,
  onNotify,
}: CategoriesScreenProps) {
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [displayCode, setDisplayCode] = useState<string>(nextCode);
  const [name, setName] = useState('');
  const [iconName, setIconName] = useState('UtensilsCrossed');
  const [imageUrl, setImageUrl] = useState('');
  const [active, setActive] = useState(true);

  const [search, setSearch] = useState('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);

  const isCustomUploadedImage =
    Boolean(imageUrl) && !CATEGORY_IMAGE_PRESETS.some((p) => p.url === imageUrl);

  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('error', 'يرجى اختيار ملف صورة صالح (JPG / PNG / WebP).');
      return;
    }
    try {
      const compressed = await resizeImageToDataUrl(file);
      setImageUrl(compressed);
      onNotify('success', 'تم تحميل صورة التصنيف من الجهاز بنجاح. اضغط حفظ أو تعديل لتأكيدها.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر تحميل الصورة.');
    }
  };

  const itemCountByCat = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of items) {
      map[item.categoryId] = (map[item.categoryId] || 0) + 1;
    }
    return map;
  }, [items]);

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = categories.filter(
      (c) =>
        !q ||
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q)
    );
    list.sort((a, b) => {
      const cmp = a.code.localeCompare(b.code, 'en', { numeric: true });
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [categories, search, sortDir]);

  const activeCodePreview = selectedId ? displayCode : nextCode;

  const handleNew = () => {
    setSelectedId(null);
    setDisplayCode(nextCode);
    setName('');
    setIconName('UtensilsCrossed');
    setImageUrl('');
    setActive(true);
  };

  const handleSelectRow = (cat: Category) => {
    setSelectedId(cat.id);
    setDisplayCode(cat.code);
    setName(cat.name);
    setIconName(cat.iconName || 'UtensilsCrossed');
    setImageUrl(cat.imageUrl || '');
    setActive(cat.active);
  };

  const handleSave = async () => {
    if (!canManage) {
      onNotify('error', 'ليس لديك صلاحية إضافة تصنيفات جديدة.');
      return;
    }
    const res = await onSaveCategory({
      name,
      iconName,
      imageUrl: imageUrl || undefined,
      active,
    });
    if (res.error) {
      onNotify('error', res.error);
      return;
    }
    onNotify('success', `تم حفظ التصنيف "${name}" بالكود التلقائي ${res.category?.code || ''}.`);
    handleNew();
  };

  const handleUpdate = async () => {
    if (!canManage) {
      onNotify('error', 'ليس لديك صلاحية تعديل التصنيفات.');
      return;
    }
    if (!selectedId) {
      onNotify('info', 'اختر تصنيفاً من الجدول أولاً لتعديله.');
      return;
    }
    const res = await onUpdateCategory(selectedId, {
      name,
      iconName,
      imageUrl: imageUrl || undefined,
      active,
    });
    if (res.error) {
      onNotify('error', res.error);
      return;
    }
    onNotify('success', `تم تعديل التصنيف "${name}".`);
  };

  const handleRequestDelete = () => {
    if (!canManage) {
      onNotify('error', 'ليس لديك صلاحية حذف التصنيفات.');
      return;
    }
    if (!selectedId) {
      onNotify('info', 'اختر تصنيفاً من الجدول أولاً لحذفه.');
      return;
    }
    const target = categories.find((c) => c.id === selectedId);
    if (target) setDeleteTarget(target);
  };

  const handleExportCsv = () => {
    if (!canPrintExport) {
      onNotify('error', 'ليس لديك صلاحية التصدير.');
      return;
    }
    exportToCsv(
      'تصنيفات_قائمة_الرضوان',
      ['كود التصنيف', 'اسم التصنيف', 'عدد الأصناف', 'الحالة'],
      filteredCategories.map((c) => [
        c.code,
        c.name,
        itemCountByCat[c.id] || 0,
        c.active ? 'نشط' : 'متوقف',
      ])
    );
    onNotify('success', 'تم تصدير التصنيفات بصيغة CSV بنجاح.');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">
            تسجيل التصنيفات
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-0.5">
            {categories.length} تصنيف مسجل · {categories.filter((c) => c.active).length} نشط · يتم توليد كود التصنيف تلقائياً
          </p>
        </div>
        {!canManage && (
          <div className="inline-flex items-center gap-2 text-xs font-medium text-amber-800 dark:text-amber-300">
            <Lock className="w-3.5 h-3.5" />
            <span>وضع العرض فقط — التعديل محظور لصلاحيتك الحالية</span>
          </div>
        )}
      </div>

      {/* Category Form */}
      <div className="no-print rounded-xl bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] p-5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              كود التصنيف <span className="text-[11px] font-normal text-amber-700 dark:text-amber-400">(تلقائي)</span>
            </label>
            <input
              type="text"
              readOnly
              value={activeCodePreview}
              className="w-full h-10 px-3 rounded-lg bg-zinc-100 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-sm font-mono font-bold tabular-nums text-zinc-600 dark:text-zinc-300 cursor-not-allowed"
            />
          </div>

          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              اسم التصنيف
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={!canManage}
              placeholder="مثال: طواجن فرن أو معجنات"
              className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600 disabled:opacity-60"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              الأيقونة
            </label>
            <select
              value={iconName}
              onChange={(e) => setIconName(e.target.value)}
              disabled={!canManage}
              className="w-full h-10 px-3 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 disabled:opacity-60"
            >
              {ICON_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              صورة التصنيف (من الجهاز أو جاهزة)
            </label>
            <div className="flex items-center gap-2">
              <div className="relative w-11 h-10 rounded-lg overflow-hidden shrink-0 bg-zinc-100 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 flex items-center justify-center">
                {imageUrl ? (
                  <>
                    <img
                      src={imageUrl}
                      alt="معاينة التصنيف"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => setImageUrl('')}
                        title="إزالة الصورة"
                        aria-label="إزالة الصورة"
                        className="absolute top-0.5 left-0.5 w-4 h-4 rounded bg-black/70 text-white flex items-center justify-center hover:bg-red-600 cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </>
                ) : (
                  <CategoryGlyph
                    iconName={iconName}
                    className="w-4 h-4 text-zinc-400 dark:text-zinc-500"
                  />
                )}
              </div>

              <select
                value={isCustomUploadedImage ? '__custom__' : imageUrl}
                onChange={(e) => {
                  if (e.target.value !== '__custom__') setImageUrl(e.target.value);
                }}
                disabled={!canManage}
                className="flex-1 min-w-0 h-10 px-2.5 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100 disabled:opacity-60"
              >
                {CATEGORY_IMAGE_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.url}>
                    {preset.label}
                  </option>
                ))}
                {isCustomUploadedImage && (
                  <option value="__custom__">صورة مرفوعة من الجهاز</option>
                )}
              </select>

              <button
                type="button"
                disabled={!canManage}
                onClick={() => imageInputRef.current?.click()}
                title="اختيار صورة من الجهاز"
                className="inline-flex items-center gap-1.5 h-10 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1E222B] text-xs font-bold text-zinc-800 dark:text-zinc-100 hover:border-amber-600 dark:hover:border-amber-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                <span>من الجهاز</span>
              </button>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageFileChange}
                className="hidden"
              />
            </div>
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
              <span>نشط</span>
            </label>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 mt-4 border-t border-zinc-200 dark:border-[#282D38]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1E222B] text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>جديد</span>
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!canManage || Boolean(selectedId)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-amber-700 hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500 text-white disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>حفظ</span>
            </button>
            <button
              type="button"
              onClick={handleUpdate}
              disabled={!canManage || !selectedId}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <Pencil className="w-4 h-4" />
              <span>تعديل</span>
            </button>
            <button
              type="button"
              onClick={handleRequestDelete}
              disabled={!canManage || !selectedId}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>حذف</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!canPrintExport) {
                  onNotify('error', 'ليس لديك صلاحية الطباعة.');
                  return;
                }
                triggerSheetPrint();
              }}
              disabled={!canPrintExport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!canPrintExport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>تصدير Excel</span>
            </button>
          </div>
        </div>
      </div>

      {/* Data Table */}
      <div
        id="printable-sheet-area"
        className="rounded-xl bg-white/95 dark:bg-[#171A21]/95 border border-zinc-200 dark:border-[#282D38] overflow-hidden"
      >
        <div className="hidden print-only p-4 border-b border-zinc-300 mb-2">
          <h1 className="text-lg font-bold">{restaurant.name} — دليل التصنيفات</h1>
          <p className="text-xs text-zinc-600">
            إجمالي التصنيفات: {filteredCategories.length} · تاريخ الطباعة:{' '}
            {formatDateOnly(new Date().toISOString())}
          </p>
        </div>

        <div className="no-print flex items-center justify-between gap-3 p-4 border-b border-zinc-200 dark:border-[#282D38]">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بكود أو اسم التصنيف..."
              className="w-full h-9 pr-9 pl-3 rounded-lg bg-zinc-50 dark:bg-[#11141A] border border-zinc-300 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right border-collapse">
            <thead className="bg-zinc-50 dark:bg-[#12151B] border-b border-zinc-200 dark:border-[#282D38] text-xs font-bold text-zinc-600 dark:text-zinc-300">
              <tr>
                <th className="py-3 px-4 w-32">
                  <button
                    type="button"
                    onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
                    className="inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>كود التصنيف</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="py-3 px-4">اسم التصنيف</th>
                <th className="py-3 px-4 w-28 text-center">المعاينة</th>
                <th className="py-3 px-4 w-32 text-center">عدد الأصناف</th>
                <th className="py-3 px-4 w-28 text-center">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/80 dark:divide-[#282D38]">
              {filteredCategories.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-zinc-500">
                    لا توجد تصنيفات مطابقة.
                  </td>
                </tr>
              ) : (
                filteredCategories.map((cat) => {
                  const isSelected = selectedId === cat.id;
                  const count = itemCountByCat[cat.id] || 0;
                  return (
                    <tr
                      key={cat.id}
                      onClick={() => handleSelectRow(cat)}
                      className={`h-14 cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-amber-600/12 dark:bg-amber-500/15'
                          : 'hover:bg-zinc-50 dark:hover:bg-[#1E222B]'
                      }`}
                    >
                      <td className="px-4 font-mono font-bold tabular-nums text-zinc-700 dark:text-zinc-300">
                        {cat.code}
                      </td>
                      <td className="px-4 font-bold text-zinc-900 dark:text-zinc-100">
                        {cat.name}
                      </td>
                      <td className="px-4 text-center">
                        <div className="inline-flex items-center justify-center w-12 h-9 rounded-lg overflow-hidden bg-zinc-100 dark:bg-[#12151B] border border-zinc-200 dark:border-[#282D38]">
                          {cat.imageUrl ? (
                            <img
                              src={cat.imageUrl}
                              alt={cat.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <CategoryGlyph
                              iconName={cat.iconName}
                              className="w-4 h-4 text-amber-700 dark:text-amber-400"
                            />
                          )}
                        </div>
                      </td>
                      <td className="px-4 text-center font-mono font-bold tabular-nums text-zinc-700 dark:text-zinc-300">
                        {count}
                      </td>
                      <td className="px-4 text-center text-xs font-bold">
                        <span
                          className={
                            cat.active
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-700 dark:text-red-400'
                          }
                        >
                          {cat.active ? 'نشط' : 'متوقف'}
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
        title="تأكيد حذف التصنيف"
        message={
          deleteTarget
            ? `هل أنت متأكد من حذف التصنيف "${deleteTarget.name}" (${deleteTarget.code})؟`
            : ''
        }
        confirmLabel="حذف التصنيف"
        cancelLabel="تراجع"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            const res = await onDeleteCategory(deleteTarget.id);
            if (res.error) {
              onNotify('error', res.error);
            } else {
              onNotify('success', `تم حذف التصنيف "${deleteTarget.name}".`);
              if (selectedId === deleteTarget.id) handleNew();
            }
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}

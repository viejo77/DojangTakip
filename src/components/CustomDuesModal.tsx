import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Wallet, X } from 'lucide-react';
import { Athlete, DuesPaymentRecord } from '../types/club';
import {
  formatCurrencyTRY,
  formatYearMonthTR,
  getDaysCountInMonth,
  getTodayISO,
  getYearMonthFromISO,
  parseISODate,
} from '../utils/dateUtils';

interface CustomDuesModalProps {
  athlete: Athlete | null;
  yearMonth: string;
  currentRecord?: DuesPaymentRecord;
  onClose: () => void;
  onSaveCustomDues: (
    yearMonth: string,
    athlete: Athlete,
    customAmount: number | null,
    options?: { paid?: boolean; note?: string }
  ) => void;
}

export const CustomDuesModal: React.FC<CustomDuesModalProps> = ({
  athlete,
  yearMonth,
  currentRecord,
  onClose,
  onSaveCustomDues,
}) => {
  const [amountInput, setAmountInput] = useState<string>('');
  const [noteInput, setNoteInput] = useState<string>('');
  const [markPaid, setMarkPaid] = useState<boolean>(false);

  const monthLabel = useMemo(() => formatYearMonthTR(yearMonth), [yearMonth]);
  const standardFee = athlete?.monthlyFee ?? 0;

  useEffect(() => {
    if (!athlete) return;
    const initialFee = currentRecord ? currentRecord.amount : athlete.monthlyFee ?? 0;
    setAmountInput(String(initialFee));
    setNoteInput(currentRecord?.note ?? '');
    setMarkPaid(Boolean(currentRecord?.paid));
  }, [athlete, yearMonth, currentRecord]);

  const quickSuggestions = useMemo(() => {
    const todayISO = getTodayISO();
    const todayYM = getYearMonthFromISO(todayISO);
    const halfAmount = Math.round(standardFee / 2 / 10) * 10;

    const list: Array<{ label: string; amount: number; note?: string }> = [];

    if (yearMonth === todayYM && standardFee > 0) {
      const { year, month, day } = parseISODate(todayISO);
      const totalDays = getDaysCountInMonth(year, month);
      const remainingDays = Math.max(1, totalDays - day + 1);
      const prorated = Math.round(((remainingDays / totalDays) * standardFee) / 50) * 50;
      if (prorated > 0 && prorated < standardFee) {
        list.push({
          label: `Kalan ${remainingDays} Gün (~${formatCurrencyTRY(prorated)})`,
          amount: prorated,
          note: `Ay içi başlangıç (${day}. gün)`,
        });
      }
    }

    if (standardFee > 0) {
      list.push({
        label: `Yarım Ay (${formatCurrencyTRY(halfAmount)})`,
        amount: halfAmount,
        note: 'Ay ortası başlangıç',
      });
    }

    list.push({
      label: 'Ücretsiz / Muaf (0 ₺)',
      amount: 0,
      note: 'Muaf / Deneme dönemi',
    });

    if (standardFee > 0) {
      list.push({
        label: `Standart (${formatCurrencyTRY(standardFee)})`,
        amount: standardFee,
      });
    }

    return list;
  }, [standardFee, yearMonth]);

  if (!athlete) return null;

  const parsedAmount = amountInput.trim() === '' ? 0 : Math.max(0, Math.round(Number(amountInput) || 0));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveCustomDues(yearMonth, athlete, parsedAmount, {
      paid: markPaid,
      note: noteInput,
    });
    onClose();
  };

  const handleResetStandard = () => {
    onSaveCustomDues(yearMonth, athlete, null, { paid: markPaid });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[55] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-dues-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-slate-900 text-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id="custom-dues-title" className="text-base font-bold truncate">
                Aylık Özel Aidat Tutarı
              </h2>
              <p className="text-xs text-slate-300 truncate mt-0.5">
                {athlete.fullName} · {monthLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
            aria-label="Kapat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center justify-between gap-2">
            <span>Standart Aylık Aidat:</span>
            <strong className="font-mono text-slate-900 tabular-nums">
              {formatCurrencyTRY(standardFee)}
            </strong>
          </div>

          <div>
            <label
              htmlFor="custom-dues-amount"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              {monthLabel} İçin Manuel Aidat Tutarı (₺)
            </label>
            <div className="relative">
              <input
                id="custom-dues-amount"
                type="number"
                min={0}
                step={10}
                inputMode="numeric"
                autoFocus
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="Örn: 750"
                className="w-full min-h-[48px] pl-4 pr-10 py-2.5 text-base font-bold rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600 font-mono tabular-nums"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-base font-bold text-slate-500 pointer-events-none">
                ₺
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Bu tutar yalnızca <strong>{monthLabel}</strong> ayı için geçerlidir; sonraki aylarda standart aidat uygulanır.
            </p>
          </div>

          {/* Quick Presets */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-500">Hızlı Hesaplama Seçenekleri</div>
            <div className="flex flex-wrap gap-1.5">
              {quickSuggestions.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    setAmountInput(String(item.amount));
                    if (item.note && !noteInput.trim()) {
                      setNoteInput(item.note);
                    }
                  }}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-blue-700 border border-slate-200 hover:border-blue-200 text-xs font-medium text-slate-700 transition-colors tabular-nums"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="custom-dues-note"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Açıklama (Opsiyonel)
            </label>
            <input
              id="custom-dues-note"
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Örn: Ay ortasında başladı, kardeş indirimi..."
              className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <label className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 flex items-center gap-2.5 cursor-pointer select-none text-xs font-semibold text-slate-800">
            <input
              type="checkbox"
              checked={markPaid}
              onChange={(e) => setMarkPaid(e.target.checked)}
              className="w-4 h-4 rounded accent-emerald-600 cursor-pointer"
            />
            <span>{monthLabel} aidatı ödendi olarak işaretle</span>
          </label>

          {/* Actions */}
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            {currentRecord?.isCustomAmount ? (
              <button
                type="button"
                onClick={handleResetStandard}
                className="min-h-[42px] px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Standarta Dön</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 rounded-xl transition-colors"
              >
                Vazgeç
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl transition-colors shadow-xs whitespace-nowrap"
              >
                Tutarı Kaydet
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

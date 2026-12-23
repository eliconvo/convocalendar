import type { Currency } from '../utils/preferences';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarPlus,
  CheckCircle2,
  Download,
  Minus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { BillCadence, BillCategory, BillStatus, FamilyBill } from '../types/family';
import {
  addDateCadence,
  billsToCsv,
  computeBillComparison,
  formatCurrencyCents,
  getTodayDateKey,
  summarizeMonthlyBills,
  validateBillInput,
} from '../utils/familyLogic';

interface BillsViewProps {
  currency: Currency;
  bills: FamilyBill[];
  onAddBill: (bill: Omit<FamilyBill, 'id' | 'authorId'>) => void;
  onEditBill?: (bill: FamilyBill) => void;
  onDeleteBill?: (billId: string) => void;
  onMarkPaid: (billId: string) => void;
  defaultReminderDaysBefore?: number;
}

export const BillsView: React.FC<BillsViewProps> = ({
  bills,
  currency,
  onAddBill,
  onEditBill,
  onDeleteBill,
  onMarkPaid,
  defaultReminderDaysBefore = 5,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | BillStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingBill, setEditingBill] = useState<FamilyBill | null>(null);

  const [title, setTitle] = useState('');
  const [provider, setProvider] = useState('');
  const [category, setCategory] = useState<BillCategory>('utility');
  const [amountDollars, setAmountDollars] = useState('');
  const [previousDollars, setPreviousDollars] = useState('');
  const [dueDate, setDueDate] = useState(() => getTodayDateKey());
  const [cadence, setCadence] = useState<BillCadence>('monthly');
  const [autoPay, setAutoPay] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!showAddModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowAddModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAddModal]);

  const summary = useMemo(() => summarizeMonthlyBills(bills), [bills]);

  const annualizedRunRateCents = useMemo(() => {
    return bills.reduce((acc, bill) => {
      if (bill.cadence === 'annual') return acc + bill.amountCents;
      if (bill.cadence === 'quarterly') return acc + bill.amountCents * 4;
      return acc + bill.amountCents * 12;
    }, 0);
  }, [bills]);

  const filteredBills = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bills.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.provider.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q)
      );
    });
  }, [bills, statusFilter, searchQuery]);

  const maxAmountForChart = useMemo(() => {
    let maxVal = 10000;
    for (const b of filteredBills) {
      maxVal = Math.max(maxVal, b.amountCents, b.previousAmountCents);
    }
    return maxVal;
  }, [filteredBills]);

  const openAddModal = () => {
    setEditingBill(null);
    setTitle('');
    setProvider('');
    setCategory('utility');
    setAmountDollars('');
    setPreviousDollars('');
    setDueDate(getTodayDateKey());
    setCadence('monthly');
    setAutoPay(false);
    setFormError(null);
    setShowAddModal(true);
  };

  const openEditModal = (bill: FamilyBill) => {
    setEditingBill(bill);
    setTitle(bill.title);
    setProvider(bill.provider);
    setCategory(bill.category);
    setAmountDollars((bill.amountCents / 100).toFixed(2));
    setPreviousDollars((bill.previousAmountCents / 100).toFixed(2));
    setDueDate(bill.dueDate);
    setCadence(bill.cadence);
    setAutoPay(bill.autoPay);
    setFormError(null);
    setShowAddModal(true);
  };

  const handleCreateNextCycle = (bill: FamilyBill) => {
    const nextDue = addDateCadence(bill.dueDate, bill.cadence, 1);
    onAddBill({
      title: bill.title,
      provider: bill.provider,
      category: bill.category,
      amountCents: bill.amountCents,
      previousAmountCents: bill.amountCents,
      dueDate: nextDue,
      cadence: bill.cadence,
      status: 'pending',
      reminderDaysBefore: bill.reminderDaysBefore,
      autoPay: bill.autoPay,
    });
  };

  const handleExportCsv = () => {
    const csvContent = billsToCsv(filteredBills, currency);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'convocalendar-bills.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleSubmitBill = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateBillInput({
      title,
      provider,
      amountDollars,
      previousDollars,
      dueDate,
    });
    if (err) {
      setFormError(err);
      return;
    }
    const amountCents = Math.round(Number(amountDollars) * 100);
    const previousAmountCents = Math.round(Number(previousDollars || '0') * 100);
    if (editingBill && onEditBill) {
      onEditBill({
        ...editingBill,
        title: title.trim(),
        provider: provider.trim(),
        category,
        amountCents,
        previousAmountCents,
        dueDate,
        cadence,
        autoPay,
      });
    } else {
      onAddBill({
        title: title.trim(),
        provider: provider.trim(),
        category,
        amountCents,
        previousAmountCents,
        dueDate,
        cadence,
        status: 'pending',
        reminderDaysBefore: defaultReminderDaysBefore,
        autoPay,
      });
    }
    setTitle('');
    setProvider('');
    setAmountDollars('');
    setPreviousDollars('');
    setFormError(null);
    setEditingBill(null);
    setShowAddModal(false);
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">Current Cycle Total</p>
          <p className="text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono-nums">
            {formatCurrencyCents(summary.currentTotalCents, currency)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-nums">
            Est. {formatCurrencyCents(annualizedRunRateCents, currency)} / yr
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">Previous Billing Cycle</p>
          <p className="text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono-nums">
            {formatCurrencyCents(summary.previousTotalCents, currency)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">Cycle-over-Cycle Variance</p>
          <p
            className={`text-2xl font-semibold font-mono-nums ${
              summary.overallDeltaPercent > 0
                ? 'text-amber-700 dark:text-amber-400'
                : summary.overallDeltaPercent < 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {summary.overallDeltaPercent > 0 ? '+' : ''}
            {summary.overallDeltaPercent.toFixed(1)}%
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">Remaining Unpaid</p>
          <p className="text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono-nums">
            {formatCurrencyCents(summary.pendingCents, currency)}
          </p>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filter bills by status"
          >
            {(['all', 'pending', 'overdue', 'paid'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-medium capitalize transition-colors cursor-pointer ${
                  statusFilter === st
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {st === 'all' ? 'All Bills' : st}
              </button>
            ))}
          </div>

          <div className="relative min-w-[200px] sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Search recurring bills"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search bills or providers..."
              className="w-full pl-8 pr-3 py-1.5 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredBills.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Recurring Bill</span>
          </button>
        </div>
      </div>

      {/* Main Split: Bill Comparison Chart + Ledger Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Comparison vs. Previous Billing
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Teal bar shows current cycle; slate bar shows prior billing statement.
            </p>
          </div>

          <div className="space-y-4">
            {filteredBills.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                No bills match the current filter.
              </p>
            ) : (
              filteredBills.map((bill) => {
              const comp = computeBillComparison(bill.amountCents, bill.previousAmountCents, currency);
              const currPct = Math.max(4, Math.round((bill.amountCents / maxAmountForChart) * 100));
              const prevPct = Math.max(
                4,
                Math.round((bill.previousAmountCents / maxAmountForChart) * 100),
              );
              return (
                <div key={`chart-${bill.id}`} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {bill.title}
                    </span>
                    <span
                      className={`font-mono-nums inline-flex items-center gap-1 shrink-0 ${
                        comp.direction === 'up'
                          ? 'text-amber-700 dark:text-amber-400'
                          : comp.direction === 'down'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {comp.direction === 'up' ? (
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      ) : comp.direction === 'down' ? (
                        <ArrowDownRight className="w-3.5 h-3.5" />
                      ) : (
                        <Minus className="w-3.5 h-3.5" />
                      )}
                      {comp.formattedDelta}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="w-12 text-[11px] text-slate-500 dark:text-slate-400">
                        Current
                      </span>
                      <div className="flex-1 h-2.5 bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
                        <div
                          className="h-full bg-teal-700 dark:bg-teal-500 rounded-sm"
                          style={{ width: `${currPct}%` }}
                        />
                      </div>
                      <span className="w-16 text-right text-[11px] font-mono-nums text-slate-800 dark:text-slate-200">
                        {formatCurrencyCents(bill.amountCents, currency)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-12 text-[11px] text-slate-400 dark:text-slate-500">
                        Prior
                      </span>
                      <div className="flex-1 h-2 bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
                        <div
                          className="h-full bg-slate-400 dark:bg-slate-500 rounded-sm"
                          style={{ width: `${prevPct}%` }}
                        />
                      </div>
                      <span className="w-16 text-right text-[11px] font-mono-nums text-slate-500 dark:text-slate-400">
                        {formatCurrencyCents(bill.previousAmountCents, currency)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
            )}
          </div>
        </section>

        <section className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Recurring Utilities &amp; Subscriptions
            </h2>
            <span className="text-xs font-mono-nums text-slate-500 dark:text-slate-400">
              {filteredBills.length} items
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-800/50">
                  <th className="py-3 px-4 font-medium">Bill &amp; Provider</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Due Date</th>
                  <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Current</th>
                  <th className="py-3 px-4 font-medium text-right whitespace-nowrap">vs Prior</th>
                  <th className="py-3 px-4 font-medium whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filteredBills.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400"
                    >
                      No bills match your filter.
                    </td>
                  </tr>
                ) : (
                  filteredBills.map((bill) => {
                    const comp = computeBillComparison(bill.amountCents, bill.previousAmountCents, currency);
                    return (
                      <tr
                        key={bill.id}
                        className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40"
                      >
                        <td className="py-3.5 px-4">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {bill.title}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {bill.provider} · {bill.cadence}
                            {bill.autoPay ? ' · Auto-pay' : ''}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 font-mono-nums text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {bill.dueDate}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-nums font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatCurrencyCents(bill.amountCents, currency)}
                        </td>
                        <td
                          className={`py-3.5 px-4 text-right font-mono-nums text-xs whitespace-nowrap ${
                            comp.direction === 'up'
                              ? 'text-amber-700 dark:text-amber-400'
                              : comp.direction === 'down'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {comp.direction === 'up' ? '+' : ''}
                          {comp.percentChange.toFixed(1)}%
                        </td>
                        <td className="py-3.5 px-4 text-xs font-medium whitespace-nowrap">
                          <span
                            className={
                              bill.status === 'paid'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : bill.status === 'overdue'
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : 'text-amber-700 dark:text-amber-400'
                            }
                          >
                            {bill.status === 'paid'
                              ? 'Paid'
                              : bill.status === 'overdue'
                                ? 'Overdue'
                                : 'Pending'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {bill.status !== 'paid' ? (
                              <button
                                type="button"
                                onClick={() => onMarkPaid(bill.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                                <span>Mark Paid</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleCreateNextCycle(bill)}
                                title="Create next billing cycle"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/60 transition-colors whitespace-nowrap cursor-pointer"
                              >
                                <CalendarPlus className="w-3.5 h-3.5" />
                                <span>Next Cycle</span>
                              </button>
                            )}
                            {onEditBill ? (
                              <button
                                type="button"
                                onClick={() => openEditModal(bill)}
                                aria-label={`Edit bill ${bill.title}`}
                                className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-md text-slate-400 dark:text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            ) : null}
                            {onDeleteBill ? (
                              <button
                                type="button"
                                onClick={() => onDeleteBill(bill.id)}
                                aria-label={`Delete bill ${bill.title}`}
                                className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-md text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Add Bill Modal */}
      {showAddModal ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 dark:bg-black/65 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-bill-title"
        >
          <form
            onSubmit={handleSubmitBill}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3
                id="add-bill-title"
                className="text-lg font-semibold text-slate-900 dark:text-slate-100"
              >
                {editingBill ? 'Edit Recurring Bill' : 'Add Recurring Bill'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Close add bill modal"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {formError ? (
              <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 rounded-lg p-2.5">
                {formError}
              </p>
            ) : null}
            <div className="space-y-1.5">
              <label
                htmlFor="bill-title-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Bill Name
              </label>
              <input
                id="bill-title-input"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Solar & Electric Utility"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="bill-provider-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Provider
                </label>
                <input
                  id="bill-provider-input"
                  type="text"
                  value={provider}
                  onChange={(e) => setProvider(e.target.value)}
                  placeholder="e.g., PG&E"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="bill-category-select"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Category
                </label>
                <select
                  id="bill-category-select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as BillCategory)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-950"
                >
                  <option value="utility">Utility</option>
                  <option value="subscription">Subscription</option>
                  <option value="housing">Housing</option>
                  <option value="insurance">Insurance</option>
                  <option value="school">School</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="bill-current-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Current Amount ({currency})
                </label>
                <input
                  id="bill-current-input"
                  type="number"
                  step="0.01"
                  value={amountDollars}
                  onChange={(e) => setAmountDollars(e.target.value)}
                  placeholder="142.50"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-nums text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="bill-previous-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Previous Amount ({currency})
                </label>
                <input
                  id="bill-previous-input"
                  type="number"
                  step="0.01"
                  value={previousDollars}
                  onChange={(e) => setPreviousDollars(e.target.value)}
                  placeholder="128.00"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-nums text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="bill-due-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Due Date
                </label>
                <input
                  id="bill-due-input"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-nums text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="bill-cadence-select"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Cadence
                </label>
                <select
                  id="bill-cadence-select"
                  value={cadence}
                  onChange={(e) => setCadence(e.target.value as BillCadence)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-950"
                >
                  <option value="monthly">Monthly</option>
                  <option value="quarterly">Quarterly</option>
                  <option value="annual">Annual</option>
                </select>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="bill-autopay-check"
                type="checkbox"
                checked={autoPay}
                onChange={(e) => setAutoPay(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-700"
              />
              <label
                htmlFor="bill-autopay-check"
                className="text-xs text-slate-700 dark:text-slate-300"
              >
                Auto-pay enabled
              </label>
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 min-h-[40px] rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 cursor-pointer"
              >
                {editingBill ? 'Update Bill' : 'Save Bill'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
};

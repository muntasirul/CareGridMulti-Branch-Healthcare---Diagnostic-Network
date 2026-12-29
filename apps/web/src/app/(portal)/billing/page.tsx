'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Banknote, Percent, RotateCcw } from 'lucide-react';
import { useAuth } from '@/providers/auth-provider';
import { useToast } from '@/providers/toast-provider';
import { apiRequest, generateIdempotencyKey } from '@/lib/api';
import { formatCurrency, formatDateTime } from '@/lib/format';
import {
  Button,
  Modal,
  PageHeader,
  Panel,
  StatusBadge,
} from '@/components/ui/primitives';

export default function BillingLedgerPage() {
  const { user } = useAuth();
  const { pushToast } = useToast();

  const [invoices, setInvoices] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [searchQ, setSearchQ] = useState('');

  // Payment Modal
  const [payingInvoice, setPayingInvoice] = useState<any | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('CARD');
  const [payRef, setPayRef] = useState('');
  const [payReason, setPayReason] = useState('');

  // Discount Modal
  const [discountInvoice, setDiscountInvoice] = useState<any | null>(null);
  const [discountAmount, setDiscountAmount] = useState('');
  const [discountReason, setDiscountReason] = useState('');

  // Refund Modal
  const [refundInvoice, setRefundInvoice] = useState<any | null>(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundMethod, setRefundMethod] = useState('CASH');
  const [refundReason, setRefundReason] = useState('');

  const loadInvoices = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      if (searchQ.trim()) params.set('q', searchQ.trim());
      const data = await apiRequest<any[]>(`/billing/invoices?${params.toString()}`);
      setInvoices(data);
    } catch {
      // ignore
    }
  }, [statusFilter, searchQ]);

  useEffect(() => {
    void loadInvoices();
  }, [loadInvoices]);

  async function submitPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payingInvoice) return;
    try {
      const res = await apiRequest(`/billing/invoices/${payingInvoice.id}/payments`, {
        method: 'POST',
        idempotencyKey: generateIdempotencyKey('pay'),
        body: {
          amount: Number(payAmount),
          method: payMethod,
          externalRef: payRef.trim() || undefined,
          reason: payReason.trim() || undefined,
        },
      });
      pushToast({
        tone: 'success',
        title: `Receipt Posted — ${res.transaction.receiptNumber}`,
        description: `Remaining balance: ${formatCurrency(res.invoice.balanceDue)}`,
      });
      setPayingInvoice(null);
      setPayAmount('');
      setPayRef('');
      setPayReason('');
      await loadInvoices();
    } catch (err: any) {
      pushToast({ tone: 'error', title: 'Payment rejected', description: err?.message });
    }
  }

  async function submitDiscount(e: React.FormEvent) {
    e.preventDefault();
    if (!discountInvoice) return;
    try {
      await apiRequest(`/billing/invoices/${discountInvoice.id}/discounts`, {
        method: 'POST',
        body: {
          expectedVersion: discountInvoice.version,
          discountAmount: Number(discountAmount),
          reason: discountReason,
        },
      });
      pushToast({ tone: 'success', title: 'Discount applied and audited' });
      setDiscountInvoice(null);
      setDiscountAmount('');
      setDiscountReason('');
      await loadInvoices();
    } catch (err: any) {
      pushToast({ tone: 'error', title: 'Discount rejected', description: err?.message });
    }
  }

  async function submitRefund(e: React.FormEvent) {
    e.preventDefault();
    if (!refundInvoice) return;
    try {
      const res = await apiRequest(`/billing/invoices/${refundInvoice.id}/refunds`, {
        method: 'POST',
        idempotencyKey: generateIdempotencyKey('ref'),
        body: {
          amount: Number(refundAmount),
          method: refundMethod,
          reason: refundReason,
        },
      });
      pushToast({
        tone: 'success',
        title: `Refund Processed — ${res.transaction.receiptNumber}`,
        description: `Posted to immutable ledger with audit trail.`,
      });
      setRefundInvoice(null);
      setRefundAmount('');
      setRefundReason('');
      await loadInvoices();
    } catch (err: any) {
      pushToast({ tone: 'error', title: 'Refund rejected', description: err?.message });
    }
  }

  return (
    <div>
      <PageHeader
        title="Billing & Transactional Financial Ledger"
        subtitle="Row-locked ACID partial payments, role-capped discounts, outstanding balances, and idempotent refunds."
      />

      <Panel className="p-4 mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {['', 'UNPAID', 'PARTIALLY_PAID', 'PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'].map(
            (st) => (
              <button
                key={st || 'ALL'}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={statusFilter === st ? 'cg-pill-chip-active' : 'cg-pill-chip'}
              >
                {st ? st.replace(/_/g, ' ') : 'All Invoices'}
              </button>
            ),
          )}
        </div>
        <input
          id="billing-search-input"
          name="billingSearch"
          aria-label="Search invoice number, patient name, or MRN"
          value={searchQ}
          onChange={(e) => setSearchQ(e.target.value)}
          placeholder="Search invoice #, patient name, MRN…"
          className="rounded-full border border-line-strong px-4 py-2 text-xs bg-white w-full sm:w-64 focus:border-clinical-600 focus:outline-none"
        />
      </Panel>

      <div className="space-y-5">
        {invoices.map((inv) => {
          const refundable = Math.max(
            0,
            Number(inv.paidAmount) - Number(inv.refundedAmount),
          );
          return (
            <Panel key={inv.id} className="overflow-hidden">
              <div className="cg-panel-header flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="font-mono text-sm font-semibold text-clinical-800">
                      {inv.invoiceNumber}
                    </span>
                    <StatusBadge status={inv.status} />
                    <span className="font-mono text-[11px] text-ink-muted">v{inv.version}</span>
                  </div>
                  <p className="text-xs text-ink-secondary mt-1">
                    <strong className="font-semibold text-clinical-800">
                      {inv.patient?.fullName}
                    </strong>{' '}
                    <span className="font-mono text-clinical-600">({inv.patient?.mrn})</span> •{' '}
                    {inv.branch?.name} • {formatDateTime(inv.createdAt)}
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {Number(inv.balanceDue) > 0 && (
                    <>
                      <Button
                        size="sm"
                        onClick={() => {
                          setPayingInvoice(inv);
                          setPayAmount(String(Number(inv.balanceDue)));
                        }}
                      >
                        <Banknote className="h-3.5 w-3.5" />
                        Collect Payment
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setDiscountInvoice(inv);
                          setDiscountAmount(String(Number(inv.discountAmount)));
                          setDiscountReason(inv.discountReason || '');
                        }}
                      >
                        <Percent className="h-3.5 w-3.5" />
                        Discount
                      </Button>
                    </>
                  )}
                  {user?.role === 'SUPER_ADMIN' && refundable > 0 && (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        setRefundInvoice(inv);
                        setRefundAmount(String(refundable));
                      }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Issue Refund
                    </Button>
                  )}
                </div>
              </div>

              <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
                {/* Line Items */}
                <div className="lg:col-span-7 space-y-2.5">
                  <p className="cg-kicker">Billable Line Items</p>
                  <div className="border border-line rounded-xl divide-y divide-line overflow-hidden">
                    {inv.lineItems?.map((li: any) => (
                      <div key={li.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <span className="font-mono text-[10px] font-semibold text-clinical-600 mr-2">
                            [{li.itemType}]
                          </span>
                          <span className="text-ink">{li.description}</span>
                        </div>
                        <span className="font-mono font-semibold text-clinical-800 tabular-nums">
                          {formatCurrency(li.lineTotal)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Totals & Immutable Transaction Ledger */}
                <div className="lg:col-span-5 space-y-3">
                  <div className="rounded-xl border border-line bg-canvas p-4 space-y-1.5 font-mono">
                    <div className="flex justify-between">
                      <span className="text-ink-muted">Subtotal</span>
                      <span>{formatCurrency(inv.subtotal)}</span>
                    </div>
                    {Number(inv.discountAmount) > 0 && (
                      <div className="flex justify-between text-[#8A5A00]">
                        <span>Discount</span>
                        <span>- {formatCurrency(inv.discountAmount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-semibold text-clinical-800 border-t border-line pt-1.5">
                      <span>Net Total</span>
                      <span>{formatCurrency(inv.netTotal)}</span>
                    </div>
                    <div className="flex justify-between text-[#1B7F55]">
                      <span>Paid</span>
                      <span>{formatCurrency(inv.paidAmount)}</span>
                    </div>
                    {Number(inv.refundedAmount) > 0 && (
                      <div className="flex justify-between text-[#B42318]">
                        <span>Refunded</span>
                        <span>{formatCurrency(inv.refundedAmount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-bold text-clinical-800 border-t border-line pt-1.5">
                      <span>Balance Due</span>
                      <span>{formatCurrency(inv.balanceDue)}</span>
                    </div>
                  </div>

                  {inv.transactions?.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="cg-kicker">
                        Immutable Ledger Entries ({inv.transactions.length})
                      </p>
                      {inv.transactions.map((tx: any) => (
                        <div
                          key={tx.id}
                          className="flex items-center justify-between border border-line rounded-xl px-3.5 py-2 bg-white"
                        >
                          <div>
                            <span
                              className={`font-mono font-semibold ${
                                tx.type === 'REFUND' ? 'text-[#B42318]' : 'text-[#1B7F55]'
                              }`}
                            >
                              {tx.type} • {tx.receiptNumber}
                            </span>
                            <p className="text-[10px] text-ink-muted">
                              {tx.method} • {tx.recordedBy?.fullName} • {formatDateTime(tx.createdAt)}
                            </p>
                          </div>
                          <span className="font-mono font-semibold text-clinical-800 tabular-nums shrink-0 whitespace-nowrap ml-2">
                            {tx.type === 'REFUND' ? '-' : '+'}
                            {formatCurrency(tx.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </Panel>
          );
        })}
      </div>

      {/* Collect Partial / Full Payment Modal */}
      <Modal
        open={Boolean(payingInvoice)}
        onClose={() => setPayingInvoice(null)}
        title={`Collect Payment — ${payingInvoice?.invoiceNumber || ''}`}
        subtitle="Uses PostgreSQL row lock (FOR UPDATE) + Idempotency-Key so partial payments never double-post."
      >
        <form onSubmit={submitPayment} className="space-y-4">
          <div className="text-xs font-mono bg-canvas border border-line rounded-xl p-3.5 flex justify-between">
            <span className="text-ink-muted">Remaining Balance Due</span>
            <strong className="text-clinical-800">{formatCurrency(payingInvoice?.balanceDue)}</strong>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="pay-amount" className="cg-label">
                Amount (BDT)
              </label>
              <input
                id="pay-amount"
                name="payAmount"
                type="number"
                step="0.01"
                min={1}
                max={Number(payingInvoice?.balanceDue || 0)}
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="cg-input font-mono"
              />
            </div>
            <div>
              <label htmlFor="pay-method" className="cg-label">
                Method
              </label>
              <select
                id="pay-method"
                name="payMethod"
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
                className="cg-select w-full"
              >
                <option value="CASH">Cash</option>
                <option value="CARD">Card (POS)</option>
                <option value="MOBILE_BANKING">Mobile Banking (bKash/Nagad)</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="INSURANCE">Insurance</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="pay-ref" className="cg-label">
              POS / Transaction Reference (Optional)
            </label>
            <input
              id="pay-ref"
              name="payRef"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              className="cg-input-sm w-full font-mono"
            />
          </div>
          <div>
            <label htmlFor="pay-reason" className="cg-label">
              Note (Optional)
            </label>
            <input
              id="pay-reason"
              name="payReason"
              value={payReason}
              onChange={(e) => setPayReason(e.target.value)}
              placeholder="e.g. Partial settlement prior to report collection"
              className="cg-input-sm w-full"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-line">
            <Button type="button" variant="secondary" onClick={() => setPayingInvoice(null)}>
              Cancel
            </Button>
            <Button type="submit">Post Payment Receipt</Button>
          </div>
        </form>
      </Modal>

      {/* Apply Discount Modal */}
      <Modal
        open={Boolean(discountInvoice)}
        onClose={() => setDiscountInvoice(null)}
        title={`Apply Discount — ${discountInvoice?.invoiceNumber || ''}`}
        subtitle="Receptionists may apply up to 15% of subtotal; Super Admins have full authority."
      >
        <form onSubmit={submitDiscount} className="space-y-4">
          <div>
            <label htmlFor="discount-amount" className="cg-label">
              Discount Amount (BDT)
            </label>
            <input
              id="discount-amount"
              name="discountAmount"
              type="number"
              min={0}
              max={Number(discountInvoice?.subtotal || 0)}
              required
              value={discountAmount}
              onChange={(e) => setDiscountAmount(e.target.value)}
              className="cg-input font-mono"
            />
          </div>
          <div>
            <label htmlFor="discount-reason" className="cg-label">
              Mandatory Discount Justification
            </label>
            <input
              id="discount-reason"
              name="discountReason"
              required
              minLength={5}
              value={discountReason}
              onChange={(e) => setDiscountReason(e.target.value)}
              placeholder="e.g. Senior citizen courtesy tier"
              className="cg-input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-line">
            <Button type="button" variant="secondary" onClick={() => setDiscountInvoice(null)}>
              Cancel
            </Button>
            <Button type="submit">Apply Discount</Button>
          </div>
        </form>
      </Modal>

      {/* Issue Refund Modal (Super Admin) */}
      <Modal
        open={Boolean(refundInvoice)}
        onClose={() => setRefundInvoice(null)}
        title={`Issue Refund — ${refundInvoice?.invoiceNumber || ''}`}
        subtitle="Appends an immutable REFUND ledger entry and records an executive audit entry."
      >
        <form onSubmit={submitRefund} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="refund-amount" className="cg-label">
                Refund Amount (BDT)
              </label>
              <input
                id="refund-amount"
                name="refundAmount"
                type="number"
                min={1}
                required
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                className="cg-input font-mono"
              />
            </div>
            <div>
              <label htmlFor="refund-method" className="cg-label">
                Method
              </label>
              <select
                id="refund-method"
                name="refundMethod"
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value)}
                className="cg-select w-full"
              >
                <option value="CASH">Cash</option>
                <option value="CARD">Card Reversal</option>
                <option value="MOBILE_BANKING">Mobile Banking</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="refund-reason" className="cg-label">
              Mandatory Refund Reason
            </label>
            <input
              id="refund-reason"
              name="refundReason"
              required
              minLength={5}
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="e.g. Cancelled diagnostic test prior to sample collection"
              className="cg-input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-line">
            <Button type="button" variant="secondary" onClick={() => setRefundInvoice(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger">
              Confirm Refund
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

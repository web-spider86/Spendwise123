import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Upload } from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { PremiumGate } from '../components/PremiumGate';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../utils/api';
import { formatMoney } from '../utils/currencies';

interface ReportResponse {
  month: string;
  totalSpent: number;
  count: number;
  byCategory: Array<{ category: string; kind: string; total: number; count: number }>;
  expenses: Array<{
    id: number;
    date: string;
    merchant: string;
    note: string;
    amount: number;
    category_name: string;
    account_name: string;
    worth_it: string | null;
  }>;
}

function parseCsvText(text: string): string[][] {
  const lines = text.trim().split(/\r?\n/);
  return lines.map((line) => {
    const row: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        row.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    row.push(current.trim());
    return row;
  });
}

export const ReportsPage: React.FC = () => {
  const { user, accounts, dataVersion, notifyDataChanged, pushToast } = useApp();
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [report, setReport] = useState<ReportResponse | null>(null);

  // CSV Column Mapping State
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRows, setCsvRows] = useState<string[][]>([]);
  const [colDate, setColDate] = useState(0);
  const [colMerchant, setColMerchant] = useState(1);
  const [colAmount, setColAmount] = useState(2);
  const [colNote, setColNote] = useState(-1);
  const [importAccountId, setImportAccountId] = useState<number>(0);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    if (!importAccountId && accounts[0]) setImportAccountId(accounts[0].id);
  }, [accounts, importAccountId]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch<ReportResponse>(`/api/reports/monthly?month=${month}`);
        if (active) setReport(res);
      } catch (err) {
        if (active) pushToast(err instanceof Error ? err.message : 'Failed to load report', 'error');
      }
    })();
    return () => {
      active = false;
    };
  }, [month, dataVersion, pushToast]);

  const currency = user?.currency || 'PKR';

  const exportCsv = () => {
    if (!report) return;
    const header = ['Date', 'Merchant', 'Category', 'Account', 'Amount', 'Currency', 'WorthIt', 'Note'];
    const lines = [
      header.join(','),
      ...report.expenses.map((e) =>
        [
          e.date,
          `"${(e.merchant || '').replace(/"/g, '""')}"`,
          `"${e.category_name}"`,
          `"${e.account_name}"`,
          e.amount,
          currency,
          e.worth_it || '',
          `"${(e.note || '').replace(/"/g, '""')}"`,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `spendwise-report-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('CSV exported', 'success');
  };

  const exportPdf = () => {
    if (!report) return;
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text(`SpendWise Monthly Report — ${month}`, 14, 18);
    doc.setFontSize(10);
    doc.text(
      `Account holder: ${user?.name || ''} · Total Spent: ${formatMoney(report.totalSpent, currency)} · Transactions: ${report.count}`,
      14,
      26
    );

    autoTable(doc, {
      startY: 32,
      head: [['Category', 'Kind', 'Transactions', 'Total']],
      body: report.byCategory.map((c) => [
        c.category,
        c.kind,
        String(c.count),
        formatMoney(c.total, currency),
      ]),
    });

    const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 80;
    autoTable(doc, {
      startY: finalY + 10,
      head: [['Date', 'Merchant', 'Category', 'Amount']],
      body: report.expenses.slice(0, 60).map((e) => [
        e.date,
        e.merchant,
        e.category_name,
        formatMoney(e.amount, currency),
      ]),
    });

    doc.save(`spendwise-report-${month}.pdf`);
    pushToast('PDF report downloaded', 'success');
  };

  const handleCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseCsvText(String(reader.result || ''));
      if (parsed.length < 2) {
        pushToast('CSV needs a header row and at least 1 data row.', 'error');
        return;
      }
      const headers = parsed[0];
      setCsvHeaders(headers);
      setCsvRows(parsed.slice(1).filter((r) => r.some((cell) => cell.length > 0)));
      // Smart column auto-guess
      const findIdx = (patterns: RegExp, fallback: number) => {
        const idx = headers.findIndex((h) => patterns.test(h));
        return idx >= 0 ? idx : Math.min(fallback, headers.length - 1);
      };
      setColDate(findIdx(/date|time/i, 0));
      setColMerchant(findIdx(/merchant|desc|payee|title|name/i, 1));
      setColAmount(findIdx(/amount|amt|debit|value|total/i, 2));
      setColNote(headers.findIndex((h) => /note|memo/i.test(h)));
    };
    reader.readAsText(file);
  };

  const commitCsvImport = async () => {
    if (!importAccountId || csvRows.length === 0) return;
    const mapped = csvRows
      .map((r) => {
        const rawDate = (r[colDate] || '').trim();
        let dateIso = new Date().toISOString().slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
          dateIso = rawDate;
        } else {
          const parsedDate = new Date(rawDate);
          if (!Number.isNaN(parsedDate.getTime())) {
            dateIso = parsedDate.toISOString().slice(0, 10);
          }
        }
        const rawAmt = (r[colAmount] || '').replace(/[^0-9.-]/g, '');
        const amt = Math.abs(Number(rawAmt));
        const merchant = (r[colMerchant] || 'Imported Expense').trim();
        const note = colNote >= 0 ? (r[colNote] || '').trim() : '';
        return { date: dateIso, amount: amt, merchant, note };
      })
      .filter((row) => row.amount > 0 && row.merchant.length > 0);

    if (mapped.length === 0) {
      pushToast('No valid rows found with positive amounts.', 'error');
      return;
    }

    setImporting(true);
    try {
      const res = await apiFetch<{ imported: number }>('/api/import/csv', {
        method: 'POST',
        body: JSON.stringify({ account_id: importAccountId, rows: mapped }),
      });
      setCsvHeaders([]);
      setCsvRows([]);
      notifyDataChanged();
      pushToast(`Imported & auto-categorized ${res.imported} expenses!`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Import failed', 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <PremiumGate
      featureName="Reports, CSV/PDF Exports & Bulk Import"
      description="Download formatted monthly PDF & CSV expense reports, or bulk-import bank statements with interactive column mapping."
    >
      <div className="space-y-6">
        {/* Monthly Report Header */}
        <div className="sw-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <label className="text-xs font-semibold sw-muted">Report Month</label>
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="rounded-xl border sw-border sw-surface-alt px-3 py-2 text-sm font-mono-num"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border sw-border sw-surface-alt px-3.5 py-2 text-xs font-semibold cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" /> Export CSV
            </button>
            <button
              type="button"
              onClick={exportPdf}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold sw-btn-primary cursor-pointer"
            >
              <FileText className="w-4 h-4" /> Export PDF
            </button>
          </div>
        </div>

        {/* Summary & Category Table */}
        {report && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="sw-card rounded-2xl p-5 space-y-3">
              <div className="text-xs font-semibold sw-muted">Monthly Snapshot ({month})</div>
              <div className="text-3xl font-extrabold font-mono-num">
                {formatMoney(report.totalSpent, currency)}
              </div>
              <div className="text-xs sw-muted">{report.count} logged transactions</div>
              <div className="divide-y sw-border pt-2">
                {report.byCategory.map((c) => (
                  <div key={c.category} className="py-2 flex justify-between text-xs">
                    <span>
                      {c.category} · <span className="sw-muted">{c.count}x</span>
                    </span>
                    <span className="font-mono-num font-semibold">{formatMoney(c.total, currency)}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* CSV Import with Column Mapping */}
            <div className="sw-card rounded-2xl p-5 lg:col-span-2 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold">CSV Import &amp; Column Mapping</h2>
                  <p className="text-xs sw-muted">
                    Upload any bank or wallet CSV and map columns; SpendWise auto-categorizes merchants on import.
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold sw-btn-primary cursor-pointer">
                  <Upload className="w-4 h-4" /> Choose CSV
                  <input type="file" accept=".csv,text/csv" onChange={handleCsvFile} className="hidden" />
                </label>
              </div>

              {csvHeaders.length > 0 ? (
                <div className="space-y-4 pt-2 border-t sw-border">
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold sw-muted mb-1">Date Column</label>
                      <select
                        value={colDate}
                        onChange={(e) => setColDate(Number(e.target.value))}
                        className="w-full rounded-lg border sw-border sw-surface-alt px-2 py-1.5 text-xs"
                      >
                        {csvHeaders.map((h, i) => (
                          <option key={h + i} value={i}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold sw-muted mb-1">Merchant Column</label>
                      <select
                        value={colMerchant}
                        onChange={(e) => setColMerchant(Number(e.target.value))}
                        className="w-full rounded-lg border sw-border sw-surface-alt px-2 py-1.5 text-xs"
                      >
                        {csvHeaders.map((h, i) => (
                          <option key={h + i} value={i}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold sw-muted mb-1">Amount Column</label>
                      <select
                        value={colAmount}
                        onChange={(e) => setColAmount(Number(e.target.value))}
                        className="w-full rounded-lg border sw-border sw-surface-alt px-2 py-1.5 text-xs"
                      >
                        {csvHeaders.map((h, i) => (
                          <option key={h + i} value={i}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold sw-muted mb-1">Note (optional)</label>
                      <select
                        value={colNote}
                        onChange={(e) => setColNote(Number(e.target.value))}
                        className="w-full rounded-lg border sw-border sw-surface-alt px-2 py-1.5 text-xs"
                      >
                        <option value={-1}>None</option>
                        {csvHeaders.map((h, i) => (
                          <option key={h + i} value={i}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold sw-muted mb-1">Target Account</label>
                      <select
                        value={importAccountId}
                        onChange={(e) => setImportAccountId(Number(e.target.value))}
                        className="w-full rounded-lg border sw-border sw-surface-alt px-2 py-1.5 text-xs"
                      >
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Preview */}
                  <div className="rounded-xl border sw-border overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="sw-surface-alt">
                        <tr>
                          <th className="text-left p-2">Date</th>
                          <th className="text-left p-2">Merchant</th>
                          <th className="text-right p-2">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y sw-border">
                        {csvRows.slice(0, 5).map((r, idx) => (
                          <tr key={idx}>
                            <td className="p-2 font-mono-num">{r[colDate]}</td>
                            <td className="p-2">{r[colMerchant]}</td>
                            <td className="p-2 text-right font-mono-num">{r[colAmount]}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-xs sw-muted">{csvRows.length} rows ready</span>
                    <button
                      type="button"
                      disabled={importing}
                      onClick={commitCsvImport}
                      className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold sw-btn-primary cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {importing ? 'Importing...' : `Import ${csvRows.length} Rows`}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl sw-surface-alt p-6 text-center text-xs sw-muted">
                  Sample CSV format: <span className="font-mono-num">date,merchant,amount,note</span> (e.g.{' '}
                  <span className="font-mono-num">2026-12-01,Careem,650,Ride</span>)
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </PremiumGate>
  );
};

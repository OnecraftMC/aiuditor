"use client";

import { useEffect, useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import type { EnvStatus } from "@/lib/types";

type Model = { id: string; ownedBy: string | null };

export function ModelPickerModal({ open, onClose, status, selectedModels, onSave }: { open: boolean; onClose: () => void; status: EnvStatus | null; selectedModels: string[]; onSave: (models: string[]) => void }) {
  const [models, setModels] = useState<Model[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [draftModels, setDraftModels] = useState(selectedModels);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    fetch("/api/models", { signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Gagal mengambil daftar model.");
        setModels(data.models);
      })
      .catch(err => { if (err.name !== "AbortError") setError(err.message); })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [open]);

  useEffect(() => { if (open) setDraftModels(selectedModels); }, [open, selectedModels]);

  const filtered = useMemo(() => models.filter(model => `${model.id} ${model.ownedBy || ""}`.toLowerCase().includes(query.toLowerCase())), [models, query]);
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="model-picker-title" className="w-full max-w-2xl max-h-[85vh] overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl">
        <header className="flex items-start justify-between border-b border-border p-5">
          <div><h2 id="model-picker-title" className="text-lg font-semibold">Model AI</h2><p className="mt-1 text-sm text-muted">Model yang sudah dipakai tersimpan di konfigurasi server.</p></div>
          <button type="button" aria-label="Tutup" onClick={onClose} className="rounded-lg p-2 hover:bg-canvas"><X size={18}/></button>
        </header>
        <div className="p-5">
          <label className="flex items-center gap-2 rounded-xl border border-border px-3 py-2"><Search size={16} className="text-muted"/><input autoFocus value={query} onChange={event => setQuery(event.target.value)} placeholder="Cari semua model…" className="w-full bg-transparent text-sm outline-none"/></label>
          <div className="mt-4 max-h-[55vh] overflow-y-auto">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Tiga auditor aktif</h3>
            {status?.auditors.map((auditor, index) => <label key={auditor.id} className="mb-2 grid gap-2 rounded-xl border border-border p-3 text-sm"><span>{auditor.roleName}</span><select value={draftModels[index] || ""} onChange={event => setDraftModels(current => current.map((model, slot) => slot === index ? event.target.value : model))} className="rounded-lg border border-border bg-white p-2 font-mono text-xs"><option value="">Pakai konfigurasi server: {auditor.modelLabel}</option>{models.map(model => <option key={model.id} value={model.id}>{model.id}</option>)}</select></label>)}
            <h3 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-muted">Semua model di provider ({filtered.length})</h3>
            {loading && <p className="py-6 text-center text-sm text-muted">Mengambil model…</p>}
            {error && <p role="alert" className="rounded-lg bg-amber-soft p-3 text-sm">{error}</p>}
            {!loading && !error && filtered.map(model => <div key={model.id} className="flex justify-between gap-3 border-b border-border/70 px-2 py-2 text-sm"><span className="font-mono">{model.id}</span><span className="text-muted">{model.ownedBy}</span></div>)}
            {!loading && !error && filtered.length === 0 && <p className="py-6 text-center text-sm text-muted">Model tidak ditemukan.</p>}
          </div>
        </div>
        <footer className="flex justify-end gap-2 border-t border-border bg-canvas/60 p-4"><button type="button" onClick={onClose} className="rounded-lg border border-border px-4 py-2 text-sm">Batal</button><button type="button" onClick={() => { onSave(draftModels); onClose(); }} className="rounded-lg bg-emerald px-4 py-2 text-sm font-medium text-white">Simpan pilihan</button></footer>
      </section>
    </div>
  );
}

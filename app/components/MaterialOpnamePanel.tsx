"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { CloseIcon } from "./Icons";

type ShiftType = "opening" | "closing";

type Material = {
  id: number;
  name: string;
  unit: string;
  branch_id: number;
  latest_opening_qty: number | null;
  latest_closing_qty: number | null;
  current_qty: number | null;
  stock_status: "ok" | "low" | "unknown";
};

type OpnameStatus = {
  date: string;
  opening_done: boolean;
  closing_done: boolean;
  materials: Material[];
};

type Props = {
  open: boolean;
  onClose: () => void;
};

function getApiErrorMessage(error: unknown, fallback: string) {
  if (
    typeof error === "object" &&
    error !== null &&
    "response" in error &&
    typeof error.response === "object" &&
    error.response !== null &&
    "data" in error.response &&
    typeof error.response.data === "object" &&
    error.response.data !== null &&
    "detail" in error.response.data &&
    typeof error.response.data.detail === "string"
  ) {
    return error.response.data.detail;
  }

  return fallback;
}

function parseQuantity(value: string) {
  const trimmed = value.trim();

  if (!trimmed) return null;

  const normalized = trimmed.includes(",")
    ? trimmed.replace(/\./g, "").replace(",", ".")
    : trimmed;
  const quantity = Number(normalized);

  if (Number.isNaN(quantity) || quantity < 0) return undefined;

  return quantity;
}

export default function MaterialOpnamePanel({ open, onClose }: Props) {
  const [status, setStatus] = useState<OpnameStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [shiftType, setShiftType] = useState<ShiftType>("opening");
  const [quantities, setQuantities] = useState<Record<number, string>>({});
  const [opnameDate, setOpnameDate] = useState("");
  const [note, setNote] = useState("");

  const loadStatus = useCallback(async (dateOverride?: string) => {
    try {
      setLoading(true);
      const selectedDate = dateOverride;
      const res = await api.get("/materials/opname/today", {
        params: selectedDate ? { checked_for_date: selectedDate } : undefined,
      });
      const nextStatus = res.data as OpnameStatus;
      setStatus(nextStatus);
      setOpnameDate(nextStatus.date);

      const nextShift: ShiftType = "opening";
      setShiftType(nextShift);

      const nextQuantities: Record<number, string> = {};
      nextStatus.materials.forEach((material) => {
        const seedQty = material.latest_opening_qty ?? material.current_qty;
        nextQuantities[material.id] =
          seedQty === null || seedQty === undefined ? "" : String(seedQty);
      });
      setQuantities(nextQuantities);
      return nextStatus;
    } catch (err) {
      console.error("Material opname status failed", err);
      alert("Gagal mengambil data bahan");
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const handleDateChange = (value: string) => {
    setOpnameDate(value);
    if (value) {
      loadStatus(value);
    }
  };

  useEffect(() => {
    if (open) {
      loadStatus();
    }
  }, [open, loadStatus]);

  useEffect(() => {
    if (!status) return;

    const nextQuantities: Record<number, string> = {};
    status.materials.forEach((material) => {
      const seedQty =
        shiftType === "closing"
          ? material.latest_closing_qty ?? material.current_qty ?? material.latest_opening_qty
          : material.latest_opening_qty ?? material.current_qty;
      nextQuantities[material.id] =
        seedQty === null || seedQty === undefined ? "" : String(seedQty);
    });
    setQuantities(nextQuantities);
  }, [shiftType, status]);

  const completionCopy = useMemo(() => {
    if (!status) return "Memuat status opname...";
    if (!status.opening_done) return "Stok awal belum diisi hari ini.";
    if (!status.closing_done) return "Stok awal sudah aman. Jangan lupa stok akhir setelah shift.";
    return "Stok awal dan akhir sudah tercatat hari ini.";
  }, [status]);

  if (!open) return null;

  const submit = async () => {
    if (!status?.materials.length) {
      alert("Belum ada bahan untuk dicatat");
      return;
    }

    const selectedShift = shiftType;
    const parsedItems = status.materials.map((material) => ({
      material,
      qty: parseQuantity(quantities[material.id] ?? ""),
    }));
    const invalidMaterial = parsedItems.find((item) => item.qty === undefined);

    if (invalidMaterial) {
      alert(`Qty ${invalidMaterial.material.name} tidak valid. Gunakan angka, contoh: 75,6 atau 75.6`);
      return;
    }

    const items = parsedItems
      .filter((item): item is { material: Material; qty: number } => item.qty !== null)
      .map((item) => ({
        material_id: item.material.id,
        qty: item.qty,
      }));
    const skippedMaterials = parsedItems
      .filter((item) => item.qty === null)
      .map((item) => item.material.name);

    if (!items.length) {
      alert(`Isi minimal satu bahan untuk ${selectedShift === "opening" ? "stok awal" : "stok akhir"}`);
      return;
    }

    if (items.some((item) => Number.isNaN(item.qty) || item.qty < 0)) {
      alert("Qty bahan tidak valid");
      return;
    }

    try {
      setSaving(true);
      await api.post("/materials/opname", {
        shift_type: selectedShift,
        items,
        checked_for_date: opnameDate || status.date,
        note: note || null,
      });
      const refreshedStatus = await loadStatus(opnameDate || status.date);
      setShiftType(selectedShift);
      setNote("");
      const savedMessage =
        selectedShift === "opening" ? "Stok awal tersimpan" : "Stok akhir tersimpan";
      const missingSavedItems =
        refreshedStatus?.materials.filter((material) => {
          if (!items.some((item) => item.material_id === material.id)) return false;
          return selectedShift === "opening"
            ? material.latest_opening_qty === null
            : material.latest_closing_qty === null;
        }) ?? [];
      const skippedMessage = skippedMaterials.length
        ? `\n\n${skippedMaterials.length} bahan kosong dilewati: ${skippedMaterials
            .slice(0, 3)
            .join(", ")}${skippedMaterials.length > 3 ? ", ..." : ""}.\nBahan yang dilewati tetap perlu diisi agar dashboard takaran bisa dihitung lengkap.`
        : "";
      const verificationMessage = missingSavedItems.length
        ? `\n\nNamun ${missingSavedItems.length} bahan belum terkonfirmasi dari server. Coba refresh halaman dan ulangi bahan tersebut jika masih kosong.`
        : "";
      alert(`${savedMessage} untuk ${items.length} bahan.${skippedMessage}${verificationMessage}`);
    } catch (err: unknown) {
      console.error("Material opname save failed", err);
      alert(getApiErrorMessage(err, "Gagal menyimpan opname bahan"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[65] bg-[#17241d]/45 backdrop-blur-[2px]">
      <button aria-label="Tutup opname bahan" className="absolute inset-0" onClick={onClose} />

      <aside className="safe-bottom absolute inset-x-0 bottom-0 mx-auto flex max-h-[92dvh] max-w-2xl flex-col rounded-t-[28px] bg-[#fffdf8] p-5 shadow-2xl sm:bottom-6 sm:rounded-[28px]">
        <div className="mb-3 flex items-center justify-center sm:hidden">
          <span className="h-1.5 w-12 rounded-full bg-[#d9d3c7]" />
        </div>

        <button
          aria-label="Tutup opname bahan"
          onClick={onClose}
          className="absolute right-5 top-5 flex size-10 items-center justify-center rounded-full bg-[#f0ece3]"
        >
          <CloseIcon className="size-5" />
        </button>

        <div className="pr-12">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#92775e]">
            Kontrol bahan
          </p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight">Stok opname bahan</h2>
          <p className="mt-1 text-sm text-[#7a7f7b]">{completionCopy}</p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 rounded-[18px] bg-[#f0ece3] p-1.5">
          {(["opening", "closing"] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setShiftType(value)}
              disabled={saving}
              className={`min-h-11 rounded-[13px] text-sm font-bold transition ${
                shiftType === value
                  ? "bg-[#173f2d] text-white shadow-sm"
                  : "text-[#687068] hover:bg-white/70"
              }`}
            >
              {value === "opening" ? "Stok awal" : "Stok akhir"}
            </button>
          ))}
        </div>

        <label className="mt-3 block rounded-[14px] border border-[#e5dccd] bg-white/80 px-3 py-2">
          <span className="block text-xs font-bold uppercase tracking-[0.14em] text-[#92775e]">
            Tanggal opname
          </span>
          <input
            type="date"
            value={opnameDate || status?.date || ""}
            onChange={(event) => handleDateChange(event.target.value)}
            disabled={saving}
            className="mt-1 min-h-10 w-full bg-transparent text-sm font-semibold text-[#2f3731] outline-none"
          />
        </label>

        <div className="mt-3 rounded-[14px] border border-[#e5dccd] bg-[#f9f5ed] px-3 py-2 text-xs font-semibold text-[#7a6754]">
          Mode aktif: {shiftType === "opening" ? "Stok awal" : "Stok akhir"}.
          Tombol simpan di bawah akan mencatat sebagai {shiftType === "opening" ? "stok awal" : "stok akhir"} untuk tanggal {opnameDate || status?.date || "hari ini"}.
          Bahan yang kosong akan dilewati, bukan membatalkan semua simpan.
        </div>

        <div className="mt-4 min-h-0 flex-1 overflow-auto pr-1">
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, index) => (
                <div key={index} className="h-20 animate-pulse rounded-[18px] bg-[#f0ece3]" />
              ))}
            </div>
          ) : status?.materials.length ? (
            <div className="space-y-3">
              {status.materials.map((material) => (
                <label
                  key={material.id}
                  className="grid grid-cols-[1fr_130px] items-center gap-3 rounded-[18px] border border-[#e2ddd2] bg-[#f8f5ef] p-3"
                >
                  <span>
                    <span className="block font-semibold leading-snug">{material.name}</span>
                    <span className="mt-1 block text-xs text-[#7a7f7b]">
                      Current: {material.current_qty ?? "-"} {material.unit}
                    </span>
                  </span>
                  <span className="relative">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={quantities[material.id] ?? ""}
                      onChange={(event) =>
                        setQuantities((prev) => ({
                          ...prev,
                          [material.id]: event.target.value,
                        }))
                      }
                      className="field min-h-12 px-3 pr-12 text-right text-sm"
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#8b7d6c]">
                      {material.unit}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          ) : (
            <div className="rounded-[20px] border border-dashed border-[#d7d1c4] bg-white/50 p-6 text-center">
              <div className="text-3xl">⚖️</div>
              <p className="mt-2 font-semibold">Belum ada bahan dummy</p>
              <p className="mt-1 text-sm text-[#7a7f7b]">
                Jalankan seed lokal untuk mengisi bahan testing.
              </p>
            </div>
          )}
        </div>

        <textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Catatan opsional, misal: susu tumpah / cup rusak"
          className="mt-4 min-h-20 rounded-[16px] border border-[#ddd8cc] bg-[#fffefa] p-3 text-sm outline-none"
        />

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-12 flex-1 rounded-[14px] border border-[#dcd6ca] bg-white font-semibold"
          >
            Tutup
          </button>
          <button
            type="button"
            disabled={saving || loading}
            onClick={submit}
            className="min-h-12 flex-1 rounded-[14px] bg-[#173f2d] font-semibold text-white disabled:opacity-60"
          >
            {saving
              ? "Menyimpan..."
              : shiftType === "opening"
              ? "Simpan stok awal"
              : "Simpan stok akhir"}
          </button>
        </div>
      </aside>
    </div>
  );
}

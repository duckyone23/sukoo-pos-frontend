"use client";

import { useState, useSyncExternalStore } from "react";
import ReceiptPreview from "../components/ReceiptPreview";
import {
  getReceiptPrinterLinks,
  isIosDevice,
  shareReceiptToPrinterApp,
} from "../lib/receiptShare";

const RECEIPT = [
  "         SUKOO COFFEE",
  "     DEMO LOKAL - BUKAN PENJUALAN",
  "--------------------------------",
  "Struk: DEMO-001",
  "Customer: Pelanggan Dummy",
  "Pembayaran: CASH",
  "--------------------------------",
  "Lembayung Arabica",
  "  2 x 20.000              40.000",
  "Matcha Latte",
  "  1 x 25.000              25.000",
  "--------------------------------",
  "TOTAL                    65.000",
  "--------------------------------",
  "   Terima kasih! / Thank you!",
  "  Tidak tersimpan ke database.",
  "",
].join("\n");

function subscribe() { return () => {}; }
function detectPlatform() {
  return isIosDevice() ? "ios" : "android";
}
function serverPlatform() { return "android" as const; }

export default function PrintDemo() {
  const detected = useSyncExternalStore(subscribe, detectPlatform, serverPlatform);
  const [override, setOverride] = useState<"ios" | "android" | null>(null);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState("");
  const platform = override ?? detected;

  return (
    <main className="mx-auto min-h-screen max-w-lg space-y-6 bg-[#fffdf8] p-6 text-[#173f2d]">
      <p className="text-sm font-semibold uppercase tracking-widest">Demo lokal • Tanpa database</p>
      <h1 className="text-3xl font-bold">Tes kirim struk ke printer</h1>
      <p>Pilih perangkat untuk melihat tombol yang sama dengan POS. Uji pembukaan aplikasi dan hasil cetak perlu dilakukan di HP yang terhubung ke printer.</p>
      <div className="flex gap-3">
        {(["android", "ios"] as const).map((device) => (
          <button key={device} type="button" aria-pressed={platform === device} onClick={() => setOverride(device)}
            className={`min-h-11 flex-1 rounded-xl border p-3 font-semibold ${platform === device ? "bg-[#173f2d] text-white" : "bg-white"}`}>
            {device === "ios" ? "iPhone / iPad" : "Android"}
          </button>
        ))}
      </div>
      <button type="button" onClick={() => setPreview(true)} className="min-h-12 w-full rounded-xl bg-[#173f2d] p-3 font-bold text-white">Buka preview struk dummy</button>
      <p className="text-sm">Tidak membuat transaksi, tidak memotong stok/poin, dan tidak menghubungi API production. Jika berhasil, satu struk demo akan tercetak di printer HP Anda.</p>
      {error && <p role="alert">{error}</p>}
      {preview && <ReceiptPreview
        receipt={RECEIPT}
        {...getReceiptPrinterLinks(RECEIPT, platform)}
        onClose={() => setPreview(false)}
        secondaryPrintActionLabel="Bagikan/Simpan"
        onSecondaryPrint={async () => {
          try { await shareReceiptToPrinterApp(RECEIPT); }
          catch (err) {
            if (err instanceof DOMException && err.name === "AbortError") return;
            setError("Browser belum mendukung berbagi struk. Coba browser bawaan perangkat.");
          }
        }}
      />}
    </main>
  );
}

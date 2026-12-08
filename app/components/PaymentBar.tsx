"use client";

import { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import { useCart } from "../context/CartContext";
import { api } from "../lib/api";
import ReceiptPreview from "./ReceiptPreview";
import { ChevronDownIcon, PrinterIcon } from "./Icons";
import {
  downloadReceiptImageFromText,
  getReceiptPrinterLinks,
  hasActivePrintGesture,
  isAndroidDevice,
  isIosDevice,
  openRawBtIntent,
  printReceiptViaMobilePrintUtil,
  shareReceiptToPrinterApp,
} from "../lib/receiptShare";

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

function getApiErrorStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null || !("response" in error)) return;
  const response = error.response;
  if (typeof response === "object" && response !== null && "status" in response && typeof response.status === "number") {
    return response.status;
  }
}

// The platform is immutable for a page session. Match the server snapshot during
// hydration, then read the browser without a synchronous setState effect.
function subscribeToDevice() { return () => {}; }
function getServerDeviceSnapshot() { return false; }

export default function PaymentBar() {
  const { items, clear, processing, beginPayment, finishPayment, rejectPayment } = useCart();

  const [previewReceipt, setPreviewReceipt] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const iosPrintMode = useSyncExternalStore(subscribeToDevice, isIosDevice, getServerDeviceSnapshot);
  const androidPrintMode = useSyncExternalStore(subscribeToDevice, isAndroidDevice, getServerDeviceSnapshot);
  const mobilePrintMode = iosPrintMode || androidPrintMode;

  // 🔥 CONFIRM + SUCCESS
  const [confirmMethod, setConfirmMethod] = useState<"cash" | "qris" | null>(null);
  const [success, setSuccess] = useState(false);

  // Loyalty
  const [enableLoyalty, setEnableLoyalty] = useState(false);
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerName, setCustomerName] = useState("");

  // Points
  const [customerPoints, setCustomerPoints] = useState<number | null>(null);

  // ==============================
  // CART TOTAL
  // ==============================
  const cartTotal = useMemo(() => {
    return items.reduce((sum, i) => sum + i.price * i.qty, 0);
  }, [items]);
  const cartItemCount = useMemo(() => {
    return items.reduce((sum, i) => sum + i.qty, 0);
  }, [items]);
  const redeemPointRequired = cartItemCount * 10;

  // ==============================
  // FETCH CUSTOMER POINTS
  // ==============================
  useEffect(() => {
    const fetchCustomer = async () => {
      if (!enableLoyalty || !customerPhone || customerPhone.length < 5) {
        setCustomerPoints(null);
        return;
      }

      try {
        const res = await api.get(`/customers/by-phone/${customerPhone}`);

        if (res.data.exists) {
          setCustomerPoints(res.data.points || 0);
          if (!customerName) {
            setCustomerName(res.data.name || "");
          }
        } else {
          setCustomerPoints(0);
        }
      } catch (err) {
        console.error("Customer lookup failed", err);
      }
    };

    fetchCustomer();
  }, [customerName, customerPhone, enableLoyalty]);

  // ==============================
  // REDEEM RULE
  // 10 points = 1 free drink
  // ==============================
  const redeemAvailable =
    enableLoyalty &&
    customerPoints !== null &&
    cartItemCount > 0 &&
    customerPoints >= redeemPointRequired;

  // ==============================
  // DEVICE-AWARE PRINT
  // ==============================
  const handleAutoPrint = async (receiptText: string) => {
    // A network request can outlive transient activation. Leave the preview's
    // native link ready for a fresh tap rather than forcing a blocked launch.
    if (!hasActivePrintGesture()) return;
    try {
      setPrinting(true);

      if (isIosDevice()) {
        printReceiptViaMobilePrintUtil(receiptText);
        return;
      }

      if (isAndroidDevice()) {
        openRawBtIntent(receiptText);
        return;
      }

      alert("Cetak langsung tersedia di Android melalui RawBT dan di iPhone melalui Mobile Print Util.");
    } catch (err) {
      console.error("Print/share receipt failed", err);

      if (err instanceof DOMException && err.name === "AbortError") {
        alert("Share struk dibatalkan. Struk tetap bisa dibuka dari preview.");
      } else {
        alert(
          isIosDevice()
            ? "Gagal membuka Mobile Print Util. Pastikan app sudah terinstall dan printer MP-58N sudah dipilih."
            : "Gagal kirim ke printer"
        );
      }
    } finally {
      setPrinting(false);
    }
  };

  const fallbackShareReceipt = async (receiptText: string) => {
    try {
      await shareReceiptToPrinterApp(receiptText);
    } catch (err) {
      console.error("Share receipt failed", err);
      if (err instanceof DOMException && err.name === "AbortError") return;
      downloadReceiptImageFromText(receiptText);
    }
  };

  // ==============================
  // PAY FUNCTION
  // ==============================
  const pay = async (
    method: "cash" | "qris" | "redeem",
    redeemPointAmount: number = 0
  ): Promise<boolean> => {
    if (!items.length) {
      alert("Cart masih kosong");
      return false;
    }

    const payload = {
      items: items.map((i) => ({
        product_id: i.product_id,
        qty: i.qty,
      })),
      payment_method: method,
      customer_phone: enableLoyalty ? customerPhone || null : null,
      customer_name: enableLoyalty ? customerName || null : null,
      redeem_points: redeemPointAmount,
    };
    let requestId: string | null;
    try {
      requestId = beginPayment(JSON.stringify(payload));
    } catch (error) {
      alert(error instanceof Error ? error.message : "Pembayaran sebelumnya perlu diperiksa terlebih dahulu.");
      return false;
    }
    if (!requestId) return false;

    try {
      let transactionId: number;
      try {
        const res = await api.post("/transactions/", {
          ...payload,
          request_id: requestId,
        });
        transactionId = res.data.id;
      } catch (error: unknown) {
        console.error(error);
        const status = getApiErrorStatus(error);
        if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) {
          rejectPayment();
        }
        alert(getApiErrorMessage(error,
          "Status transaksi belum terkonfirmasi. Coba bayar kembali dengan pesanan dan metode yang sama; sistem akan memeriksa pembayaran sebelumnya."
        ));
        return false;
      }

      // Clear a committed payment BEFORE opening an external printer app.
      clear();
      setCustomerPhone("");
      setCustomerName("");
      setCustomerPoints(null);
      setEnableLoyalty(false);

      setConfirmMethod(null);
      setSuccess(true);
      setTimeout(() => setSuccess(false), 1500);

      try {
        localStorage.setItem("last_transaction_id", String(transactionId));
      } catch (error) {
        console.error("Cannot remember last receipt", error);
      }

      try {
        const printRes = await api.post(`/print/${transactionId}`);
        const receiptText = printRes.data.receipt;
        if (typeof receiptText !== "string" || !receiptText.trim()) throw new Error("Receipt unavailable");
        setPreviewReceipt(receiptText);
        await handleAutoPrint(receiptText);
      } catch (error) {
        console.error("Receipt retrieval failed", error);
        alert(`Transaksi #${transactionId} berhasil tersimpan. Struk belum bisa dicetak. Gunakan tombol Cetak transaksi terakhir; tidak perlu bayar ulang.`);
      }
      return true;
    } finally {
      finishPayment();
    }
  };

  const reprintLast = async () => {
    if (processing || printing) return;
    const lastId = localStorage.getItem("last_transaction_id");
    if (!lastId) {
      alert("Belum ada transaksi untuk dicetak");
      return;
    }

    try {
      const res = await api.post(`/print/${lastId}`);
      const receiptText = res.data.receipt;

      if (typeof receiptText !== "string" || !receiptText.trim()) {
        alert("Struk tidak tersedia");
        return;
      }

      setPreviewReceipt(receiptText);
      await handleAutoPrint(receiptText);
    } catch {
      alert("Gagal print ulang");
    }
  };

  return (
    <>
      <div className="mt-4 space-y-3">

        {/* LOYALTY */}
        <div className="rounded-[18px] border border-[#e2ddd2] bg-[#f7f4ed] p-3.5">
          <label className="flex min-h-9 cursor-pointer items-center justify-between gap-3 text-sm font-semibold">
            <span className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={enableLoyalty}
              disabled={processing}
              onChange={(e) => setEnableLoyalty(e.target.checked)}
              className="size-4 accent-[#173f2d]"
            />
              Pelanggan & loyalty
            </span>
            <ChevronDownIcon
              className={`size-4 transition ${enableLoyalty ? "rotate-180" : ""}`}
            />
          </label>

          {enableLoyalty && (
            <div className="mt-3 space-y-2.5 border-t border-[#e2ddd2] pt-3">
              <input
                type="tel"
                disabled={processing}
                inputMode="numeric"
                maxLength={14}
                placeholder="Nomor HP"
                value={customerPhone}
                onChange={(e) => {
                  const value = e.target.value.replace(/\D/g, "");
                  setCustomerPhone(value.slice(0, 14));
                }}
                className="field min-h-11 px-3 text-sm"
              />

              {customerPoints !== null && (
                <div className="rounded-xl bg-[#e4eee6] px-3 py-2 text-sm font-semibold text-[#27613f]">
                  Saldo poin: {customerPoints}
                </div>
              )}

              <input
                type="text"
                placeholder="Nama (opsional)"
                disabled={processing}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="field min-h-11 px-3 text-sm"
              />
            </div>
          )}
        </div>

        {/* 🎁 REDEEM BUTTON */}
        {redeemAvailable && (
          <button
            type="button"
            disabled={processing || printing}
            className="min-h-12 w-full rounded-[14px] bg-[#6f4b7b] px-4 font-semibold text-white transition hover:bg-[#5b3c66]"
            onClick={() => pay("redeem", redeemPointRequired)}
          >
            Tukar {cartItemCount} item · {redeemPointRequired} poin
          </button>
        )}

        {enableLoyalty &&
          customerPoints !== null &&
          cartItemCount > 0 &&
          customerPoints < redeemPointRequired && (
          <div className="rounded-[14px] bg-[#f3ead9] px-3 py-2 text-xs font-semibold text-[#8a642c]">
            Butuh {redeemPointRequired} poin untuk redeem {cartItemCount} item. Saldo saat ini {customerPoints} poin.
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={processing || printing || items.length === 0}
            className="min-h-12 rounded-[14px] bg-[#173f2d] px-4 font-semibold text-white transition hover:bg-[#0e2d1f] disabled:cursor-not-allowed disabled:bg-[#b9bdb9]"
            onClick={() => setConfirmMethod("cash")}
          >
            {printing ? "Mencetak..." : "Tunai"}
          </button>

          <button
            type="button"
            className="min-h-12 rounded-[14px] bg-[#355e81] px-4 font-semibold text-white transition hover:bg-[#294c6b] disabled:cursor-not-allowed disabled:bg-[#b9bdb9]"
            onClick={() => setConfirmMethod("qris")}
            disabled={processing || printing || items.length === 0}
          >
            {printing ? "Mencetak..." : "QRIS"}
          </button>
        </div>

        <button
          type="button"
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-[14px] border border-[#dcd6ca] bg-white px-4 text-sm font-semibold text-[#5f655f] transition hover:bg-[#f4f1ea]"
          onClick={reprintLast}
          disabled={processing || printing}
        >
          <PrinterIcon className="size-4" />
          Cetak transaksi terakhir
        </button>
      </div>


      {/* 🔥 CONFIRM PAYMENT MODAL */}
      {confirmMethod && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-[#17241d]/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
          <div className="safe-bottom w-full max-w-md space-y-4 rounded-t-[28px] bg-[#fffdf8] p-5 shadow-2xl sm:rounded-[28px] sm:p-6">

            <div className="mx-auto h-1.5 w-12 rounded-full bg-[#d9d3c7] sm:hidden" />
            <h2 className="text-center text-xl font-semibold">
              Konfirmasi Pembayaran
            </h2>
            <p className="text-center text-sm text-[#7a7f7b]">
              Pilih metode terakhir sebelum transaksi diproses.
            </p>

            <div className="grid grid-cols-2 gap-2 rounded-[18px] bg-[#f0ece3] p-1.5">
              {(["cash", "qris"] as const).map((method) => (
                <button
                  key={method}
                  type="button"
                  disabled={processing}
                  onClick={() => setConfirmMethod(method)}
                  className={`min-h-11 rounded-[13px] text-sm font-bold transition ${
                    confirmMethod === method
                      ? "bg-[#173f2d] text-white shadow-sm"
                      : "text-[#687068] hover:bg-white/70"
                  }`}
                >
                  {method === "cash" ? "Tunai" : "QRIS"}
                </button>
              ))}
            </div>

            {confirmMethod === "qris" && <QrisPreview amount={cartTotal} />}

            {/* ITEM LIST */}
            <div className="max-h-44 space-y-2 overflow-auto rounded-[16px] border border-[#e2ddd2] bg-[#f8f5ef] p-3 text-sm">
              {items.map((item, i) => (
                <div key={i} className="flex justify-between gap-4">
                  <span>{item.name} x{item.qty}</span>
                  <span>
                    Rp {(item.price * item.qty).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>

            {/* TOTAL */}
            <div className="text-center text-3xl font-bold tracking-tight text-[#173f2d]">
              Rp {cartTotal.toLocaleString("id-ID")}
            </div>

            <div className="flex gap-2 pt-2">
              <button
                disabled={processing}
                onClick={() => setConfirmMethod(null)}
                className="min-h-12 flex-1 rounded-[14px] border border-[#dcd6ca] bg-white font-semibold"
              >
                Batal
              </button>

              <button
                disabled={processing}
                onClick={() => void pay(confirmMethod)}
                className="min-h-12 flex-1 rounded-[14px] bg-[#173f2d] font-semibold text-white disabled:opacity-60"
              >
                {processing ? "Memproses..." : "Bayar sekarang"}
              </button>
            </div>

          </div>
        </div>
      )}

      {/* 🔥 SUCCESS OVERLAY */}
      {success && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#17241d]/45">
          <div className="rounded-[24px] bg-[#fffdf8] px-9 py-7 text-center shadow-2xl">
            <div className="mx-auto mb-3 flex size-14 items-center justify-center rounded-full bg-[#dfece1] text-2xl">
              ✓
            </div>
            <div className="text-lg font-bold">
              Transaksi Berhasil
            </div>
          </div>
        </div>
      )}

      {previewReceipt && (
        <ReceiptPreview
          receipt={previewReceipt}
          onClose={() => setPreviewReceipt(null)}
          {...getReceiptPrinterLinks(previewReceipt, iosPrintMode ? "ios" : androidPrintMode ? "android" : "desktop")}
          secondaryPrintActionLabel={
            mobilePrintMode ? "Bagikan/Simpan" : undefined
          }
          onPrint={async () => {
            await handleAutoPrint(previewReceipt);
          }}
          onSecondaryPrint={
            mobilePrintMode
              ? async () => {
                  await fallbackShareReceipt(previewReceipt);
                }
              : undefined
          }
        />
      )}
    </>
  );
}

function QrisPreview({ amount }: { amount: number }) {
  const cells = Array.from({ length: 49 }, (_, index) => {
    const row = Math.floor(index / 7);
    const col = index % 7;
    return row === 0 ||
      col === 0 ||
      row === 6 ||
      col === 6 ||
      (row + col) % 3 === 0 ||
      (row === 3 && col > 1)
      ? 1
      : 0;
  });

  return (
    <div className="rounded-[20px] border border-[#cfdbe6] bg-[#f5f9fc] p-4 text-center">
      <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#355e81]">
        QRIS Demo Lokal
      </div>
      <div className="mx-auto mt-3 grid size-36 grid-cols-7 gap-1 rounded-2xl bg-white p-3 shadow-inner">
        {cells.map((active, index) => (
          <span
            key={index}
            className={`rounded-[3px] ${active ? "bg-[#173f2d]" : "bg-[#e7eef2]"}`}
          />
        ))}
      </div>
      <div className="mt-3 text-sm text-[#5f6b73]">
        Tunjukkan layar ini ke pelanggan.
      </div>
      <div className="mt-1 text-xl font-black text-[#173f2d]">
        Rp {amount.toLocaleString("id-ID")}
      </div>
    </div>
  );
}

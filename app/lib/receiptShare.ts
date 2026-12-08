"use client";

const RECEIPT_WIDTH = 384;
const RECEIPT_PADDING = 22;
const LINE_HEIGHT = 20;
const FONT = "16px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";

type NavigatorWithStandalone = Navigator & {
  standalone?: boolean;
  canShare?: (data: ShareData) => boolean;
};

export const MOBILE_PRINT_UTIL_APP_STORE_URL =
  "https://apps.apple.com/us/app/mobile-print-util/id1517535160";
export const RAWBT_PLAY_STORE_URL =
  "https://play.google.com/store/apps/details?id=ru.a402d.rawbtprinter";

export function isIosDevice() {
  if (typeof window === "undefined") return false;

  const nav = window.navigator as NavigatorWithStandalone;
  const platform = nav.platform || "";
  const userAgent = nav.userAgent || "";

  return (
    /iPad|iPhone|iPod/i.test(userAgent) ||
    (platform === "MacIntel" && nav.maxTouchPoints > 1)
  );
}

export function isAndroidDevice() {
  if (typeof window === "undefined") return false;
  return /Android/i.test(window.navigator.userAgent || "");
}

// RawBT expects the receipt itself as intent data, not a print?text= query.
// Encode the payload separately so customer text cannot become intent metadata.
export function buildRawBtIntentUrl(receiptText: string) {
  return `intent:${encodeURIComponent(receiptText)}#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;`;
}

export function buildRawBtSchemeUrl(receiptText: string) {
  return `rawbt:${encodeURIComponent(receiptText)}`;
}

export function openRawBtIntent(receiptText: string) {
  window.location.href = buildRawBtIntentUrl(receiptText);
}

export function hasActivePrintGesture() {
  return typeof window !== "undefined" && window.navigator.userActivation?.isActive === true;
}

export function getReceiptPrinterLinks(receiptText: string, platform: "ios" | "android" | "desktop") {
  if (platform === "ios") {
    return {
      printHref: buildMobilePrintUtilUrl(receiptText),
      printActionLabel: "Print via Mobile Print Util",
      printerAppUrl: MOBILE_PRINT_UTIL_APP_STORE_URL,
      printHint: "Ketuk Print, lalu izinkan membuka Mobile Print Util. Pilih MP-58N di aplikasi tersebut. Jika diblokir browser WhatsApp, buka POS di Safari.",
    };
  }
  if (platform === "android") {
    return {
      printHref: buildRawBtIntentUrl(receiptText),
      printActionLabel: "Print via RawBT",
      alternatePrintHref: buildRawBtSchemeUrl(receiptText),
      alternatePrintActionLabel: "Coba tautan RawBT alternatif",
      printerAppUrl: RAWBT_PLAY_STORE_URL,
      printHint: "Ketuk Print, lalu izinkan membuka RawBT. Jika belum terbuka, coba tautan alternatif. Jika memakai browser WhatsApp, buka POS di Chrome.",
    };
  }
  return {};
}

export async function shareReceiptToPrinterApp(receiptText: string) {
  const file = createReceiptImageFile(receiptText);
  const nav = window.navigator as NavigatorWithStandalone;
  const shareData: ShareData = {
    title: "Struk Sukoo Coffee",
    files: [file],
  };

  if (nav.canShare?.({ files: [file] }) && nav.share) {
    await nav.share(shareData);
    return;
  }

  if (nav.share) {
    await nav.share({
      title: "Struk Sukoo Coffee",
      text: receiptText,
    });
    return;
  }

  downloadReceiptImage(file);
}

export async function copyReceiptToClipboard(receiptText: string) {
  if (!window.navigator.clipboard?.writeText) {
    return false;
  }

  await window.navigator.clipboard.writeText(receiptText);
  return true;
}

export function downloadReceiptImageFromText(receiptText: string) {
  const file = createReceiptImageFile(receiptText);
  downloadReceiptImage(file);
}

export function printReceiptViaMobilePrintUtil(receiptText: string) {
  window.location.href = buildMobilePrintUtilUrl(receiptText);
}

export function buildMobilePrintUtilUrl(receiptText: string) {
  return `com.samathosoft.webprint://${createMobilePrintUtilEscposReceipt(receiptText)}`;
}

function createMobilePrintUtilEscposReceipt(receiptText: string) {
  const lines = receiptText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => encodeURIComponent(sanitizeEscposLine(line)));

  // Match the app author's ESC/POS link example (including #sl#).
  return `#escps##sl#${lines.join("#lf#")}#lf##lf#`;
}

function sanitizeEscposLine(text: string) {
  return text
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/#/g, "")
    .trimEnd();
}

function createReceiptImageFile(receiptText: string) {
  const lines = receiptText.replace(/\r\n/g, "\n").split("\n");
  const height = Math.max(260, RECEIPT_PADDING * 2 + lines.length * LINE_HEIGHT);

  const canvas = document.createElement("canvas");
  canvas.width = RECEIPT_WIDTH;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Browser tidak mendukung canvas untuk membuat struk.");
  }

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "#111111";
  ctx.font = FONT;
  ctx.textBaseline = "top";

  lines.forEach((line, index) => {
    ctx.fillText(line, RECEIPT_PADDING, RECEIPT_PADDING + index * LINE_HEIGHT);
  });

  const dataUrl = canvas.toDataURL("image/png");
  const bytes = dataUrlToBytes(dataUrl);
  const filename = `sukoo-struk-${new Date().toISOString().replace(/[:.]/g, "-")}.png`;

  return new File([bytes], filename, { type: "image/png" });
}

function dataUrlToBytes(dataUrl: string) {
  const [, base64] = dataUrl.split(",");
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes;
}

function downloadReceiptImage(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");

  link.href = url;
  link.download = file.name;
  link.click();

  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

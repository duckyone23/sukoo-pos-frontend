"use client";

const RECEIPT_WIDTH = 384;
const RECEIPT_PADDING = 22;
const LINE_HEIGHT = 20;
const FONT = "16px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";

type NavigatorWithStandalone = Navigator & {
  standalone?: boolean;
  canShare?: (data: ShareData) => boolean;
};

export const BR_RAWPRINTER_APP_STORE_URL =
  "https://apps.apple.com/us/app/br-rawprinter/id6751583298";

const BR_RAWPRINTER_URL_SCHEMES = [
  "brrawprinter://",
  "br-rawprinter://",
  "rawprinter://",
  "thermalprinter://",
  "br.com.datalu.thermalprinter://",
];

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

export function openRawBtIntent(receiptText: string) {
  const encoded = encodeURIComponent(receiptText);

  const intentUrl =
    "intent:print?text=" +
    encoded +
    "#Intent;" +
    "scheme=rawbt;" +
    "package=ru.a402d.rawbtprinter;" +
    "end;";

  window.location.href = intentUrl;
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

export function openBrRawPrinterApp() {
  const schemeIndexKey = "sukoo_br_rawprinter_scheme_index";
  const savedIndex = Number(window.localStorage.getItem(schemeIndexKey) || "0");
  const scheme = BR_RAWPRINTER_URL_SCHEMES[
    Number.isFinite(savedIndex) && savedIndex >= 0
      ? savedIndex % BR_RAWPRINTER_URL_SCHEMES.length
      : 0
  ];

  window.localStorage.setItem(
    schemeIndexKey,
    String((savedIndex + 1) % BR_RAWPRINTER_URL_SCHEMES.length)
  );

  window.location.href = scheme;

  window.setTimeout(() => {
    if (document.visibilityState === "visible") {
      window.location.href = BR_RAWPRINTER_APP_STORE_URL;
    }
  }, 1200);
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

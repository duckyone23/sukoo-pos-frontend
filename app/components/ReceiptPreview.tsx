"use client";

type Props = {
  receipt: string;
  onClose: () => void;
  onPrint?: () => void;
  onSecondaryPrint?: () => void;
  printActionLabel?: string;
  secondaryPrintActionLabel?: string;
  printHint?: string;
  printHref?: string;
  alternatePrintHref?: string;
  alternatePrintActionLabel?: string;
  printerAppUrl?: string;
};

export default function ReceiptPreview({
  receipt,
  onClose,
  onPrint,
  onSecondaryPrint,
  printActionLabel = "Print",
  secondaryPrintActionLabel,
  printHint,
  printHref,
  alternatePrintHref,
  alternatePrintActionLabel,
  printerAppUrl,
}: Props) {
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#17241d]/50 p-4 backdrop-blur-[2px]">
      <div role="dialog" aria-modal="true" aria-label="Preview struk" className="flex max-h-[90dvh] w-full max-w-[380px] flex-col rounded-[24px] bg-[#fffdf8] shadow-2xl">
        {/* Header */}
        <div className="shrink-0 border-b border-[#e3ded3] px-4 py-3.5 text-center font-semibold">
          Preview Struk (58mm)
        </div>

        {/* Receipt content */}
        <div className="min-h-0 overflow-auto bg-white px-5 py-4 font-mono text-[11px] leading-tight text-black whitespace-pre-wrap">
            {receipt}
        </div>

        {/* Actions */}
        <div className="shrink-0 space-y-2 border-t border-[#e3ded3] p-3">
          {printHint && (
            <div className="rounded-xl bg-[#f3ead9] px-3 py-2 text-xs font-semibold text-[#7a5b28]">
              {printHint}
            </div>
          )}

          {printHref && (
            // A native link keeps the app launch directly attached to the tap.
            // Do not fetch a receipt or create a payment in this click path.
            <a href={printHref} className="flex min-h-11 w-full items-center justify-center rounded-xl bg-[#173f2d] px-3 text-center font-semibold text-white">
              {printActionLabel}
            </a>
          )}
          {alternatePrintHref && alternatePrintActionLabel && (
            <a href={alternatePrintHref} className="block py-1 text-center text-xs font-semibold text-[#173f2d] underline">
              {alternatePrintActionLabel}
            </a>
          )}
          <div className="flex gap-2">
            {!printHref && onPrint && (
              <button
                type="button"
                onClick={onPrint}
                className="min-h-11 flex-1 rounded-xl bg-[#173f2d] px-3 font-semibold text-white"
              >
                {printActionLabel}
              </button>
            )}
            {onSecondaryPrint && secondaryPrintActionLabel && (
              <button
                type="button"
                onClick={onSecondaryPrint}
                className="min-h-11 flex-1 rounded-xl border border-[#dcd6ca] bg-white px-3 font-semibold text-[#626862]"
              >
                {secondaryPrintActionLabel}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 flex-1 rounded-xl border border-[#dcd6ca] bg-white px-3 font-semibold text-[#626862]"
            >
              Tutup
            </button>
          </div>
          {printerAppUrl && (
            <a href={printerAppUrl} target="_blank" rel="noopener noreferrer" className="block py-1 text-center text-xs text-[#626862] underline">
              Belum terpasang? Instal aplikasi printer
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

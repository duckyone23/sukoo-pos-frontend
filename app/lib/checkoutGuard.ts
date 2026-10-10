export class CheckoutGuard {
  inFlight = false;
  private completed = false;
  private pending: { signature: string; id: string } | null = null;

  begin(signature: string): string | null {
    if (this.inFlight || this.completed) return null;
    if (this.pending && this.pending.signature !== signature) {
      throw new Error("Pembayaran sebelumnya belum terkonfirmasi. Gunakan pesanan, customer, dan metode yang sama untuk memeriksa pembayaran sebelumnya.");
    }
    if (this.pending?.signature !== signature) {
      this.pending = { signature, id: crypto.randomUUID() };
    }
    this.inFlight = true;
    return this.pending.id;
  }

  confirm() {
    this.completed = true;
    this.pending = null;
  }

  finish() {
    this.inFlight = false;
  }

  reject() {
    this.pending = null;
  }

  cartChanged() {
    this.completed = false;
  }
}

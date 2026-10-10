"use client";

import { createContext, useContext, useState } from "react";
import { CheckoutGuard } from "../lib/checkoutGuard";

type CartItem = {
  product_id: number;
  name: string;
  price: number;
  qty: number;
};

type CartContextType = {
  items: CartItem[];
  addItem: (item: CartItem) => void;
  removeItem: (product_id: number) => void;
  clear: () => void;
  total: number;
  itemCount: number;
  processing: boolean;
  beginPayment: (signature: string) => string | null;
  finishPayment: () => void;
  rejectPayment: () => void;
};

const CartContext = createContext<CartContextType | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [guard] = useState(() => new CheckoutGuard());
  const [processing, setProcessing] = useState(false);

  const beginPayment = (signature: string) => {
    const requestId = guard.begin(signature);
    if (requestId) setProcessing(true);
    return requestId;
  };

  const finishPayment = () => {
    guard.finish();
    setProcessing(false);
  };

  const rejectPayment = () => guard.reject();

  const addItem = (item: CartItem) => {
    if (guard.inFlight) return;
    guard.cartChanged();
    setItems((prev) => {
      const found = prev.find((i) => i.product_id === item.product_id);
      if (found) {
        return prev.map((i) =>
          i.product_id === item.product_id
            ? { ...i, qty: i.qty + 1 }
            : i
        );
      }
      return [...prev, { ...item, qty: 1 }];
    });
  };

  const removeItem = (product_id: number) => {
    if (guard.inFlight) return;
    guard.cartChanged();
    setItems((prev) =>
      prev
        .map((i) =>
          i.product_id === product_id
            ? { ...i, qty: i.qty - 1 }
            : i
        )
        .filter((i) => i.qty > 0)
    );
  };

  const clear = () => {
    guard.confirm();
    setItems([]);
  };

  const total = items.reduce((sum, i) => sum + i.price * i.qty, 0);
  const itemCount = items.reduce((sum, i) => sum + i.qty, 0);

  return (
    <CartContext.Provider
      value={{ items, addItem, removeItem, clear, total, itemCount, processing, beginPayment, finishPayment, rejectPayment }}
    >
      {children}
    </CartContext.Provider>
  );
}

export const useCart = () => useContext(CartContext)!;

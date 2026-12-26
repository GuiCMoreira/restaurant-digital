"use client";

import { useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";
import type { SaleClosedEvent } from "@restaurant/shared-types";
import { API_URL } from "@/lib/api";

interface NewSaleEvent {
  tableNumber: number;
}

interface BillRequestedEvent {
  tableNumber: number;
  requestedAt: string;
}

interface UseWaiterSocketOptions {
  /** Também dispara na reconexão, para buscar o que mudou com a tela suspensa. */
  onConnect?: () => void;
  onSaleClosed?: (event: SaleClosedEvent) => void;
  onNewSale?: (event: NewSaleEvent) => void;
  onBillRequested?: (event: BillRequestedEvent) => void;
}

export function useWaiterSocket({
  onConnect,
  onSaleClosed,
  onNewSale,
  onBillRequested,
}: UseWaiterSocketOptions = {}) {
  const [connected, setConnected] = useState(false);
  const onConnectRef = useRef(onConnect);
  onConnectRef.current = onConnect;
  const onSaleClosedRef = useRef(onSaleClosed);
  onSaleClosedRef.current = onSaleClosed;
  const onNewSaleRef = useRef(onNewSale);
  onNewSaleRef.current = onNewSale;
  const onBillRequestedRef = useRef(onBillRequested);
  onBillRequestedRef.current = onBillRequested;

  useEffect(() => {
    const socket: Socket = io(API_URL);

    socket.on("connect", () => {
      setConnected(true);
      socket.emit("join:waiter");
      onConnectRef.current?.();
    });

    socket.on("disconnect", () => setConnected(false));

    socket.on("sale:closed", (event: SaleClosedEvent) => {
      onSaleClosedRef.current?.(event);
    });

    socket.on("order:new_sale", (event: NewSaleEvent) => {
      onNewSaleRef.current?.(event);
    });

    socket.on("bill:requested", (event: BillRequestedEvent) => {
      onBillRequestedRef.current?.(event);
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  return { connected };
}

"use client";

import { useCallback, useEffect, useState } from "react";
import Navbar from "@/components/Navbar";
import TableCard from "@/components/TableCard";
import ConnectionStatus from "@/components/ConnectionStatus";
import { useWaiterSocket } from "@/hooks/useWaiterSocket";
import TableFilterBar from "@/components/TableFilterBar";
import { useTableFilter } from "@/hooks/useTableFilter";
import type { SaleWithItems } from "@/types/sale";
import { API_URL } from "@/lib/api";

function playNotificationBeep() {
  try {
    const AudioContextClass =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const context = new AudioContextClass();
    const oscillator = context.createOscillator();
    const gain = context.createGain();

    oscillator.type = "sine";
    oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(0.2, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.3);

    oscillator.connect(gain);
    gain.connect(context.destination);

    oscillator.start();
    oscillator.stop(context.currentTime + 0.3);
  } catch {
    // Web Audio API indisponível — ignora o som
  }
}

export default function WaiterHomePage() {
  const [sales, setSales] = useState<SaleWithItems[]>([]);
  const [loading, setLoading] = useState(true);
  const { table, clear: clearFilter } = useTableFilter();

  const loadSales = useCallback(async () => {
    try {
      const response = await fetch(`${API_URL}/sales`);
      if (!response.ok) return;
      const data: SaleWithItems[] = await response.json();
      setSales(data);
    } catch {
      // sale-service indisponível — mantém a última lista carregada
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSales();
    const interval = setInterval(loadSales, 30000);
    return () => clearInterval(interval);
  }, [loadSales]);

  const { connected } = useWaiterSocket({
    onConnect: () => loadSales(),
    onSaleClosed: () => loadSales(),
    onNewSale: () => loadSales(),
    onBillRequested: (event) => {
      if (table === null || event.tableNumber === table) playNotificationBeep();
      loadSales();
    },
  });

  const visibleSales =
    table === null ? sales : sales.filter((sale) => sale.table_number === table);

  return (
    <div className="min-h-screen bg-linen">
      <Navbar />

      <main className="mx-auto max-w-6xl px-6 py-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-serif text-3xl font-bold text-forest">Mesas ativas</h1>
            <p className="mt-1 text-sm text-muted">
              {visibleSales.length} {visibleSales.length === 1 ? "mesa" : "mesas"} com comanda aberta
            </p>
          </div>
          <ConnectionStatus connected={connected} />
        </div>

        <div className="mb-6">
          <TableFilterBar table={table} onClear={clearFilter} />
        </div>

        {!loading && visibleSales.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-24 text-center">
            <span className="text-6xl">🧾</span>
            <p className="text-xl font-medium text-forest">Nenhuma mesa com comanda aberta</p>
            <p className="text-sm text-muted">A comanda abre quando o cliente faz o primeiro pedido</p>
          </div>
        ) : (
          <div className="stagger-list grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visibleSales.map((sale) => (
              <TableCard
                key={sale.id}
                sale={sale}
                billRequested={sale.bill_requested}
                hasActiveOrders={sale.items.some(
                  (item) => item.kitchen_status !== "ready"
                )}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "demo:mesa";

/**
 * A página inicial da demo abre esta tela com ?mesa=N, para cada visitante ver só os
 * próprios pedidos. A escolha vale até fechar a aba.
 */
export function useTableFilter() {
  const [table, setTable] = useState<number | null>(null);

  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("mesa");
    if (fromUrl) window.sessionStorage.setItem(STORAGE_KEY, fromUrl);
    const value = Number(window.sessionStorage.getItem(STORAGE_KEY));
    setTable(Number.isInteger(value) && value > 0 ? value : null);
  }, []);

  const clear = useCallback(() => {
    window.sessionStorage.removeItem(STORAGE_KEY);
    window.history.replaceState(null, "", window.location.pathname);
    setTable(null);
  }, []);

  return { table, clear };
}

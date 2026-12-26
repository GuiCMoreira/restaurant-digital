"use client";

import { useEffect, useState } from "react";
import { API_URL } from "@/lib/api";

const SLOW_AFTER_MS = 2500;
const RETRY_EVERY_MS = 4000;
const GIVE_UP_AFTER_MS = 3 * 60 * 1000;

const RELOAD_KEY = "demo:recarregou";
const MIN_RELOAD_GAP_MS = 60_000;

type Status = "ok" | "waking" | "down";

async function isReady(): Promise<boolean> {
  try {
    const response = await fetch(`${API_URL}/health/ready`, {
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** No máximo uma recarga por minuto, para um servidor instável não prender a página num laço. */
function reloadOnce() {
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_KEY));
    if (Date.now() - last < MIN_RELOAD_GAP_MS) return;
    window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return;
  }
  window.location.reload();
}

/** Avisa quando o servidor gratuito está acordando, para a tela não parecer quebrada. */
export default function ServerStatus() {
  const [status, setStatus] = useState<Status>("ok");

  useEffect(() => {
    let active = true;
    let failed = false;
    const startedAt = Date.now();
    const slowTimer = setTimeout(() => setStatus("waking"), SLOW_AFTER_MS);

    async function check() {
      while (active) {
        if (await isReady()) {
          clearTimeout(slowTimer);
          if (!active) return;
          // As telas já tentaram carregar os dados e falharam: recomeça com o servidor de pé.
          setStatus("ok");
          if (failed) reloadOnce();
          return;
        }
        failed = true;
        if (active && Date.now() - startedAt > GIVE_UP_AFTER_MS) setStatus("down");
        await new Promise((resolve) => setTimeout(resolve, RETRY_EVERY_MS));
      }
    }
    check();

    return () => {
      active = false;
      clearTimeout(slowTimer);
    };
  }, []);

  if (status === "ok") return null;

  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-xl bg-[#1A1A1A] px-5 py-4 text-sm text-white shadow-lg"
    >
      <p className="font-bold">
        {status === "waking" ? "Acordando o servidor da demo" : "Servidor da demo fora do ar"}
      </p>
      <p className="mt-1 text-white/80">
        {status === "waking"
          ? "Ele fica numa hospedagem gratuita e leva cerca de um minuto para ligar. A página recarrega sozinha."
          : "Os pedidos não vão funcionar agora. A página continua tentando reconectar."}
      </p>
    </div>
  );
}

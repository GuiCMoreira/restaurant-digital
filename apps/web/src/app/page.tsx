"use client";

import { useEffect, useState } from "react";

const KITCHEN_APP_URL =
  process.env.NEXT_PUBLIC_KITCHEN_APP_URL ?? "http://localhost:4321";
const WAITER_APP_URL =
  process.env.NEXT_PUBLIC_WAITER_APP_URL ?? "http://localhost:4322";
const STORAGE_KEY = "demo:mesa";

/** Cada visitante ganha uma mesa entre 100 e 999, para um não atrapalhar o pedido do outro. */
function getVisitorTable(): number {
  const drawn = 100 + Math.floor(Math.random() * 900);
  try {
    const saved = Number(window.localStorage.getItem(STORAGE_KEY));
    if (Number.isInteger(saved) && saved >= 100 && saved <= 999) return saved;
    window.localStorage.setItem(STORAGE_KEY, String(drawn));
  } catch {
    // armazenamento bloqueado: a mesa vale só para esta visita
  }
  return drawn;
}

export default function HomePage() {
  const [table, setTable] = useState<number | null>(null);

  useEffect(() => setTable(getVisitorTable()), []);

  const query = table === null ? "" : `?mesa=${table}`;
  const steps = [
    {
      title: "Cliente",
      action: "Abrir o cardápio",
      href: table === null ? "#" : `/mesa/${table}`,
      text: "Escolha os itens e confirme o pedido, como quem está sentado à mesa.",
    },
    {
      title: "Cozinha",
      action: "Abrir a cozinha",
      href: `${KITCHEN_APP_URL}/${query}`,
      text: "O pedido aparece sozinho. Inicie o preparo e marque como pronto.",
    },
    {
      title: "Garçom",
      action: "Abrir o painel",
      href: `${WAITER_APP_URL}/${query}`,
      text: "Quando o cliente pedir a conta, o garçom é avisado e fecha a comanda.",
    },
  ];

  return (
    <main className="mx-auto max-w-4xl px-4 pb-16 pt-10">
      <h1 className="font-serif text-3xl font-bold text-forest sm:text-4xl">
        Um restaurante em três telas
      </h1>
      <p className="mt-3 max-w-2xl text-muted">
        Esta é a demonstração de um cardápio digital em que cliente, cozinha e garçom
        conversam em tempo real. Abra as três telas lado a lado e acompanhe um pedido do
        começo ao fim.
      </p>
      <p className="mt-4 inline-block rounded-full bg-mist px-4 py-1.5 text-sm font-medium text-forest">
        {table === null ? "Separando a sua mesa..." : `A sua mesa é a ${table}`}
      </p>

      <ol className="mt-8 grid gap-4 md:grid-cols-3">
        {steps.map((step, index) => (
          <li
            key={step.title}
            className="flex flex-col rounded-lg border border-black/10 bg-white p-5"
          >
            <h2 className="font-serif text-xl font-bold text-forest">
              {index + 1}. {step.title}
            </h2>
            <p className="mb-5 mt-2 text-sm text-muted">{step.text}</p>
            <a
              href={step.href}
              target="_blank"
              rel="noreferrer"
              aria-disabled={table === null}
              className={`mt-auto rounded-lg bg-forest py-2.5 text-center font-medium text-linen transition-colors hover:bg-fern ${
                table === null ? "pointer-events-none opacity-60" : ""
              }`}
            >
              {step.action}
            </a>
          </li>
        ))}
      </ol>

      <p className="mt-8 text-sm text-muted">
        Os pedidos são fictícios e apagados depois de 24 horas. O código está no{" "}
        <a
          href="https://github.com/GuiCMoreira/restaurant-digital"
          target="_blank"
          rel="noreferrer"
          className="font-medium text-forest underline"
        >
          GitHub
        </a>
        .
      </p>
    </main>
  );
}

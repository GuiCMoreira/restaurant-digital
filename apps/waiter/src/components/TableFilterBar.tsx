interface TableFilterBarProps {
  table: number | null;
  onClear: () => void;
}

const WEB_APP_URL =
  process.env.NEXT_PUBLIC_WEB_APP_URL ?? "http://localhost:4320";

export default function TableFilterBar({ table, onClear }: TableFilterBarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-mist text-forest px-4 py-2 text-sm">
      {table === null ? (
        <span>Mostrando as mesas de todos os visitantes da demo.</span>
      ) : (
        <span>
          Mostrando só a sua mesa, a <strong>{table}</strong>.{" "}
          <button type="button" onClick={onClear} className="font-medium underline">
            Ver todas
          </button>
        </span>
      )}
      <a href={WEB_APP_URL} className="font-medium underline">
        Início da demo
      </a>
    </div>
  );
}

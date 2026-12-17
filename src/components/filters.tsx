import { useNavigate } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { BRANDS, CERTS, GEMS, METALS } from "@/lib/maison/catalog";
import { jewelrySearch, type JewelrySearch } from "@/lib/maison/search";

export type CatalogSort = "rec" | "asc" | "desc";

const LINE = ["white-gold", "rose-gold", "yellow-gold", "platinum"];

export function JewelryFilters({
  search,
  path,
  category,
  sort,
  onSort,
}: {
  search: JewelrySearch;
  path: "/jewelry" | "/jewelry/$category";
  category?: string;
  sort: CatalogSort;
  onSort: (sort: CatalogSort) => void;
}) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  function apply(partial: Partial<JewelrySearch>) {
    const next = { ...search, ...partial };
    if (path === "/jewelry/$category" && category) {
      void navigate({ to: path, params: { category }, search: next });
      return;
    }
    void navigate({ to: "/jewelry", search: next });
  }

  function toggle(key: "metal" | "gem" | "brand" | "cert", value: string) {
    apply({ [key]: search[key] === value ? "" : value });
  }

  return (
    <div>
      <button
        type="button"
        className="mb-4 text-[11px] uppercase tracking-[0.16em] lg:hidden"
        onClick={() => setOpen((value) => !value)}
      >
        {open ? "Hide filters" : "Show filters"}
      </button>
      <div className={`${open ? "grid" : "hidden lg:grid"} gap-8`}>
        <fieldset>
          <legend className="text-[12px] font-semibold uppercase tracking-[0.14em]">Sort by</legend>
          <div className="mt-3 grid gap-2">
            <Radio name="sort" checked={sort === "asc"} onChange={() => onSort("asc")} label="Price low to high" />
            <Radio name="sort" checked={sort === "desc"} onChange={() => onSort("desc")} label="Price high to low" />
            <Radio name="sort" checked={sort === "rec"} onChange={() => onSort("rec")} label="Recommended" />
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-[12px] font-semibold uppercase tracking-[0.14em]">Filter by</legend>
          <div className="mt-3 grid gap-2">
            <Check
              checked={search.phase === "live"}
              onChange={() => apply({ phase: search.phase === "live" ? "" : "live" })}
              label="Available online"
            />
            <Check
              checked={search.condition === "new"}
              onChange={() => apply({ condition: search.condition === "new" ? "" : "new" })}
              label="New"
            />
          </div>
        </fieldset>
        <Fold title="Metal">
          {METALS.filter((item) => LINE.includes(item.value)).map((item) => (
            <Check key={item.value} checked={search.metal === item.value} onChange={() => toggle("metal", item.value)} label={item.label} />
          ))}
        </Fold>
        <Fold title="Stone">
          {GEMS.map((item) => (
            <Check key={item.value} checked={search.gem === item.value} onChange={() => toggle("gem", item.value)} label={item.label} />
          ))}
        </Fold>
        <Fold title="Maison">
          {BRANDS.filter((item) => item.value !== "independent").map((item) => (
            <Check key={item.value} checked={search.brand === item.value} onChange={() => toggle("brand", item.value)} label={item.label} />
          ))}
        </Fold>
        <Fold title="Certificate">
          {CERTS.map((item) => (
            <Check key={item.value} checked={search.cert === item.value} onChange={() => toggle("cert", item.value)} label={item.label} />
          ))}
        </Fold>
        <button
          type="button"
          className="text-left text-[11px] uppercase tracking-[0.14em] underline underline-offset-4"
          onClick={() => {
            onSort("rec");
            apply(jewelrySearch({ tier: search.tier }));
          }}
        >
          Clear filters
        </button>
      </div>
    </div>
  );
}

function Fold({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <fieldset>
      <legend className="w-full">
        <button
          type="button"
          className="flex w-full items-center justify-between text-[12px] font-semibold uppercase tracking-[0.14em]"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
        >
          {title}
          <span aria-hidden>{open ? "⌃" : "⌄"}</span>
        </button>
      </legend>
      {open ? <div className="mt-3 grid gap-2">{children}</div> : null}
    </fieldset>
  );
}

function Radio({ name, checked, onChange, label }: { name: string; checked: boolean; onChange: () => void; label: string }) {
  return (
    <label className="flex items-center gap-3 text-[11px] uppercase tracking-[0.12em]">
      <input type="radio" name={name} checked={checked} onChange={onChange} className="size-3.5 accent-black" />
      {label}
    </label>
  );
}

function Check({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <label className="flex items-center gap-3 text-[11px] uppercase tracking-[0.12em]">
      <input type="checkbox" checked={checked} onChange={onChange} className="size-3.5 accent-black" />
      {label}
    </label>
  );
}

import { Link } from "@tanstack/react-router";

const LINKS = [
  { to: "/admin", label: "Desk" },
  { to: "/admin/overview", label: "Overview" },
  { to: "/admin/revenue", label: "Revenue" },
  { to: "/admin/applications", label: "Account requests" },
  { to: "/admin/users", label: "Accounts" },
  { to: "/admin/catalog", label: "Products" },
  { to: "/admin/messages", label: "Messages" },
  { to: "/admin/payments", label: "Test payments" },
] as const;

export function AdminNav() {
  return (
    <nav className="mt-6 flex flex-wrap gap-2 text-sm" aria-label="House desk">
      {LINKS.map((item) => (
        <Link
          key={item.to}
          to={item.to}
          className="inline-flex min-h-11 items-center border border-line bg-white px-3 hover:bg-paper"
        >
          {item.label}
        </Link>
      ))}
      <a
        href="mailto:goharon.team@gmail.com?subject=Goharon"
        className="inline-flex min-h-11 items-center border border-line bg-white px-3 hover:bg-paper"
      >
        Email
      </a>
    </nav>
  );
}

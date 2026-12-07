import { Link, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function NotFound() {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <div className="mx-auto max-w-3xl px-4 py-16 text-center sm:px-6 lg:py-24">
      <p className="text-sm font-semibold uppercase tracking-wider text-primary">Error 404</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-foreground">Page not found</h1>
      <p className="mt-3 text-muted-foreground">
        The page at <span className="font-mono">{location.pathname}</span> does not exist.
      </p>
      <Link to="/" className={cn(buttonVariants(), "mt-8")}>
        Return to overview
      </Link>
    </div>
  );
}

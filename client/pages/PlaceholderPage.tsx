import { Link } from "react-router-dom";
import { Sparkles } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function PlaceholderPage({ title }: { title: string }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:py-24">
      <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center sm:p-12">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-accent">
          <Sparkles className="h-6 w-6 text-accent-foreground" aria-hidden="true" />
        </div>
        <h1 className="mt-5 text-2xl font-bold text-foreground">{title}</h1>
        <p className="mx-auto mt-3 max-w-md text-muted-foreground">
          This section is a placeholder. Keep prompting to describe what {title.toLowerCase()} should
          contain and it will be built out next.
        </p>
        <Link to="/" className={cn(buttonVariants({ variant: "outline" }), "mt-8")}>
          Back to overview
        </Link>
      </div>
    </div>
  );
}

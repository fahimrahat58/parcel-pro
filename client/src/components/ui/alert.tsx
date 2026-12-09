import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import { cn } from "@/lib/utils";

export function Alert({ variant = "info", title, message, className }: { variant?: "info"|"error"|"success"; title?: string; message: string; className?: string }) {
  const styles = {
    info: "border-blue-200 bg-blue-50 text-blue-900",
    error: "border-red-200 bg-red-50 text-red-900",
    success: "border-emerald-200 bg-emerald-50 text-emerald-900",
  } as const;
  const Icon = variant === "error" ? AlertCircle : variant === "success" ? CheckCircle2 : Info;
  return (
    <div className={cn("flex gap-3 rounded-lg border p-4 text-sm", styles[variant], className)} role={variant === "error" ? "alert" : "status"}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div>
        {title && <p className="font-medium">{title}</p>}
        <p className={title ? "mt-1" : ""}>{message}</p>
      </div>
    </div>
  );
}
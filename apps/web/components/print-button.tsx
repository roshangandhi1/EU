"use client";
import { Icon } from "@/components/icons";

/** Opens the browser's print dialog, where the page can also be saved as PDF. */
export function PrintButton({ label, className = "btn secondary sm no-print" }: { label: string; className?: string }) {
  return <button type="button" className={className} onClick={() => window.print()}><Icon name="receipt" size={15} />{label}</button>;
}

export function callLabel(
  category: string,
  status: string,
  outcome: string | null,
  notes: string | null,
) {
  if (notes?.includes("Appointment booked during call")) return "Appointment booked";
  if (notes?.includes("Appointment booking unconfirmed")) return "Booking unconfirmed";
  if (category === "booking" && !outcome && status === "completed") return "Booking incomplete";
  if (status === "callback") return "Callback requested";
  if (outcome === "callback_scheduled") return "Callback scheduled";
  if (outcome === "resolved_by_ai" || outcome === "resolved_by_staff") return "Resolved";
  if (status === "completed" && !outcome) return "Unresolved";
  return "";
}
export function range7(period: string, today: string, start: string, end: string) {
  if (period === "all") return {};
  const from =
    period === "custom"
      ? start
      : period === "month"
        ? today.slice(0, 7) + "-01"
        : period === "week"
          ? new Date(Date.parse(today) - 6 * 86400000).toISOString().slice(0, 10)
          : today;
  const to = period === "custom" ? end : today;
  return { from, to, invalid: !from || !to || from > to };
}
export type Activity = {
  appointments: number;
  statuses: Record<string, number>;
  plans: Record<string, number>;
  outcomes: Record<string, number>;
  calls: number;
  missed: number;
  browser: number;
  bookings: number;
  enquiries: number;
  open: number;
  seen: number;
  returning: number;
  wait: number | null;
  measured: number;
  trend: { day: string; appointments: number; completed: number; calls: number; missed: number }[];
};

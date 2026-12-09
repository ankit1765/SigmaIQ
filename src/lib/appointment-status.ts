export const APPOINTMENT_STATUSES = ["requested", "booked", "completed"] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  requested: "Requested",
  booked: "Booked",
  completed: "Completed",
};

/** Colours for a light background (report header, request list). */
export const APPOINTMENT_STATUS_PILL: Record<AppointmentStatus, string> = {
  requested: "bg-amber-100 text-amber-900 ring-amber-300",
  booked: "bg-sky-100 text-sky-900 ring-sky-300",
  completed: "bg-emerald-100 text-emerald-900 ring-emerald-300",
};

/** Text colours for the dark appointment list. */
export const APPOINTMENT_STATUS_TEXT: Record<AppointmentStatus, string> = {
  requested: "text-amber-700",
  booked: "text-sky-700",
  completed: "text-emerald-700",
};

export function asAppointmentStatus(value: unknown): AppointmentStatus {
  return APPOINTMENT_STATUSES.includes(value as AppointmentStatus) ? (value as AppointmentStatus) : "requested";
}
export const isAppointmentStatus = (value: unknown): value is AppointmentStatus =>
  APPOINTMENT_STATUSES.includes(value as AppointmentStatus);

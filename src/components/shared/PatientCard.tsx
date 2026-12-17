import { Mail, Phone, UserRound } from "lucide-react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { practitionerName, type Patient } from "@/data/mock";
import { formatDate, initials } from "@/lib/format";

import { StatusBadge } from "./StatusBadge";

export function PatientCard({ patient }: { patient: Patient }) {
  return (
    <div className="rounded-lg border bg-card p-5">
      <div className="flex items-start gap-4">
        <Avatar className="size-12">
          <AvatarFallback className="bg-accent font-medium text-accent-foreground">
            {initials(patient.name)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-lg font-semibold text-foreground">{patient.name}</h2>
            <span className="rounded border px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
              {patient.id}
            </span>
          </div>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {patient.age} years · {patient.sex === "F" ? "Female" : "Male"} · Born{" "}
            {formatDate(patient.dob, false)}
          </p>
        </div>
      </div>
      <dl className="mt-4 grid gap-3 border-t pt-4 text-sm sm:grid-cols-2">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Phone className="size-4 shrink-0" aria-hidden="true" />
          <dd className="truncate">{patient.phone}</dd>
        </div>
        <div className="flex items-center gap-2 text-muted-foreground">
          <Mail className="size-4 shrink-0" aria-hidden="true" />
          <dd className="truncate">{patient.email}</dd>
        </div>
        <div className="flex items-center gap-2 text-muted-foreground">
          <UserRound className="size-4 shrink-0" aria-hidden="true" />
          <dd className="truncate">{practitionerName(patient.primaryPractitionerId)}</dd>
        </div>
        <div className="flex items-center gap-2">
          <dt className="text-muted-foreground">Registration</dt>
          <dd>
            <StatusBadge status={patient.registration} />
          </dd>
        </div>
      </dl>
    </div>
  );
}

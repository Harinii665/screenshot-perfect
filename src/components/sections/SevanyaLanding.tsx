import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  CalendarCheck,
  Check,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  Github,
  HeartPulse,
  LayoutDashboard,
  PhoneCall,
  ShieldCheck,
  Stethoscope,
  Users,
  ChartColumn,
  Clock3,
} from "lucide-react";
import { Logo, LogoMark } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/shared/StatusBadge";
import {
  initialAppointments,
  PERSONA_PATIENT_ID,
  getPatient,
  isUpcoming,
  practitionerName,
} from "@/data/mock";
import { formatDate } from "@/lib/format";
import { WORKSPACES, type WorkspaceId } from "@/lib/workspaces";

const repository = "https://github.com/Harinii665/screenshot-perfect";
const shell = "mx-auto max-w-7xl px-5 sm:px-8";
const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring rounded-sm";
export const publicInfoPages = ["about", "privacy", "terms", "contact"] as const;
export type PublicInfo = (typeof publicInfoPages)[number];
export function parsePublicInfo(value: unknown): PublicInfo | undefined {
  return publicInfoPages.find((page) => page === value);
}

const workspaceCopy: Record<WorkspaceId, string> = {
  patient: "Appointments, visit status, reminders, administrative AI help and published summaries.",
  clinical: "Assigned visits, pre-visit review and clinician-controlled documentation.",
  operations: "Registration, appointments, check-in, queues and simulated calls.",
  management: "Saved appointment, patient-flow and call analytics.",
  admin: "Organisation members, invitations, practitioners and audit history.",
};

const features = [
  {
    icon: PhoneCall,
    title: "Multilingual AI reception & assistance",
    description:
      "Simulate an English, Telugu or Hindi call, ask administrative questions and book visits with confirmation.",
  },
  {
    icon: CalendarDays,
    title: "Appointment management",
    description: "Book, confirm and cancel saved appointments and see upcoming follow-ups.",
  },
  {
    icon: ClipboardCheck,
    title: "Registration and patient flow",
    description: "Verify registrations, check patients in, issue queue tokens and track visits.",
  },
  {
    icon: Stethoscope,
    title: "Clinical workflow assistance",
    description:
      "Review assigned visits and organise fictional clinician-authored notes for human review.",
  },
  {
    icon: HeartPulse,
    title: "Continuity of care",
    description:
      "View clinician-approved summaries, follow-up instructions and in-portal appointment reminders.",
  },
  {
    icon: ChartColumn,
    title: "Operational visibility",
    description: "Review recorded appointment statuses, patient flow and call outcomes.",
  },
];
const stages = [
  {
    icon: PhoneCall,
    title: "Enquire & book",
    description: "Appointment request and confirmation.",
  },
  { icon: ClipboardList, title: "Register", description: "Create or verify a patient record." },
  { icon: Users, title: "Check in", description: "Issue a queue token and manage the visit." },
  { icon: Stethoscope, title: "Consult", description: "Review and document the consultation." },
  {
    icon: CalendarCheck,
    title: "Follow up",
    description: "Publish a summary and arrange next visits.",
  },
];
const faqs = [
  {
    question: "What is Sevanya?",
    answer:
      "Sevanya is an AI-enabled healthcare experience and workflow coordination prototype, designed to connect patient access, administrative workflows and clinical support alongside existing healthcare systems.",
  },
  {
    question: "Can I explore without an account?",
    answer:
      "Yes. Explore Demo opens the public fictional workspaces. You can switch demo roles there without signing in. The separate private test organisation requires an account and an invitation linked to an authorised role.",
  },
  {
    question: "Can the voice receptionist receive real telephone calls?",
    answer:
      "Not yet. It supports browser-based simulated calls, including typed or spoken fictional requests. Real telephone integration is planned, not connected.",
  },
  {
    question: "Does Sevanya offer medical advice?",
    answer:
      "No. Its AI features assist with administrative questions and organise existing fictional information. Clinicians review and approve patient-facing material. The platform does not diagnose, prescribe, triage or recommend treatment.",
  },
  {
    question: "Can I enter real patient information?",
    answer:
      "No. Both public and private test workspaces are for fictional records only. Do not enter real patient information, clinical documents or sensitive details.",
  },
];

function DemoButton() {
  return (
    <Button asChild size="lg" className="h-11 px-5">
      <Link to="/app/$workspace" params={{ workspace: "patient" }}>
        Explore public demo <ArrowRight aria-hidden="true" />
      </Link>
    </Button>
  );
}
function InfoLink({ info, children }: { info: PublicInfo; children: React.ReactNode }) {
  // Full-document links make information views independently shareable without
  // adding a generated route or interfering with the existing workspace router.
  return (
    <a
      className={focus + " hover:text-primary hover:underline underline-offset-4"}
      href={"/?info=" + info}
    >
      {children}
    </a>
  );
}
function PublicHeader({ home }: { home: boolean }) {
  return (
    <header className="border-b bg-card">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-card focus:p-3"
      >
        Skip to content
      </a>
      <div className={shell + " flex flex-wrap items-center justify-between gap-3 py-4"}>
        <Link to="/" className={focus} aria-label="Sevanya home">
          <Logo />
        </Link>
        <div className="flex items-center gap-2 md:order-3">
          <Button asChild variant="ghost" size="sm">
            <Link to="/portal">Sign in</Link>
          </Button>
          <Button asChild size="sm">
            <Link to="/app/$workspace" params={{ workspace: "patient" }}>
              Explore Demo <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </div>
        <nav
          aria-label="Main navigation"
          className="order-last flex w-full flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground md:order-2 md:w-auto md:justify-center"
        >
          {(["about", "features", "how-it-works", "workspaces", "faq"] as const).map((id) => (
            <a
              key={id}
              className={focus + " hover:text-primary"}
              href={(home ? "" : "/") + "#" + id}
            >
              {id === "how-it-works"
                ? "How it works"
                : id === "faq"
                  ? "FAQ"
                  : id.charAt(0).toUpperCase() + id.slice(1)}
            </a>
          ))}
          <InfoLink info="contact">Contact</InfoLink>
        </nav>
      </div>
    </header>
  );
}

function PublicFooter() {
  return (
    <footer className="border-t bg-muted/40">
      <div className={shell + " py-12"}>
        <div className="grid gap-9 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
          <div className="max-w-xs">
            <Link to="/" className={focus} aria-label="Sevanya home">
              <Logo />
            </Link>
            <p className="mt-3 font-medium text-foreground">
              Connecting care. Simplifying journeys.
            </p>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              AI-enabled healthcare workflow coordination, built as a fictional demonstration
              platform.
            </p>
          </div>
          <div className="space-y-3 text-sm">
            <h2 className="font-semibold">Platform</h2>
            <ul className="space-y-2.5 text-muted-foreground">
              <li>
                <InfoLink info="about">About Sevanya</InfoLink>
              </li>
              <li>
                <a className={focus + " hover:text-primary"} href="/#features">
                  Features
                </a>
              </li>
              <li>
                <a className={focus + " hover:text-primary"} href="/#workspaces">
                  Workspaces
                </a>
              </li>
              <li>
                <Link className={focus + " hover:text-primary"} to="/portal">
                  Sign in
                </Link>
              </li>
            </ul>
          </div>
          <div className="space-y-3 text-sm">
            <h2 className="font-semibold">Resources</h2>
            <ul className="space-y-2.5 text-muted-foreground">
              <li>
                <a className={focus + " hover:text-primary"} href="/#faq">
                  FAQ
                </a>
              </li>
              <li>
                <InfoLink info="privacy">Privacy information</InfoLink>
              </li>
              <li>
                <InfoLink info="terms">Demo terms of use</InfoLink>
              </li>
              <li>
                <InfoLink info="contact">Contact & support</InfoLink>
              </li>
            </ul>
          </div>
          <div className="space-y-3 text-sm">
            <h2 className="font-semibold">Developer</h2>
            <p className="text-muted-foreground">Harini Gowd</p>
            <a
              className={
                focus + " inline-flex items-center gap-2 text-muted-foreground hover:text-primary"
              }
              href={repository}
              target="_blank"
              rel="noreferrer"
            >
              <Github className="size-4" aria-hidden="true" /> GitHub repository{" "}
              <ArrowUpRight className="size-3" aria-hidden="true" />
            </a>
          </div>
        </div>
        <div className="mt-9 flex flex-wrap items-center justify-between gap-3 border-t pt-5 text-xs text-muted-foreground">
          <p>© 2026 Sevanya</p>
          <p>Demonstration platform · Fictional data only · Not for medical care</p>
        </div>
      </div>
    </footer>
  );
}

// A compact, accessible product preview from the existing public demo data.
// No private workspace query or invented performance metrics are used.
function PatientPreview() {
  const patient = getPatient(PERSONA_PATIENT_ID);
  const upcoming = initialAppointments
    .filter((a) => a.patientId === PERSONA_PATIENT_ID && isUpcoming(a))
    .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const next = upcoming[0];
  return (
    <div className="relative rounded-[1.8rem] border border-primary/15 bg-accent/55 p-3 sm:p-6 lg:p-8">
      <div className="overflow-hidden rounded-2xl border bg-card shadow-xl shadow-primary/10">
        <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
          <div className="flex items-center gap-2">
            <LogoMark className="size-7" />
            <p className="text-sm font-semibold">Patient Portal</p>
          </div>
          <span className="text-xs font-medium text-muted-foreground">Public demo</span>
        </div>
        <div className="flex">
          <div
            className="hidden w-11 shrink-0 flex-col items-center gap-5 border-r bg-muted/30 py-5 sm:flex"
            aria-hidden="true"
          >
            <LayoutDashboard className="size-4 text-primary" />
            <CalendarDays className="size-4 text-muted-foreground" />
            <ClipboardCheck className="size-4 text-muted-foreground" />
            <HeartPulse className="size-4 text-muted-foreground" />
          </div>
          <div className="min-w-0 flex-1 space-y-4 p-4 sm:p-5">
            <div>
              <p className="text-sm text-muted-foreground">Your care at a glance</p>
              <p className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">
                Good morning, {patient?.name.split(" ")[0] ?? "there"}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border p-3">
                <CalendarDays className="size-4 text-primary" aria-hidden="true" />
                <p className="mt-2 text-xs text-muted-foreground">Next appointment (demo date)</p>
                <p className="mt-1 text-xl font-semibold">{next?.time ?? "—"}</p>
                {next && (
                  <p className="mt-1 text-xs text-muted-foreground">{formatDate(next.date)}</p>
                )}
              </div>
              <div className="rounded-xl border p-3">
                <ClipboardCheck className="size-4 text-primary" aria-hidden="true" />
                <p className="mt-2 text-xs text-muted-foreground">Registration</p>
                <p className="mt-1 text-lg font-semibold">{patient?.registration ?? "—"}</p>
              </div>
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">Upcoming appointments</p>
                <Link
                  to="/app/$workspace"
                  params={{ workspace: "patient" }}
                  className={
                    focus + " inline-flex items-center gap-1 text-xs font-medium text-primary"
                  }
                >
                  View portal <ArrowRight className="size-3" aria-hidden="true" />
                </Link>
              </div>
              <div className="space-y-2">
                {upcoming.slice(0, 2).map((a) => (
                  <div
                    key={a.id}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-xl border p-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{a.type}</p>
                      <p className="text-xs text-muted-foreground">
                        {practitionerName(a.practitionerId)}
                      </p>
                      <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                        <Clock3 className="size-3 shrink-0" aria-hidden="true" />{" "}
                        {formatDate(a.date)} · {a.time}
                      </p>
                    </div>
                    <StatusBadge status={a.status} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      <p className="mt-3 text-center text-xs text-muted-foreground">
        Preview using fictional public demo records
      </p>
    </div>
  );
}

function HomeContent() {
  return (
    <main id="main-content">
      <section
        className={
          shell +
          " grid items-center gap-9 py-12 sm:py-18 lg:grid-cols-[1.02fr_1fr] lg:gap-14 lg:py-20"
        }
      >
        <div>
          <h1 className="max-w-xl text-4xl font-semibold leading-[1.12] tracking-tight text-foreground sm:text-5xl xl:text-6xl">
            Connecting care.
            <br />
            <span className="text-primary">Simplifying journeys.</span>
          </h1>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-muted-foreground">
            Sevanya is an AI-enabled healthcare experience and workflow coordination platform for
            patients, clinicians and hospital teams.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <DemoButton />
            <Button asChild variant="outline" size="lg" className="h-11 px-5">
              <Link to="/portal">Sign in to your workspace</Link>
            </Button>
          </div>
          <p className="mt-4 max-w-lg text-sm text-muted-foreground">
            Explore without an account. Private test workspaces require a linked invitation.
            Fictional data only.
          </p>
        </div>
        <PatientPreview />
      </section>
      <section className="border-y bg-muted/45" id="about">
        <div className={shell + " grid gap-5 py-11 lg:grid-cols-[1fr_1.35fr] lg:items-center"}>
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            One connected journey, from first contact to follow-up.
          </h2>
          <div>
            <p className="leading-relaxed text-muted-foreground">
              Sevanya brings communication, scheduling, patient flow and clinical workflow
              assistance together. It is designed to complement existing healthcare systems, not
              replace them.
            </p>
            <p className="mt-3 text-sm font-medium text-primary">
              <InfoLink info="about">
                About the project <span aria-hidden="true">↗</span>
              </InfoLink>
            </p>
          </div>
        </div>
      </section>
      <section id="features" className={shell + " py-14 sm:py-20"}>
        <div className="max-w-2xl">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Capabilities in the MVP
          </h2>
          <p className="mt-3 text-muted-foreground">
            Implemented workflows in the private fictional test platform. The public demo has
            separate sample data and labels planned screens.
          </p>
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map(({ icon: Icon, title, description }) => (
            <article key={title} className="rounded-2xl border bg-card p-6">
              <span className="inline-flex size-11 items-center justify-center rounded-xl bg-accent text-primary">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-lg font-semibold tracking-tight">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
            </article>
          ))}
        </div>
      </section>
      <section id="how-it-works" className="border-y bg-muted/40">
        <div className={shell + " py-14 sm:py-16"}>
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">How Sevanya works</h2>
          <p className="mt-2 text-muted-foreground">
            Follow a fictional patient across teams and stages of a visit.
          </p>
          <ol className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {stages.map(({ icon: Icon, title, description }, i) => (
              <li key={title} className="relative rounded-xl border bg-card p-5">
                <div className="flex items-center justify-between gap-2">
                  <Icon className="size-5 text-primary" aria-hidden="true" />
                  <span className="text-xs font-medium text-muted-foreground">Step {i + 1}</span>
                </div>
                <h3 className="mt-4 font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
                {i < stages.length - 1 && (
                  <ArrowRight
                    aria-hidden="true"
                    className="absolute -right-2.5 top-1/2 z-10 hidden size-4 rounded-full bg-card text-primary lg:block"
                  />
                )}
              </li>
            ))}
          </ol>
        </div>
      </section>
      <section id="workspaces" className={shell + " py-14 sm:py-20"}>
        <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Five dedicated workspaces
        </h2>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          Explore each role in the public demo. Private access is assigned by organisation
          invitations, not by switching demo roles.
        </p>
        <div className="mt-8 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {WORKSPACES.map((ws) => (
            <Link
              key={ws.id}
              to="/app/$workspace"
              params={{ workspace: ws.id }}
              className={
                focus +
                " group flex items-start gap-4 rounded-xl border bg-card p-5 transition-colors hover:border-primary/50 hover:bg-accent/20"
              }
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-muted text-primary">
                <ws.icon className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="font-semibold">{ws.name}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {workspaceCopy[ws.id]}
                </p>
              </div>
              <ArrowUpRight className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
            </Link>
          ))}
        </div>
      </section>
      <section className={shell + " pb-14 sm:pb-20"}>
        <div className="grid gap-5 rounded-2xl border border-primary/15 bg-accent/40 p-6 sm:p-9 lg:grid-cols-[1fr_1fr] lg:items-center">
          <div>
            <ShieldCheck className="size-8 text-primary" aria-hidden="true" />
            <h2 className="mt-4 text-2xl font-semibold tracking-tight">
              Responsible AI and human oversight
            </h2>
            <p className="mt-3 leading-relaxed text-muted-foreground">
              AI assists with administrative questions and clinical note organisation, not
              autonomous medical decisions.
            </p>
          </div>
          <ul className="space-y-3 text-sm text-foreground">
            {[
              "Role-based access in the private test workspace",
              "Clinician review before publishing summaries",
              "No diagnosis, prescribing, triage or treatment recommendations",
              "Fictional records only",
            ].map((t) => (
              <li className="flex items-start gap-2.5" key={t}>
                <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                {t}
              </li>
            ))}
          </ul>
        </div>
      </section>
      <section id="faq" className="border-t bg-muted/35">
        <div className={shell + " grid gap-7 py-14 sm:py-18 lg:grid-cols-[0.7fr_1.3fr]"}>
          <div>
            <h2 className="text-3xl font-semibold tracking-tight">Frequently asked questions</h2>
            <p className="mt-3 text-sm text-muted-foreground">
              Learn what is connected and what remains a demonstration.
            </p>
          </div>
          <div className="divide-y rounded-xl border bg-card px-5 sm:px-6">
            {faqs.map(({ question, answer }) => (
              <details className="group py-4" key={question}>
                <summary
                  className={
                    focus +
                    " flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium [&::-webkit-details-marker]:hidden"
                  }
                >
                  {question}
                  <ChevronDown
                    className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <p className="mt-3 pr-5 text-sm leading-relaxed text-muted-foreground">{answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
      <section className={shell + " py-12 text-center sm:py-16"}>
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Explore the connected care journey.
        </h2>
        <p className="mx-auto mt-3 max-w-lg text-muted-foreground">
          Start with the public demo, or sign in to your invited fictional organisation.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <DemoButton />
          <Button asChild size="lg" variant="outline" className="h-11">
            <Link to="/portal">Sign in</Link>
          </Button>
        </div>
      </section>
    </main>
  );
}

const information = {
  about: {
    title: "About Sevanya",
    intro: "An AI-enabled connected healthcare workflow MVP, developed by Harini Gowd.",
    sections: [
      {
        title: "Our Vision",
        body: "To create a connected, accessible and intelligent healthcare ecosystem where patients, healthcare professionals and administrative teams can coordinate care seamlessly, from the first interaction to ongoing follow-up.",
      },
      {
        title: "Our Mission",
        body: "To simplify healthcare experiences, reduce administrative burden and improve continuity of care through responsible AI, multilingual communication and connected digital workflows, while complementing existing healthcare systems and preserving human oversight.",
      },
      {
        title: "The current prototype",
        body: "Five workspaces serve patient, clinical, operational, management and administrative roles. The private fictional organisation connects workflows with an authenticated database. The public demo uses separate fictional records and includes labelled previews of planned features.",
      },
      {
        title: "What AI does",
        body: "AI assists with administrative questions and intent classification, pre-visit fact ordering and clinician-authored note organisation. In-portal reminders help patients track appointments. Voice calls are browser simulations; AI does not diagnose, provide treatment recommendations or publish clinical documentation on its own.",
      },
      {
        title: "Future development",
        body: "Live telephone connectivity, real healthcare-system interoperability, external notifications, prescriptions, diagnostic results and secure messaging are outside the current private MVP.",
      },
    ],
  },
  privacy: {
    title: "Privacy information for the demo",
    intro:
      "Sevanya is a fictional-data prototype. This notice describes the current application design, not a production healthcare privacy or compliance certification.",
    sections: [
      {
        title: "What the public demo uses",
        body: "The public demo displays fictional sample records. Some simulator history may be saved in your browser storage. Demo role switching is not authentication.",
      },
      {
        title: "Private test accounts and records",
        body: "Supabase provides sign-in and database access for the invited fictional organisation. Account sessions use browser storage where available. The application stores fictional workflow records, selected call outcomes, callback requests and audit events. Private clinician notes and separately published patient summaries have distinct access controls.",
      },
      {
        title: "Optional AI and voice processing",
        body: "Groq processes supported fictional AI requests and Sarvam processes audio or text for simulated voice calls. Browser voice features may also use your browser's speech services. Do not enter real patient data or identifying information in these tools. The application does not save simulated-call audio or transcripts to the organisation database; third-party retention and processing have not been independently reviewed.",
      },
      {
        title: "Your choices",
        body: "Use typed requests or skip the optional AI features; you can sign out after using a private account. Clearing site data removes browser-held demo history and session data but does not delete records saved in the private database. Use the project repository for demo support, without sharing secrets or personal records.",
      },
    ],
  },
  terms: {
    title: "Demo terms of use",
    intro:
      "Guidelines for evaluating the fictional Sevanya prototype. These are demo usage instructions, not production commercial or healthcare terms.",
    sections: [
      {
        title: "Fictional use only",
        body: "Use invented names, contact details and clinical statements. Never use Sevanya as a system of record for actual care or upload real medical documents.",
      },
      {
        title: "Account access",
        body: "Use only the account and organisation invitation intended for you. Do not share passwords, invitation codes, demo access codes or other credentials. Public demo roles do not grant real private workspace access.",
      },
      {
        title: "No medical decisions or real telephone calls",
        body: "Sevanya is a test platform, not a medical device, emergency service or clinical decision system. It does not offer diagnosis or treatment advice. Call centre scenarios are browser simulations, not real telephone calls.",
      },
      {
        title: "Prototype limitations",
        body: "Features marked planned are not implemented in the relevant workspace. The test platform may be changed, reset or unavailable. Do not rely on it for clinical, appointment or emergency needs.",
      },
    ],
  },
  contact: {
    title: "Contact & support",
    intro:
      "Questions about the Sevanya project, a demonstration workflow or a reproducible software issue?",
    sections: [
      {
        title: "Project developer",
        body: "Harini Gowd develops Sevanya as an AI-enabled healthcare workflow MVP. The project repository contains the source code and project documentation.",
      },
      {
        title: "Reporting an issue",
        body: "Use the GitHub project repository to review the source or raise an issue if issue reporting is enabled. Include the public demo or private workspace section, what you expected, what happened, and a fictional reproduction. Do not post passwords, invitation codes, API keys, clinical details or real patient records.",
      },
      {
        title: "Support scope",
        body: "This is a project demonstration, not a staffed hospital support service. No dedicated support email, telephone line or response-time commitment has been established.",
      },
    ],
  },
} satisfies Record<
  PublicInfo,
  { title: string; intro: string; sections: { title: string; body: string }[] }
>;

function InformationContent({ info }: { info: PublicInfo }) {
  const page = information[info];
  return (
    <main id="main-content" className={shell + " py-10 sm:py-16"}>
      <div className="mx-auto max-w-3xl">
        <a
          href="/"
          className={focus + " inline-flex items-center gap-1 text-sm font-medium text-primary"}
        >
          <span aria-hidden="true">←</span> Back to home
        </a>
        <h1 className="mt-6 text-3xl font-semibold tracking-tight sm:text-4xl">{page.title}</h1>
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">{page.intro}</p>
        <div className="mt-8 space-y-7 border-t pt-7">
          {page.sections.map((section) => (
            <section key={section.title}>
              <h2 className="text-lg font-semibold">{section.title}</h2>
              <p className="mt-2 leading-relaxed text-muted-foreground">{section.body}</p>
            </section>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap gap-3">
          {info === "about" ? <DemoButton /> : null}
          <Button asChild variant="outline" size="lg">
            <a href={repository} target="_blank" rel="noreferrer">
              <Github aria-hidden="true" /> View project repository{" "}
              <ArrowUpRight aria-hidden="true" />
            </a>
          </Button>
          {info !== "contact" && (
            <Button asChild variant="ghost" size="lg">
              <a href="/?info=contact">Contact & support</a>
            </Button>
          )}
        </div>
      </div>
    </main>
  );
}

export function SevanyaLanding({ info }: { info?: PublicInfo | undefined }) {
  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <PublicHeader home={!info} />
      <div className="flex-1">{info ? <InformationContent info={info} /> : <HomeContent />}</div>
      <PublicFooter />
    </div>
  );
}

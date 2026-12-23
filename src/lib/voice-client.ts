import type { Language, DemoIntent } from "./receptionist";

export const locale = { English: "en-IN", Hindi: "hi-IN", Telugu: "te-IN" };
export async function voice(
  code: string,
  language: Language,
  input: Blob | { action: "check" | "speak" | "understand"; text?: string },
  signal: AbortSignal,
  autoDetect = false,
) {
  const response = await fetch("/api/sevanya-voice", {
    method: "POST",
    signal,
    headers: {
      "x-demo-code": code,
      "x-language": autoDetect && input instanceof Blob ? "unknown" : locale[language],
      "Content-Type": input instanceof Blob ? input.type : "application/json",
    },
    body: input instanceof Blob ? input : JSON.stringify({ ...input, locale: locale[language] }),
  });
  if (!response.ok) throw new Error(String(response.status));
  return (await response.json()) as {
    ok?: boolean;
    text?: string;
    intent?: DemoIntent;
    locale?: string;
    wav?: string;
  };
}

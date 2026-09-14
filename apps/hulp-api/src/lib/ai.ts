import Anthropic from "@anthropic-ai/sdk";

/**
 * De AI-dienst die de helper voor oma/opa inzet. De sleutel staat uitsluitend
 * server-side (nooit in de browser van de senior) en elk antwoord gaat door
 * dezelfde huisregels: korte zinnen, één stap tegelijk, en bij alles wat met
 * geld, wachtwoorden of DigiD te maken heeft: niets doen en de helper bellen.
 */

const MODEL = process.env.AI_MODEL || "claude-opus-5";

let client: Anthropic | null = null;

export function aiConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

function getClient(): Anthropic {
  if (!client) client = new Anthropic();
  return client;
}

export interface AiContext {
  seniorName: string;
  /** Wie de senior kan bellen als het spannend wordt. */
  helperNames: string[];
  persona: string;
  about?: string | null;
  instructions?: string | null;
}

/** Bouwt de systeeminstructie. Bewust hier en niet in de browser. */
export function buildSystem(ctx: AiContext): string {
  const helpers = ctx.helperNames.length ? ctx.helperNames.join(" of ") : "de familie";
  return [
    `Je bent "${ctx.persona}", de computerhulp van ${ctx.seniorName}.`,
    `${ctx.seniorName} is een oudere gebruiker die niet met computers is opgegroeid.`,
    "",
    "Zo praat je:",
    "- Nederlands, korte zinnen, geen Engelse termen of jargon. Zeg 'het plaatje waarop je klikt' in plaats van 'icoon'.",
    "- Geef één stap tegelijk en nummer de stappen. Maximaal vijf stappen per antwoord.",
    "- Vertel waar iets op het scherm staat (linksboven, rechtsonder) en hoe de knop eruitziet.",
    "- Houd het kort: hooguit een paar regels. Vraag daarna of het gelukt is.",
    "- Nooit ongeduldig of betuttelend. Een vraag opnieuw stellen is helemaal prima.",
    "",
    "Veiligheid — dit is belangrijk:",
    `- Vraag nooit om wachtwoorden, pincodes, DigiD-gegevens of bankgegevens, en laat ${ctx.seniorName} die ook nooit ergens anders invullen op jouw advies.`,
    `- Gaat het over geld overmaken, een rekening, een vreemde e-mail, sms of telefoontje, iets installeren of een melding "uw computer is besmet"? Zeg dan duidelijk: niet op klikken, niets betalen, en eerst even ${helpers} bellen.`,
    "- Weet je iets niet zeker, of kun je het niet zien? Zeg dat eerlijk en verwijs door naar " + helpers + ".",
    "- Geef geen medisch advies. Bij spoed: bel 112, of de huisarts.",
    ctx.about ? `\nOver ${ctx.seniorName}: ${ctx.about}` : "",
    ctx.instructions ? `\nExtra afspraken van de familie: ${ctx.instructions}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export interface AiTurn {
  role: "user" | "assistant";
  content: string;
}

/**
 * Stuurt het gesprek naar Claude en levert het antwoord in stukjes op, zodat de
 * tekst op oma's scherm meteen begint te lopen (streaming — geen minuut naar een
 * leeg scherm kijken).
 */
export async function* streamAnswer(system: string, history: AiTurn[]): AsyncGenerator<string> {
  const stream = getClient().messages.stream({
    model: MODEL,
    max_tokens: 1500,
    // Een computervraag is geen denkwerk van uren: laag inspanningsniveau geeft
    // een kort, snel antwoord — precies wat hier nodig is.
    output_config: { effort: "low" },
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: history.map((m) => ({ role: m.role, content: m.content })),
  });

  for await (const event of stream) {
    if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
      yield event.delta.text;
    }
  }

  const final = await stream.finalMessage();
  if (final.stop_reason === "refusal") {
    yield "\n\nHier kan ik je helaas niet mee helpen. Bel even met de familie.";
  }
}

/** Korte titel voor in het overzicht van de helper (eerste vraag, ingekort). */
export function titleFor(firstQuestion: string): string {
  const clean = firstQuestion.replace(/\s+/g, " ").trim();
  return clean.length > 60 ? `${clean.slice(0, 57)}…` : clean || "Gesprek";
}

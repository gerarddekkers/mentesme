/**
 * Praten in plaats van typen. Typen op een toetsenbord is voor veel ouderen de
 * grootste drempel; de spraakherkenning van de browser haalt die weg. Werkt niet
 * overal — de knop verschijnt alleen als de browser het kan.
 */

type Herkenner = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  onresult: ((e: any) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};

function maakHerkenner(): Herkenner | null {
  const w = window as any;
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  return Ctor ? (new Ctor() as Herkenner) : null;
}

export function kanLuisteren(): boolean {
  // De microfoon mag alleen op een beveiligde pagina (https, of localhost op
  // deze computer zelf). Tijdens het testen via http op een netwerkadres is de
  // knop er dus niet, in plaats van een knop die niets doet.
  if (typeof window !== "undefined" && !window.isSecureContext) return false;
  return maakHerkenner() !== null;
}

/** Start met luisteren; geeft een functie terug om te stoppen. */
export function luister(opts: {
  onTekst: (tekst: string, definitief: boolean) => void;
  onEinde: () => void;
}): () => void {
  const herkenner = maakHerkenner();
  if (!herkenner) {
    opts.onEinde();
    return () => {};
  }
  herkenner.lang = "nl-NL";
  herkenner.continuous = false;
  herkenner.interimResults = true;
  herkenner.onresult = (e: any) => {
    let tekst = "";
    let definitief = false;
    for (let i = e.resultIndex; i < e.results.length; i++) {
      tekst += e.results[i][0].transcript;
      if (e.results[i].isFinal) definitief = true;
    }
    opts.onTekst(tekst.trim(), definitief);
  };
  herkenner.onerror = () => opts.onEinde();
  herkenner.onend = () => opts.onEinde();
  herkenner.start();
  return () => herkenner.stop();
}

export function kanVoorlezen(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/** Leest een antwoord hardop voor, in het Nederlands en rustig getempo. */
export function leesVoor(tekst: string) {
  if (!kanVoorlezen()) return;
  window.speechSynthesis.cancel();
  const stem = new SpeechSynthesisUtterance(tekst);
  stem.lang = "nl-NL";
  stem.rate = 0.95;
  const nl = window.speechSynthesis.getVoices().find((v) => v.lang?.startsWith("nl"));
  if (nl) stem.voice = nl;
  window.speechSynthesis.speak(stem);
}

export function stopVoorlezen() {
  if (kanVoorlezen()) window.speechSynthesis.cancel();
}

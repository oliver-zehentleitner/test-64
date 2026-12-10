/**
 * Client fuer OpenRouter (https://openrouter.ai).
 *
 * Die einzige Stelle, die mit openrouter.ai spricht - so wie js/api.js die
 * einzige ist, die mit der 64keys-API spricht. Die Trennung ist nicht
 * Ordnungsliebe: der OpenRouter-Schluessel darf die 64keys-API nie sehen und
 * das 64keys-Token nie OpenRouter. Zwei Dateien, zwei Schluessel, kein
 * gemeinsamer Aufrufpfad.
 *
 * Der Schluessel liegt wie das 64keys-Token nur im localStorage dieses
 * Browsers. Er geht ausschliesslich an https://openrouter.ai/api/v1/... und
 * steht in keinem Protokoll dieser Oberflaeche.
 */

const SPEICHER = "apitest.openrouter.key";
const SPEICHER_MODELL = "apitest.openrouter.modell";

export const BASIS = "https://openrouter.ai/api/v1";

/**
 * Vorgabemodell.
 *
 * Function Calling ist Pflicht - der Chat laedt seine Daten ueber Werkzeuge
 * nach, statt alles in den Prompt zu legen. Ein Modell ohne Werkzeugaufrufe
 * ist hier unbrauchbar, nicht nur schlechter.
 */
export const MODELL_VORGABE = "anthropic/claude-sonnet-4.5";

export const MODELL_VORSCHLAEGE = [
  "anthropic/claude-sonnet-4.5",
  "anthropic/claude-opus-4.1",
  "openai/gpt-4.1",
  "google/gemini-2.5-pro",
];

export class OpenRouterFehler extends Error {
  constructor(nachricht, { status = 0, body = null } = {}) {
    super(nachricht);
    this.name = "OpenRouterFehler";
    this.status = status;
    this.body = body;
  }

  get lesbar() {
    switch (this.status) {
      case 0:   return `OpenRouter nicht erreichbar – ${this.message}`;
      case 401: return "OpenRouter lehnt den Schlüssel ab (401). Stimmt er noch?";
      case 402: return "OpenRouter meldet kein Guthaben (402).";
      case 429: return "OpenRouter drosselt gerade (429). Kurz warten.";
      default:  return `OpenRouter: ${this.message} (${this.status || "Fehler"})`;
    }
  }
}

export class OpenRouter {
  constructor({ key = "", modell = MODELL_VORGABE } = {}) {
    this.key = key;
    this.modell = modell;
  }

  static ausSpeicher() {
    try {
      return new OpenRouter({
        key: localStorage.getItem(SPEICHER) || "",
        modell: localStorage.getItem(SPEICHER_MODELL) || MODELL_VORGABE,
      });
    } catch {
      return new OpenRouter();
    }
  }

  speichern() {
    try {
      if (this.key) localStorage.setItem(SPEICHER, this.key);
      localStorage.setItem(SPEICHER_MODELL, this.modell || MODELL_VORGABE);
    } catch {
      /* privates Fenster: dann gilt der Schluessel nur fuer diese Sitzung */
    }
  }

  vergessen() {
    this.key = "";
    try {
      localStorage.removeItem(SPEICHER);
    } catch { /* nichts zu entfernen */ }
  }

  get bereit() {
    return Boolean(this.key);
  }

  /**
   * Eine Runde im Gespraech.
   *
   * Gibt die Nachricht des Modells zurueck - entweder mit Text oder mit
   * tool_calls. Die Schleife darueber fuehrt der Aufrufer, damit sichtbar
   * bleibt, welches Werkzeug warum lief.
   */
  async antwort(nachrichten, werkzeuge = []) {
    if (!this.key) {
      throw new OpenRouterFehler("Kein OpenRouter-Schlüssel eingetragen.");
    }

    const rumpf = {
      model: this.modell || MODELL_VORGABE,
      messages: nachrichten,
    };

    if (werkzeuge.length) {
      rumpf.tools = werkzeuge;
      rumpf.tool_choice = "auto";
    }

    let antwort;
    try {
      antwort = await fetch(`${BASIS}/chat/completions`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${this.key}`,
          "Content-Type": "application/json",
          // OpenRouter bittet darum; beides ist oeffentlich und harmlos.
          "HTTP-Referer": location.origin || "https://64keys.test",
          "X-Title": "64keys GeniusReport-Chat (PoC)",
        },
        body: JSON.stringify(rumpf),
      });
    } catch (fehler) {
      throw new OpenRouterFehler(String(fehler?.message || fehler), { status: 0 });
    }

    const text = await antwort.text();
    let daten = null;
    try {
      daten = text ? JSON.parse(text) : null;
    } catch {
      daten = null;
    }

    if (!antwort.ok) {
      const meldung = daten?.error?.message || text.slice(0, 200) || antwort.statusText;
      throw new OpenRouterFehler(meldung, { status: antwort.status, body: daten });
    }

    const wahl = daten?.choices?.[0];
    if (!wahl) {
      throw new OpenRouterFehler("Antwort ohne Inhalt.", { status: antwort.status, body: daten });
    }

    return wahl.message;
  }
}

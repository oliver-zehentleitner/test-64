/**
 * Woher der Chat seine Deutungsanweisung nimmt.
 *
 * Zwei Quellen, dieselbe Form:
 *
 *   "datei" - eine lokal gewaehlte Datei, die im localStorage dieses Browsers
 *             liegt. Das ist der Weg fuer den Proof of Concept.
 *   "api"   - GET /interpretation-guides, sobald Nicole die Leitfaeden dort
 *             eintraegt.
 *
 * Warum ueberhaupt zwei: Die Unterlagen sind urheberrechtlich geschuetzt und
 * diese Oberflaeche ist oeffentlich. Die Texte duerfen deshalb weder im
 * Repository noch in der veroeffentlichten Seite stehen - sie kommen zur
 * Laufzeit dazu und bleiben im Browser dessen, der sie geladen hat.
 *
 * Der Wechsel ist Absicht und soll leicht bleiben: beide Quellen liefern
 * {quelle, name, text}. Wer von "datei" auf "api" umstellt, aendert hier
 * nichts weiter als die Auswahl.
 */

const SPEICHER_TEXT = "apitest.leitfaden.text";
const SPEICHER_NAME = "apitest.leitfaden.name";
const SPEICHER_QUELLE = "apitest.leitfaden.quelle";

/** Mehr als das passt nicht sinnvoll in einen Systemprompt. */
export const TEXT_MAX = 120000;

export class Leitfaden {
  constructor({ api }) {
    this.api = api;
    this.quelle = "datei";
    this.name = "";
    this.text = "";

    try {
      this.quelle = localStorage.getItem(SPEICHER_QUELLE) || "datei";
      this.name = localStorage.getItem(SPEICHER_NAME) || "";
      this.text = localStorage.getItem(SPEICHER_TEXT) || "";
    } catch {
      /* privates Fenster: dann gilt die Auswahl nur fuer diese Sitzung */
    }
  }

  get bereit() {
    return Boolean(this.text.trim());
  }

  /** Kurzform fuer die Anzeige. */
  get beschreibung() {
    if (!this.bereit) return "keine Anweisung geladen";
    const zeichen = this.text.length.toLocaleString("de-DE");
    return `${this.name || "ohne Namen"} · ${zeichen} Zeichen · Quelle: ${this.quelle}`;
  }

  /**
   * Eine lokal gewaehlte Datei uebernehmen.
   * @param {File} datei
   */
  async ausDatei(datei) {
    const roh = await datei.text();

    if (!roh.trim()) {
      throw new Error("Die Datei ist leer.");
    }

    if (roh.length > TEXT_MAX) {
      // In Zeichen, nicht in kB: die Grenze ist eine Zeichengrenze, und zwei
      // Einheiten fuer dieselbe Zahl stiften nur Verwirrung.
      const zahl = (n) => n.toLocaleString("de-DE");
      throw new Error(
        `Die Datei hat ${zahl(roh.length)} Zeichen; mehr als ${zahl(TEXT_MAX)} ` +
        "nimmt der Chat nicht in den Systemprompt. Bitte kürzen oder aufteilen."
      );
    }

    this.quelle = "datei";
    this.name = datei.name;
    this.text = roh;
    this.#sichern();
  }

  /**
   * Einen Anwendungsfall aus der API uebernehmen.
   * Der Weg, sobald die Leitfaeden in der Verwaltung stehen.
   */
  async ausApi(useCase) {
    const daten = await this.api.interpretationGuide(useCase);

    const teile = [daten.instruction, daten.interpretation]
      .map((t) => (t || "").trim())
      .filter(Boolean);

    if (!teile.length) {
      throw new Error(`Der Anwendungsfall "${useCase}" hat keine Texte.`);
    }

    this.quelle = "api";
    this.name = `${useCase} (${daten.language || "?"})`;
    this.text = teile.join("\n\n---\n\n");
    this.#sichern();
  }

  /** Welche Anwendungsfaelle die API anbietet. */
  async faelle() {
    const liste = await this.api.interpretationGuides();
    return (liste || []).filter((g) => g.allowed && !g.empty);
  }

  /**
   * Alles entfernen, was von der Anweisung uebrig ist.
   *
   * Auch die gemerkte Quelle: ein "vergessen", das einen Rest im Speicher
   * laesst, ist keins - und beim naechsten Start stuende dort eine Auswahl,
   * zu der es keinen Text mehr gibt.
   */
  vergessen() {
    this.name = "";
    this.text = "";
    this.quelle = "datei";
    try {
      localStorage.removeItem(SPEICHER_TEXT);
      localStorage.removeItem(SPEICHER_NAME);
      localStorage.removeItem(SPEICHER_QUELLE);
    } catch { /* nichts zu entfernen */ }
  }

  #sichern() {
    try {
      localStorage.setItem(SPEICHER_TEXT, this.text);
      localStorage.setItem(SPEICHER_NAME, this.name);
      localStorage.setItem(SPEICHER_QUELLE, this.quelle);
    } catch (fehler) {
      // localStorage ist je nach Browser bei 5 MB zu Ende. Der Chat laeuft
      // trotzdem - nur ueberlebt die Anweisung dann den Reload nicht.
      console.warn("Leitfaden nicht gespeichert:", fehler);
    }
  }
}

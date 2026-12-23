// Durable Object mit SQLite: ein Fach des Zwischenspeichers (Zugriff nur über speicher.js).
import { DurableObject } from "cloudflare:workers";

const AUFRAEUMEN = 24 * 3600 * 1000;

export class Ablage extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS eintrag (k TEXT PRIMARY KEY, wert BLOB, bis INTEGER) WITHOUT ROWID");
  }

  async lesen(k) {
    return this.ctx.storage.sql.exec("SELECT wert FROM eintrag WHERE k = ? AND bis > ?", k, Date.now()).toArray()[0]?.wert ?? null;
  }

  async merken(k, wert, sekunden) {
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO eintrag (k, wert, bis) VALUES (?, ?, ?)", k, wert, Date.now() + sekunden * 1000);
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + AUFRAEUMEN);
  }

  // Einmal am Tag Abgelaufenes löschen, solange etwas gespeichert ist
  async alarm() {
    this.ctx.storage.sql.exec("DELETE FROM eintrag WHERE bis <= ?", Date.now());
    if (this.ctx.storage.sql.exec("SELECT 1 FROM eintrag LIMIT 1").toArray().length) await this.ctx.storage.setAlarm(Date.now() + AUFRAEUMEN);
  }
}

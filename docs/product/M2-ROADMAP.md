# Oryven — Roadmap Milestone 2 (Baseline Ufficiale)

**Stato:** **Completata** (M2 consegnata; il progetto è avanzato a `v1.0.0-rc.1` con Milestone M0–M7 completate — vedi [PRD-v2.md](PRD-v2.md#21-stato-implementativo-reale-vs-requisiti) e [RELEASE-READINESS.md](RELEASE-READINESS.md))  
**Fonte normativa:** `ORYVEN-M2-BASELINE.md` (6 dicembre 2026)  
**Direzione:** **M2 = Movies + TMDB + esperienza utente completa + libreria personale + cronologia visioni e rewatch**

> _Nota storica:_ Questo documento conserva la baseline approvata di M2 per tracciabilità. Successivamente a M2 è stata inoltre introdotta l'autenticazione locale con password accanto a OIDC (`PD-043`).

---

## 1. Obiettivo M2

Consegnare la prima **vertical slice personale completa e utilizzabile** di Oryven, limitata ai film:

1. configurare una nuova installazione (bootstrap protetto) e accedere tramite OIDC;
2. cercare un film tramite l'adapter TMDB;
3. consultare una scheda film con metadati completi e attribuzione TMDB;
4. aggiungere il film alla propria libreria personale;
5. gestire stato personale (`planned`, `in_progress`, `completed`, `paused`, `dropped`), watchlist, voto e note;
6. registrare una visione con data;
7. registrare un rewatch come nuovo evento storico distinto (senza sovrascrivere le visioni precedenti);
8. consultare la propria libreria e la cronologia personale delle visioni.

---

## 2. Perimetro funzionale M2

### M2.1 — Accesso e onboarding frontend

- Verificare i contratti reali `/api/v1/bootstrap/*` e `/api/v1/auth/*` presenti da M1 (`aa58fee`).
- Collegare le schermate frontend di setup (`/setup`) e login/logout OIDC (`apps/web`).
- Gestire stato autenticato/non autenticato, protezione route frontend, sessione scaduta ed errori OIDC/CSRF.
- Nessun sistema di autenticazione parallelo a OIDC.

### M2.2 — Catalogo film e TMDB

- Implementare `TmdbProviderAdapter` (`ExternalProviderAdapter`) server-side (`TMDB_API_KEY` mai esposta al frontend).
- Ricerca film con paginazione e stati UI `loading`, `empty`, `error`, `retry`.
- Scheda film completa (titolo, sinossi, durata, data di uscita, generi, cast, regia, poster, backdrop, ID esterni namespaced) e attribuzione TMDB richiesta dalle condizioni d'uso.
- Persistenza e deduplicazione locale nel catalogo dell'istanza (`media_items`, `media_external_ids`, `movie_details`, estendendo con `media_genres`, `media_people`, `media_credits`, `media_assets` tramite migration Drizzle versionate).
- Gestione resiliente di timeout, rate limit, indisponibilità e risultati incompleti TMDB.
- Mantenere il contratto `ExternalProviderAdapter` predisposto per provider futuri senza implementarne altri in M2 (`PD-041`).

### M2.3 — Libreria personale

- Aggiunta, modifica e rimozione film nella libreria personale (`/api/v1/library` + UI `Library`).
- Stati personali coerenti con `library_status`: `planned`, `in_progress`, `completed`, `paused`, `dropped`, oltre a watchlist, valutazione (`0–10`) e note private.
- Filtri e ordinamento stabili.
- Isolamento multiutente rigoroso server-side + PostgreSQL RLS verificato con ruolo runtime non-superuser `oryven_app`.

### M2.4 — Cronologia visioni e rewatch

- Nuova tabella append-only `media_activity` protetta da isolamento applicativo + **PostgreSQL RLS** (`ENABLE` + `FORCE ROW LEVEL SECURITY` + grant a `oryven_app`).
- Registrazione di una visione con data; ogni rewatch genera un nuovo evento storico distinto.
- Visualizzazione della cronologia sulla scheda film e in una vista cronologia personale.
- Policy esplicita per correzione o cancellazione di eventi con integrità dei dati.
- Modello eventi compatibile con future statistiche (`PD-040`) e feed, senza implementare il social in M2.

### M2.5 — UX e qualità

- Design system dark obsidian, accento viola, `DM Sans`, glassmorphism discreto, responsive e accessibile da tastiera.
- Zero esposizione di dati privati in log, URL, cache o payload non autorizzati.
- Copertura automatica completa: unit test, integrazione PostgreSQL/RLS (`oryven_app`), test IDOR/CSRF ed E2E Playwright sui flussi principali.

---

## 3. Esplicitamente fuori perimetro M2

- Serie TV, stagioni ed episodi.
- Flussi dedicati Anime (salvo compatibilità di schema ove già esistente).
- Community, feed, follow, amicizie, block/mute, commenti, reazioni, recensioni social, liste collaborative, sondaggi e moderazione.
- Dashboard statistiche approfondita (M2 si limita a preservare eventi affidabili).
- Plugin di import esterni (`PD-042` — realizzati come plugin esterni dedicati fuori dal core).
- Runtime/marketplace completo dei plugin, salvo salvaguardare i contratti di `@oryven/plugin-sdk`.
- Provider di metadati aggiuntivi oltre TMDB.

---

## 4. Sequenza raccomandata di esecuzione (a valle dell'approvazione)

1. **Verifica iniziale del repository:** verifica puntuale di branch, working tree, migration `0000`–`0004`, test e API M1 reali.
2. **Contratti e gap analysis:** allineamento endpoint M1 (`/api/v1/bootstrap/*`, `/api/v1/auth/*`, `/api/v1/catalog`, `/api/v1/library`) con le estensioni M2 (TMDB + `media_activity`) evitando duplicazioni.
3. **M2.1 Onboarding e Auth UI:** `/setup`, login/logout OIDC, session guard.
4. **M2.2 Catalogo & TMDB:** migration catalogo esteso (`genres`, `people`, `credits`, `assets`), adapter TMDB, ricerca e scheda film.
5. **M2.3 Libreria film UI:** griglia poster-first, filtri, stati, rating, note.
6. **M2.4 Cronologia & Rewatch:** migration `media_activity` con RLS, API append-only e UI cronologia.
7. **M2.5 Integrazione E2E:** Playwright su onboarding/ricerca/libreria/rewatch.
8. **Hardening & verifica finale:** test RLS/IDOR, lint, typecheck, build, migrazioni e Docker Compose.

---

## 5. Criteri di uscita M2

M2 sarà considerata completata solo quando:

- Una nuova installazione completa il bootstrap web protetto e accede via OIDC.
- Un utente autenticato cerca un film via TMDB e ne apre la scheda con metadati e attribuzione.
- Il film selezionato viene salvato nel catalogo locale senza duplicati per lo stesso ID provider.
- L'utente aggiunge/modifica/rimuove il film nella propria libreria personale.
- L'utente registra una visione e un rewatch, visibili come due eventi distinti nella cronologia.
- Nessun utente (incluso `ADMIN`) può leggere o modificare libreria o cronologia di altri utenti (IDOR + RLS verificati con `oryven_app`).
- Errori, timeout e rate limit TMDB sono gestiti senza degradare l'app.
- Test unitari, integrazione PostgreSQL/RLS, Playwright E2E, lint, typecheck, build, OpenAPI e Docker Compose risultano verdi sullo stato finale.

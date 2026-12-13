# Oryven — Roadmap Milestone 3 (Baseline Ufficiale)

**Stato:** Baseline approvata — in implementazione  
**Fonte normativa:** [PRD-v2.md](PRD-v2.md), [PRODUCT-DECISIONS.md](PRODUCT-DECISIONS.md) e baseline post-`60f341d` (6 dicembre 2026)  
**Direzione:** **M3 = Serie TV end-to-end (Catalogo TMDB, Stagioni/Episodi, Libreria, Cronologia & Next Up) + Collezioni personali private (con PostgreSQL RLS)**

---

## 1. Obiettivo M3

Completare la seconda grande categoria multimediale di Oryven (**Serie TV**) e introdurre le **Collezioni personali private**, mantenendo separazione netta tra catalogo globale condiviso e dati personali isolati per utente:

1. importare in modo idempotente una Serie TV da TMDB nel catalogo globale condiviso (`tv_show_details`, `tv_seasons`) con sincronizzazione on-demand degli episodi (`tv_episodes`);
2. aggiungere e gestire Serie TV nella libreria personale (`planned`, `in_progress`, `completed`, `paused`, `dropped`, watchlist, voto `0–10`, note private) con filtro per categoria in `/library`;
3. registrare visioni e rewatch a livello di singolo episodio (oltre a _"Segna stagione vista"_) come eventi storici append-only in `media_activity` protetti da PostgreSQL RLS;
4. calcolare il progresso della serie escludendo la Stagione `0` (Specials) dal completamento automatico e dalla percentuale, lasciando gli episodi speciali visibili e tracciabili manualmente;
5. mostrare la sezione **Continue Watching / Next Up** sulla home `/` per riprendere rapidamente dal prossimo episodio non visto;
6. creare, modificare, ordinare e gestire **Collezioni personali private** di Film e Serie TV, protette da PostgreSQL RLS (`collections`, `collection_items`).

---

## 2. Perimetro funzionale M3

### M3.1 — Modello dati, Migration & Contratti condivisi

- Estensione catalogo globale (`tv_show_details`, `tv_seasons`, `tv_episodes`) con vincolo di univocità per `(media_item_id, season_number)` e `(media_item_id, season_number, episode_number)`.
- Estensione `media_activity` con `tv_episode_id` nullable (`ON DELETE RESTRICT`) per mantenere film ed episodi nella stessa cronologia storica append-only.
- Nuove tabelle personali `collections` e `collection_items` con ordinamento esplicito (`position`) e `visibility = 'private'` di default.
- Migration Drizzle versionate + `ENABLE`/`FORCE ROW LEVEL SECURITY` e grant al ruolo `oryven_app`.
- Contratti Zod in `@oryven/shared` e metodi tipizzati in `@oryven/api-client`.

### M3.2 — Backend Serie TV, Sync Stagioni & Next Up

- Estensione `TmdbProviderAdapter` per dettagli stagione/episodi TMDB (`GET /tv/{id}/season/{season_number}`) con gestione resiliente timeout, `404`, `429` e `503`.
- Endpoint `/api/v1/tv/*`: import deduplicato sotto `pg_advisory_xact_lock`, dettaglio serie con progresso e libreria personale, sincronizzazione on-demand degli episodi per stagione e azione _"Segna stagione vista"_.
- Estensione `/api/v1/activity` con supporto `tvEpisodeId`, rilevamento rewatch per episodio e avanzamento automatico dello stato serie TV (`in_progress` → `completed` escludendo Stagione 0).
- Endpoint `GET /api/v1/activity/next-up` per il prossimo episodio regolare non visto delle serie seguite.
- Estensione `GET /api/v1/library` con filtro `mediaType` (`movie` | `tv_show`) e riepilogo avanzamento episodi.

### M3.3 — Backend Collezioni Personali Private

- Endpoint `/api/v1/collections/*` protetti da `requireAuth`, CSRF fail-closed e `withUserContext` + RLS:
  - CRUD collezioni (`GET`, `POST`, `PATCH`, `DELETE`),
  - aggiunta e rimozione voci catalogo (`POST .../items`, `DELETE .../items/{itemId}`),
  - riordinamento atomico esplicito (`PATCH .../items/reorder`).

### M3.4 — Frontend Serie TV, Libreria Unificata, Cronologia & Collezioni

- Completamento di `/tv/:mediaItemId` e `/tv/tmdb/:tmdbId` rimuovendo il placeholder M2, con selettore stagioni (badge `Specials` sulla Stagione 0), lista episodi, pulsanti visione/rewatch/intera stagione e pannello libreria/collezioni.
- Sezione **Continue Watching / Next Up** su `/` con log rapido in un click.
- Filtri per tipo (`All`, `Movies`, `TV Shows`) e barra progresso su `/library`; visualizzazione episodi (`S01E03 · Titolo`) su `/history`.
- Pagine `/collections` e `/collections/:collectionId` (creazione, modifica, eliminazione, griglia ordinabile anche da tastiera) + selettore _"Add to collection"_ sulle schede Film e Serie TV.

### M3.5 — Test, Documentazione & Hardening

- Test unitari e d'integrazione su PostgreSQL 17 reale con ruolo `oryven_app`: RLS su `collections`, `collection_items` e `media_activity` episodica, import concorrente deduplicato, regola Stagione 0, rewatch episodici, isolamento IDOR/`ADMIN` (`404`), `userId` forgiato (`400`), CSRF (`403`) e `ON DELETE RESTRICT`.
- Test Playwright E2E end-to-end, aggiornamento documentazione e verifica build + Docker Compose.

---

## 3. Esplicitamente fuori perimetro M3

- Flussi dedicati Anime o provider metadati aggiuntivi oltre TMDB.
- Community / Social (`PD-026`–`PD-039`), liste collaborative (`PD-035`), commenti, reazioni, sondaggi e moderazione.
- Statistiche approfondite (`PD-040`).
- Modalità registrazione admin su invito o approvazione (`PD-029`).
- Plugin host/runtime, plugin esterni di import (`PD-042`), Export JSON completo e collector telemetria.

---

## 4. Criteri di uscita M3

M3 è completata solo quando:

1. Un utente autenticato cerca una Serie TV su TMDB, la importa senza duplicati, consulta stagioni ed episodi e la gestisce in libreria.
2. L'utente registra visioni di episodi, rewatch episodici e intere stagioni, vedendoli in `/history` e nella sezione _Next Up_ in `/`.
3. Gli episodi di Stagione `0` (Specials) sono tracciabili manualmente ma non bloccano né alterano percentuale e completamento automatico delle stagioni regolari (`>= 1`).
4. L'utente crea, modifica, popola e riordina le proprie collezioni private con Film e Serie TV.
5. Nessun utente (incluso `ADMIN`) può accedere o mutare serie tracciate, cronologia episodica o collezioni altrui (verificato con `oryven_app` e RLS forzato).
6. `lint`, `typecheck`, `db:migrate`, `vitest`, `build`, Playwright E2E e Docker Compose risultano tutti verdi dopo l'ultima modifica.

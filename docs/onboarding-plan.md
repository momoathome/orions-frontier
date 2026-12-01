# Anfängermissionen: Umsetzungsplan

Status: Plan für den ersten Schnitt aus der [Spec](./onboarding.md#erster-schnitt): Kapitel 1 mit
Ressourcen und Mole, Briefing-Karte mit **Zeigen** und **Abholen**. Kapitel 2, Titel und Funkstimme
kommen danach und brauchen nur neue Einträge in der Missionsliste.

## Grundsatz

Der Fortschritt wird beim Lesen aus dem Spielzustand abgeleitet. Gespeichert wird nur, was
abgeholt wurde. Die Kette ist linear: Die aktuelle Mission ist die erste nicht abgeholte. Spätere
Missionen dürfen schon erfüllt sein; sie lassen sich dann sofort nacheinander abholen.

Belohnungen gehen an die älteste aktive Station des Spielers (Heimatstation).

## 1. Daten: `packages/game-config/src/onboarding.ts`

```ts
export interface OnboardingMission {
  key: OnboardingMissionKey; // 'assign_miner', 'first_delivery', …
  chapter: 1 | 2;
  reward: { resources: ResourceMap; spacecraft?: { key: string; amount: number } };
}
export const ONBOARDING_MISSIONS: readonly OnboardingMission[];
```

- Nur Daten, keine Bedingungen: `game-config` kennt keinen Spielzustand. Die Bedingungen liegen im
  Service (Abschnitt 3) und werden über den `key` zugeordnet. Ein Test stellt sicher, dass jeder
  Key eine Bedingung hat.
- Die Schlüssel als Zod-Enum in `packages/shared` (`OnboardingMissionKeySchema`), damit API und
  Frontend denselben Typ nutzen.
- Texte (Titel, Warum-Satz) und das Ziel von **Zeigen** gehören ins Frontend, nicht in die
  Konfiguration; sie sind reine Darstellung.
- Die Belohnungen sind Platzhalter im Mix des nächsten Schritts, 150–1k je Mission. Mission 4 gibt
  zusätzlich `{ key: 'mole', amount: 1 }`, Mission 8 den Kapitel-Batzen.

## 2. Schema und Migration

`apps/api/src/lib/db/schema/user-onboarding.ts`:

```ts
user_onboarding(
  user_id uuid not null references users(id) on delete cascade,
  mission_key varchar(64) not null,
  claimed_at timestamp not null default now(),
  primary key (user_id, mission_key)
)
```

Dazu ein Feld `users.onboarding_hidden_at timestamp` für **Ausblenden**.

- Migration `0039_user_onboarding.sql` und Schema-Export in `lib/db/schema/index.ts`.
- Die Tabelle gehört dem neuen Modul `onboarding` (in die Tabelle „Datenhoheit“ im
  Services-README eintragen). `onboarding_hidden_at` bleibt bei `auth` als Teil von `users`.

## 3. Service `apps/api/src/services/onboarding/`

Schicht 5 neben `world`, `mining`, `combat` und `ranking`. Eintragen in `LAYERS` in
`.dependency-cruiser.cjs` und in die Schichten-Tabelle im README.

Dateien:

- `repositories/user-onboarding.ts`: `listClaimedMissions(db, userId)` und
  `insertClaim(tx, userId, key): Promise<boolean>` (`ON CONFLICT DO NOTHING`, meldet, ob die Zeile
  neu ist).
- `conditions.ts`: reine Funktionen `(snapshot) => { done: boolean; progress?: [number, number] }`
  je Mission. Kein Datenbankzugriff, damit sie sich einzeln testen lassen.
- `snapshot.ts`: `loadOnboardingSnapshot(db, userId)` sammelt den Zustand nur über die
  `index.ts` der anderen Module.
- `onboarding.ts`: `getOnboarding(userId)` und `claimOnboardingMission(userId, key)`.

Bedingungen für Kapitel 1 und die vorhandenen Funktionen, aus denen der Snapshot gefüllt wird:

| #   | Mission         | Bedingung                                                         | Quelle                                                                  |
| --- | --------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------- |
| 1   | Mole zuweisen   | mindestens ein Abbau-Auftrag                                      | `map.listStationAssignmentsWithAsteroid`                                |
| 2   | Erste Lieferung | mindestens eine Lieferung seit Kontoerstellung                    | `fleet.listMiningDeliveriesSince`                                       |
| 3   | Lager 2         | `warehouse` ≥ 2 auf irgendeiner Station                           | `station.listBuildingLevelsByStations`                                  |
| 4   | Zweite Mole     | zwei Aufträge mit verschiedener `asteroidPrimaryResourceKey`      | `map.listStationAssignmentsWithAsteroid`                                |
| 5   | Erste Forschung | eine Forschung auf Stufe ≥ 1 oder in der Warteschlange            | `station.getResearchState`                                              |
| 6   | Werft 2         | `shipyard` ≥ 2                                                    | wie 3                                                                   |
| 7   | Scanner 3       | `scanner` ≥ 3                                                     | wie 3                                                                   |
| 8   | Verteidigung    | `weapons` ≥ 1 und mindestens ein Merlin, angedockt oder unterwegs | `research.listUserResearch`, `station.listStationSpacecraftsByStations` |

Mission 1 und 4 zählen über alle Stationen. Ein abgezogener Miner macht eine schon erfüllte, aber
nicht abgeholte Mission wieder offen; das ist gewollt, weil die Karte den aktuellen Zustand
erklärt.

**Lesen** (`getOnboarding`): Für ausgeblendete Spieler `null`. Sonst die Liste aller
Missionen mit `claimed`, `done`, `progress`, die aktuelle Mission und den Schutz-Countdown
(`protectedUntil` bzw. `createdAt + 24 h`, wie im Kampf berechnet).

**Abholen** (`claimOnboardingMission`), alles in einer Transaktion:

1. Nutzer mit `auth.findUserForUpdate` sperren. Das serialisiert gleichzeitige
   Abholungen desselben Spielers. Bots holen genauso ab.
2. Prüfen, dass `key` die erste nicht abgeholte Mission ist und ihre Bedingung erfüllt ist
   (Snapshot innerhalb von `tx` laden).
3. Heimatstation mit `station.findStationForUpdate` sperren. Freien Lagerplatz gegen
   `station.getStationStorageCapacity` prüfen; reicht er nicht, Fehler `STORAGE_FULL` statt
   kappen. Das Frontend zeigt dann die Warnung am Knopf.
4. `insertClaim`; meldet es `false`, Fehler „schon abgeholt“.
5. `station.creditStationResources`, bei Mission 4 `station.addDockedSpacecraft` für die Mole.
6. Am Kapitelende einen Logbuch-Eintrag schreiben (neues Ereignis `onboarding_chapter_completed`
   in `lib/completion-events.ts`, Text im Logbuch-Service, `eventId` aus Nutzer und Kapitel, damit
   der eindeutige Index doppelte Einträge verhindert).

Danach wie die anderen Services die Ressourcen der Station über die Realtime-Verbindung neu
senden.

**Ausblenden**: `hideOnboarding(userId)` setzt `onboarding_hidden_at`. Eine Funktion zum
Wiedereinblenden gibt es im ersten Schnitt nicht.

## 4. API

Unter `apps/api/src/routes/me/onboarding/`, nach dem Muster von `routes/me/research/`:

- `GET /me/onboarding` → Zustand aus `getOnboarding`.
- `POST /me/onboarding/claims` mit `{ missionKey }` → neuer Zustand plus gebuchte Belohnung.
- `POST /me/onboarding/hide`.

Request- und Response-Schemas als Zod in `packages/shared/src/onboarding.ts`.

## 5. Frontend

Neuer Feature-Ordner `apps/frontend/src/features/onboarding/` mit `store.ts` (Pinia, wie die
anderen Features) und `BriefingCard.vue`.

- Die Karte sitzt oben in `SituationPanel.vue` in der Übersicht. Sie zeigt Kapitel, Titel, den
  Warum-Satz, den Fortschritt, die Belohnung mit `CostList` und die Knöpfe **Zeigen**,
  **Abholen** und **Ausblenden**.
- **Zeigen** nutzt das vorhandene `emit('open', stationId, section)` aus `SituationPanel`. Die Ziele
  stehen neben den Texten im Frontend: `{ kind: 'station', section }` mit `section` aus `stationSections`
  (`buildings`, `fleet`, `defense`, …) oder `{ kind: 'research' }` für das Forschungspanel.
  Mission 1 führt in `fleet`, wo Miner zugewiesen werden.
- Bei Mission 8 zeigt die Karte den Schutz-Countdown und verweist auf den Defense-Reiter.
- **Abholen**: Beim Fehler `STORAGE_FULL` zeigt der Knopf „Lager voll“. Für die fliegenden
  Ressourcen reicht eine CSS-Animation vom Knopf zur `TopHud`-Ressourcenleiste; danach die
  Ressourcen aus der Antwort übernehmen. Kein Toast.
- Die Kapitelübersicht ist ein `UiModal` mit Häkchen je Mission.
- Der Store lädt den Zustand beim Start und nach Realtime-Ereignissen, die eine Bedingung ändern
  können (Gebäude, Forschung, Schiffe, Lieferungen). Dafür einfach neu laden, kein eigener Kanal.

## 6. Tests

- Unit: `conditions.test.ts` mit je einem erfüllten und einem offenen Snapshot pro Mission;
  Konfigurations-Test, dass jeder Key eine Bedingung hat und die Kapitel lückenlos sind.
- Integration: zwei gleichzeitige `claimOnboardingMission` desselben Spielers → genau eine Zeile,
  Ressourcen nur einmal gebucht. Dazu: Bot holt im Entscheidungs-Tick ab, volles Lager wird abgelehnt, eine
  Mission außer der Reihe wird abgelehnt.

## 7. Reihenfolge

1. `game-config` und `shared`: Missionsliste, Keys, Schemas.
2. Schema, Migration, Schema-Export.
3. Service mit Repository, Snapshot, Bedingungen; Unit-Tests.
4. Abholen in der Transaktion; Integrationstest.
5. Routen.
6. Frontend: Store, Briefing-Karte, Zeigen, Abholen, Ausblenden, Kapitelübersicht.
7. `npm run verify`, danach ein Playtest-Durchlauf für die Belohnungswerte. Die Leitplanke aus der
   Spec gilt: Die zweite Station darf nicht unter etwa einen Tag rutschen.

## Offen

- Wiedereinblenden nach **Ausblenden** (z. B. ein Eintrag im Menü), falls jemand danach fragt.
- Ob der Playtest-Bot die Kette als Messlatte mitlaufen lässt, um die Belohnungswerte zu
  kalibrieren.

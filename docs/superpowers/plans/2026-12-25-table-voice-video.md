# Voice and video at the table

**Status (2026-12-25): voice (Phase 1) is live for admins. The owner played with it on the live site and the sound was perfect. The iPad interruption tests listed in `TODO.md` remain before release. Video is not started and is on hold (owner, 2026-12-29).**

Roadmap item: "Add basic optional voice and video chat for players at a table" (`TODO.md`).

## Goal

People playing together from different places can talk and see each other without a second app. The first users are two people at one table with bots; it must also work for four. The card game never depends on the call.

## What players get

- **Join when you want.** Taking a seat never turns on a microphone or camera. A **Join call** button opens a check screen, then joins. The microphone starts on and the camera off; the app remembers the last choice on that device.
- **Each person's video sits at their seat.** Bots have no tile. Your own tile is small, and phones leave it out.
- **Three buttons in the bottom-left corner:** microphone, camera, and a menu.
- **The menu** can hide all video, turn off table sound, mute or hide one person for you only, change devices, or leave the call.
- **The call lasts** through auction, play, result, replay and seating, and follows a player who swaps seats.
- **Everyone in the call hears everyone.** There are no private channels, so partners cannot whisper.

### Not included

Recording, text chat, screen sharing, calls between tables, calls for visitors or observers, and solo play.

## Mockups

Static images over the app's real screens; people are drawings. Images 01–09 show the proposal.

| Image | Shows |
|---|---|
| [01](../../mockups/2026-12-25-table-call/01-seating-join.png) | Seating: join the call before the deal |
| [02](../../mockups/2026-12-25-table-call/02-join-check.png) | Check screen, after turning the camera on |
| [03](../../mockups/2026-12-25-table-call/03-auction-ipad.png) | Auction on iPad: one person talking, one muted with camera off, one bot |
| [04](../../mockups/2026-12-25-table-call/04-play-ipad.png) | Play on iPad with four people and dummy on the left |
| [05](../../mockups/2026-12-25-table-call/05-result-ipad.png) | Hand result: larger tiles |
| [06](../../mockups/2026-12-25-table-call/06-play-ipad-portrait.png) | Play on iPad held upright |
| [07](../../mockups/2026-12-25-table-call/07-play-phone.png) | Play on a phone |
| [08](../../mockups/2026-12-25-table-call/08-call-menu.png) | Call menu open |
| [09](../../mockups/2026-12-25-table-call/09-states.png) | Every tile, button and error state |
| [10](../../mockups/2026-12-25-table-call/10-alternative-floating-panel.png) | **Alternative, not chosen:** one floating panel |

Tiles at the seats show who is speaking where you already look. The floating panel is simpler to build, but it covers cards and separates faces from seats.

## Approaches

| | A. Browser to browser, through a Cloudflare relay (recommended) | B. Cloudflare media server (Realtime SFU) | C. Hosted call embedded in the page |
|---|---|---|---|
| Fit | Each device sends to at most three others; the table's existing connection sets up the call | Each device sends once; the app must still track people and tracks itself | Least call code |
| Privacy | Encrypted between browsers; the relay cannot listen | The server handles decrypted media | Another company handles the call |
| Look | Tiles at the seats | Tiles at the seats | Usually their own panel |
| Drawback | Upload grows with each person | More server code, little gain at four people | Another vendor, account and price |

**Always use the relay.** A direct connection shows each player's internet address to the others, and public tables seat strangers. Relaying hides it and gives one network path to test.

### Cost

Cloudflare charges $0.05 per GB sent to players, after 1,000 GB free each month ([pricing](https://developers.cloudflare.com/realtime/sfu/pricing/), read 2026-12-25). Assuming 40 kbps sound and 200 kbps video per person received:

| Table | Per hour | Hours in the free allowance |
|---|---|---|
| Two people | 0.22 GB | about 4,600 |
| Four people | 1.3 GB | about 770 |

Both ends use the relay. Only traffic from the relay to players is charged; the hop between the two relays is "not part of billing" ([analytics](https://developers.cloudflare.com/realtime/turn/analytics/)). The owner's Cloudflare account has a payment card on file, so traffic beyond the allowance could be charged. "Usage warnings and cap" below keeps ContractPlay inside the allowance.

## Decided by the owner (2026-12-25)

1. **Video sits at the seats** (03, 04), not in a floating panel (10).
2. **Signed-in players only.** This keeps anonymous visitors from using the relay and the camera at public tables.
3. **Every table with two or more people has calls.** The host does not need to allow it; nobody is heard or seen until they join.
4. **Voice does not affect ratings.** Partners could say things about their hands aloud, and opponents hear it only if they are in the call too.

## Design

### Server

- Call membership lives on each WebSocket's attachment, which survives hibernation. It is not game state: it never goes through `reduce`, storage, the revision, or `TableView`.
- New messages, validated in `packages/protocol`:
  - Client: `callJoin { callId, mic, camera }`, `callState { mic, camera, wantsVideo }`, `callSignal { to, data }`, `callRefresh`, `callLeave`.
  - Server: `callRoster { you, people: [{ callId, seat, name, mic, camera, wantsVideo }] }`, `callSignal { from, data }`, `callIce { iceServers }`, `callRefused { reason }`, `callEnded { reason }`.
- Joining requires a verified account and a human seat at that table. Signals pass only between two members of the same table's call. The server fills in `from`.
- One device per player: joining on a second device ends the first. Match devices by the verified account, never by `callId` alone, because everyone in the call can see it.
- Reserve a player's place before asking Cloudflare for a password, so simultaneous joins cannot pass the limits.
- Send a new roster on join, leave, state changes, disconnects, and seat changes in `dispatch`. Leaving or losing a seat removes the player.
- These messages are additions that older clients ignore, so `PROTOCOL_VERSION` stays at 14.
- **Message size:** `MAX_MESSAGE_BYTES` is 4,096 and a video offer can be larger. Allow `callSignal` 16 KB, only on sockets already in the call. Both `webSocketMessage` and `parseClientMessage` enforce the current limit.
- **Rate limits:** start with 120 signals per 10 seconds per socket and 30 joins per hour per account, because coming back after a dropped connection counts as a join.
- **Relay passwords:** the table object requests them from Cloudflare with a one-hour life ([API](https://developers.cloudflare.com/realtime/turn/generate-credentials/)), renews them through `callRefresh`, and revokes them when a player leaves or reconnects. It keeps a list of every password issued until it is cancelled or expires, so none is missed. The key stays in Worker secrets `TURN_KEY_ID` and `TURN_KEY_API_TOKEN`.
- **Off switch:** without those secrets the server refuses joins and the app hides the call. Local development may connect directly on `localhost`.

### Usage warnings and cap

Cloudflare charges for traffic beyond 1,000 GB a month, and its Realtime pages mention no spending cap. ContractPlay therefore sets its own. The allowance covers the whole Cloudflare account, including test calls and any other Realtime use.

| Share of the monthly limit | What happens |
|---|---|
| 70% | Admins get an email and a banner on `/admin` |
| 90% | A second email and an urgent banner |
| 95% | No new calls or joins; calls in progress continue |
| 98% | All calls end; admins get an email |

- **Limit:** 1,000 GB by default. An admin can lower it, pause all calls at once, or raise it for the current month only. Raising it states the possible charge ($0.05 per GB) and asks for confirmation.
- **Players** see "Voice and video are paused until next month. The card game is not affected."
- **Admin page:** a **Calls** tab shows usage this month, a forecast for the month's end, calls in progress, when the figure was last updated, and these controls. Each email goes out once per level per month.
- **Measuring:** use the higher of two figures.
  1. Cloudflare's own count: `egressBytes` from `callsTurnUsageAdaptiveGroups` ([analytics](https://developers.cloudflare.com/realtime/turn/analytics/)), for all keys in the account. It needs an API token with Account Analytics: Read, stored as the Worker secret `REALTIME_ANALYTICS_TOKEN`, and the account id.
  2. ContractPlay's estimate: minutes in calls, times the streams received, times the rate measured in Phase 0. Cloudflare says its analytics are not billing figures, so this is a second check. It also keeps the cap working if analytics fail.
- **Checking:** the existing five-minute cron checks while calls are running, and hourly otherwise. Totals go in a new D1 table. If Cloudflare's count is more than an hour old, admins see a warning and the estimate is used.
- **Room for the gap between checks:** the last 2% is 20 GB. That covers about 90 four-person tables for five minutes, even if both relay hops are charged.
- **Ending calls:** the server sends `callEnded`, and the app closes its connections and stops the camera and microphone. The server also revokes the relay passwords, but that alone is too slow: in one test, a running call lasted about 3 minutes 40 seconds after its passwords were cancelled. It is the backstop for a page that ignores `callEnded`, and works only if the server also refuses new passwords.
- **Month boundary:** assume calendar months in UTC until the Cloudflare bill shows otherwise.

### Client

- A `useTableCall` hook in `ConnectedTable` owns the call. Auction, result, seating and replay are separate returns there, so tiles unmount between screens. Connections and `<audio>` elements must live above that switch.
- One `RTCPeerConnection` per other person, `iceTransportPolicy: "relay"`, where one side, chosen by comparing call ids, always makes the offer. Two offers can then never cross; the test page works this way.
- Create the sound and video channels at the start and swap tracks with `replaceTrack`, so camera changes need no new setup.
- Turning the camera off stops the device, so its light goes out. Muting the microphone disables its track.
- Capture about 320×240 at 15 frames a second, with echo cancellation and noise suppression.
- On a weak connection, drop video before sound.
- If the table connection drops, keep the media for 15 seconds and rejoin with the same `callId`.
- Speaking is measured on the listener's device. The ring is mint because gold means "to act".
- `TableView` gets an optional `seatMedia(seat)` prop. Tiles belong to the seat's layout, not to fixed screen positions as in the mockups.
- **Feedback screenshots** capture everything in `.game-layout`, which would include other people's video. `captureTableScreenshot` must leave tiles out.

### Problems players may see

| Problem | Response |
|---|---|
| Microphone or camera blocked | Explain it; offer Try again and Just listen |
| No camera | Join with sound only |
| iPad app switch or phone call stops capture | Show muted or camera off; restore on return, or offer one tap |
| Browser blocks sound | Show "Tap to hear the table" |
| Two players in one room | Suggest turning off table sound |
| Call fails | Say so; the card game continues |

## Phases

### Phase 0: prove it on real devices

- [x] Owner: create a Cloudflare TURN key.
- [x] Owner: note whether a payment card was required. Activating Realtime did not ask for one, but the account already had a card on file.
- [x] Build a throwaway page for up to four devices using only the relay (local branch `spike/call-test`; do not merge). In a simulated four-device call on one computer, every connection used the relay, at about 200 kbps per person received and 60–75 ms sound delay. A dropped table connection, a reload and a camera switch all recovered.
- [x] Put the page online as a separate Worker, `contractplay-call-test`. Delete it after the tests.
- [x] First call between an iPad (Safari) and a Windows PC (Chrome): 33 seconds, through the relay, both ways.
- [ ] App switching, rotation, screen lock and a phone call on the iPad. The owner checks these on the real feature before voice is released. Both devices are Wi-Fi only, so mobile data is not tested.
- [ ] Before video: four devices. Record heat, battery, sound delay and card responsiveness.
- [x] Compare ContractPlay's estimate with Cloudflare's count. Voice measured about 44 kbps per person received; the estimate uses 60. The first live session agreed: 24.8 MB estimated, 18.7 MB counted (about 45 kbps).
- [ ] **Decide:** if an iPad struggles with four videos, lower the video quality or move to approach B before Phase 2.

### Phase 1: voice

- [x] `packages/protocol/src/index.ts`: messages, parsing, size limits; tests for malformed, oversized and valid signals.
- [x] `apps/server/src/table-call.ts`: membership rules as pure functions, with tests.
- [x] `apps/server/src/turn.ts`, `env.d.ts`: request and revoke relay passwords; tests with a fake Cloudflare response.
- [x] `apps/server/src/table-object.ts`: route call messages. Test guests, unseated visitors, observers, other tables, a second device, seat loss, seat swap, rate limits and hibernation. Confirm call messages do not change the table revision or stored state.
- [x] `apps/client/src/online/connection.ts`: deliver call messages separately from views.
- [x] `apps/client/src/call/`: peer connections, devices, `useTableCall`, check screen, buttons, menu; tests with fake media and connections.
- [x] `OnlineTable.tsx`, `SeatingPanel.tsx`, `TableView.tsx`, `styles.css`: buttons, and seat tiles showing initials, talking and muted.
- [x] Usage warnings and cap, required before voice is released:
  - D1 migration and `apps/server/src/call-usage.ts`: monthly totals, estimate, levels and limit as pure functions. Test each level, month change, a failed or old Cloudflare count, and one email per level.
  - The cron check, admin emails in `mailer.ts`, and refusing or ending calls in `table-object.ts`.
  - `apps/client/src/admin/CallsAdmin.tsx`: the Calls tab, banner, pause and limit controls.
- [x] `docs/platform-delivery.md`: relay key and analytics token setup, the off switch and the cap.
- [x] Voice screens in `#/mocks` (56–63, with the admin Calls tab), using a stand-in call that never opens the microphone.
- [x] Owner: play with voice on the live site, with calls limited to admins. Sound was perfect (2026-12-25).
- [ ] Owner: iPad interruption tests on the live site (listed in `TODO.md`).
- [x] Owner: create the analytics token, so calls can open to everyone. It is set on the live Worker, with `CALLS_FOR=admins` keeping calls to admins until the iPad tests are done.
- [ ] Release voice.

Differences from the design above, decided while building:

- **Voice only shows a small round microphone in each name label.** Seat tiles arrive with video.
- **Calls stay limited to admins until Cloudflare's own count has been read, and again after a day without it**, so the cap never rests on the estimate alone once everyone can join. `CALLS_FOR=admins` keeps that limit afterwards.
- **Offers are numbered.** Both players renew their relay passwords at about the same time. An answer to the first offer could be taken as the answer to the second; the call then stayed on the old path and lost sound for 11 seconds when its password expired.
- The public call id is derived by the server from the account and the page's secret, so nobody can take another player's place.
- The server removes players' own addresses from the connection details it passes on.
- The screen stays awake during a call. After a reload, rejoining takes one tap.
- From 95% of the limit, someone whose table connection drops cannot rejoin. There is no email at 95%.

### Known small gaps in voice

Found in review and left for later:

- If the database fails just as the last people leave, the traffic count can keep running for that table until its next event, a pause or the cap.
- A quick drop and return can record one person too few until the next change at the table.
- When the number of people in a call changes, a slow database write can delay lobby updates and the next bot move.
- Join and microphone messages have no limit of their own on how often one connection sends them.
- Muting one person goes by the name at the seat, so two players with the same name are muted together.
- The Expert replay window has no mute button; close it to reach the microphone.

### Phase 2: video

- [ ] Camera preview, video tiles, hide one or all, and stopping video that nobody is watching.
- [ ] Larger tiles on the result screen; phone layout without your own tile.
- [ ] Leave tiles out of feedback screenshots, with a test.
- [ ] Add video to the call screens in `#/mocks` with drawn people, covering images 03–07.
- [ ] Release video.

### Phase 3: rough edges

- [ ] Drop to sound only on a weak connection, and recover.
- [ ] Restore the call after an iPad interruption.
- [ ] Keyboard and screen-reader pass: button names, mute state, joins and leaves announced once.

### Each release

- [ ] Run `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm web:verify`.
- [ ] Bump all version files; update `CHANGES.md`, `README.md` and `TODO.md`. Refresh README screenshots if the tables they show change.
- [ ] After deployment, make a real two-iPad call and play a full hand.

## Layout checks

The mockups cover one deal at three screen sizes. Also check:

- A long auction at the top seat, where calls spread toward the tile.
- Dummy at the side with a seven- or eight-card suit, which pushes the tile toward the trick.
- Dummy at the top, MiniBridge, long names, the "Hand to a bot" button, and the claim and Auto play banners.
- iPad mini and phones held sideways.

When space runs out, the tile shrinks to a small round picture. It never covers a card, a call or a button.

## Done when

- Two iPads on different networks hold a call through a full rubber, including a reload on each.
- Four people can talk with video while cards respond as quickly as before.
- Someone who never joins sees only the Join call button, is never asked for a microphone, and plays normally.
- No player's internet address reaches another player, checked in the connection details.
- Ending or breaking the call never changes the hand.
- With the limit set very low on a test deployment, admins get each warning once, new joins are refused, and running calls end.

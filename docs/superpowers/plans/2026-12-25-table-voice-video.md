# Voice and video at the table

**Status: design decisions made by the owner on 2026-12-25. Nothing is built; Phase 0 is next.**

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

Both ends use the relay, and the docs do not say whether the hop between them is also charged. If it is, halve the hours. The docs also do not say whether the free allowance needs a payment card. Phase 0 checks both.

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
  - Server: `callRoster { you, people: [{ callId, seat, name, mic, camera, wantsVideo }] }`, `callSignal { from, data }`, `callIce { iceServers }`, `callRefused { reason }`.
- Joining requires a verified account and a human seat at that table. Signals pass only between two members of the same table's call. The server fills in `from`.
- One device per player: joining on a second device ends the first.
- Send a new roster on join, leave, state changes, disconnects, and seat changes in `dispatch`. Leaving or losing a seat removes the player.
- These messages are additions that older clients ignore, so `PROTOCOL_VERSION` stays at 14.
- **Message size:** `MAX_MESSAGE_BYTES` is 4,096 and a video offer can be larger. Allow `callSignal` 16 KB, only on sockets already in the call. Both `webSocketMessage` and `parseClientMessage` enforce the current limit.
- **Rate limits:** start with 120 signals per 10 seconds per socket and 10 joins per hour per account.
- **Relay passwords:** the table object requests them from Cloudflare with a four-hour life ([API](https://developers.cloudflare.com/realtime/turn/generate-credentials/)), renews them through `callRefresh`, and revokes them when a player leaves. The key stays in Worker secrets `TURN_KEY_ID` and `TURN_KEY_API_TOKEN`.
- **Off switch:** without those secrets the server refuses joins and the app hides the call. Local development may connect directly on `localhost`.

### Client

- A `useTableCall` hook in `ConnectedTable` owns the call. Auction, result, seating and replay are separate returns there, so tiles unmount between screens. Connections and `<audio>` elements must live above that switch.
- One `RTCPeerConnection` per other person, `iceTransportPolicy: "relay"`, with the standard "perfect negotiation" pattern for simultaneous offers.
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

- [ ] Owner: create a Cloudflare TURN key and note whether a payment card is required.
- [ ] Build a throwaway two-person page using only the relay. Do not merge it.
- [ ] Test two iPads in Safari on different networks, one on mobile data: 20 minutes, app switching, rotation, screen lock.
- [ ] Repeat with four devices. Record heat, battery, sound delay and card responsiveness.
- [ ] Compare measured relay traffic with the cost table.
- [ ] **Decide:** if an iPad struggles with four videos, lower the video quality or move to approach B before Phase 1.

### Phase 1: voice

- [ ] `packages/protocol/src/index.ts`: messages, parsing, size limits; tests for malformed, oversized and valid signals.
- [ ] `apps/server/src/table-call.ts`: membership rules as pure functions, with tests.
- [ ] `apps/server/src/turn.ts`, `env.d.ts`: request and revoke relay passwords; tests with a fake Cloudflare response.
- [ ] `apps/server/src/table-object.ts`: route call messages. Test guests, unseated visitors, observers, other tables, a second device, seat loss, seat swap, rate limits and hibernation. Confirm call messages do not change the table revision or stored state.
- [ ] `apps/client/src/online/connection.ts`: deliver call messages separately from views.
- [ ] `apps/client/src/call/`: peer connections, devices, `useTableCall`, check screen, buttons, menu; tests with fake media and connections.
- [ ] `OnlineTable.tsx`, `SeatingPanel.tsx`, `TableView.tsx`, `styles.css`: buttons, and seat tiles showing initials, talking and muted.
- [ ] `docs/platform-delivery.md`: relay key setup and the off switch.
- [ ] Release voice.

### Phase 2: video

- [ ] Camera preview, video tiles, hide one or all, and stopping video that nobody is watching.
- [ ] Larger tiles on the result screen; phone layout without your own tile.
- [ ] Leave tiles out of feedback screenshots, with a test.
- [ ] Add call screens to `#/mocks` with drawn people, covering images 03–07.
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

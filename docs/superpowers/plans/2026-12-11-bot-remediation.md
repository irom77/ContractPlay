# Bot bidding, explanations and opening leads

## Evidence and scope

Use the December 11 export `contractplay-all-hands (1).pbn` in file order, starting at 1. It contains 117 hands and 1,009 calls across 112 auctions. Hands 28, 37, 38, 45 and 56 lack auctions. Exclude them from contract-dependent comparisons. The export lacks seat ownership, skill, personality and bidding system. Historical differences are leads for investigation. Require a current reproduction before assigning a defect.

Keep the lead experiment outside live bot selection. Keep the raw export and account identifiers out of Git. Holdings below use spades, hearts, diamonds, clubs. Auctions omit intervening passes. Full trick play remains a separate roadmap item.

## 1. Establish replay coverage

- [x] Add a local replay harness using the PBN parser and public bot APIs. Accept a file path. For each recorded call use only the preceding auction and acting hand. For leads derive declarer and trump from the completed auction through core. Preserve the recorded continuation even when the bot disagrees.
- [x] Capture a baseline by file ordinal, decision index, style and skill. Run SAYC and 2/1 at all four default levels. Expect 8,072 bid decisions and 896 lead decisions on this export. Report parse failures, skips, illegal actions and changed decisions separately.
- [x] Add minimal fixtures to the existing bot tests so CI runs without Downloads. Reproduce each defect before changing the rule. Include leading passes and rotated seats.

## 2. Align convention meanings with bot decisions

- [x] In packages/bots/src share public sequence recognition between notrump.ts, system.ts, player.ts and hints.ts. Distinguish an opening, an overcall and a strong rebid. Keep hand evaluation out of public explanations. Preserve the [1NT overcall regression](2026-12-06-feedback-wrong-bid.md).
- [x] Hand 1, after two initial passes and 2♣ – 2♦ – 2NT – 3♣ – 3♦ – 3NT. Explain 3♣ as Stayman and 3♦ as denying a four-card major under the current continuation. Neither artificial minor promises support. Preserve the recorded bot calls.
- [x] Hand 83, after one initial pass and 2NT – 3♣. With 964.AK9.AKQ3.A94 expect ordinary Stayman 3♦ at Beginner through Advanced and Puppet 3NT at Expert. Add a four-card major fixture where Puppet 3♦ shows a major and a five-card fixture where opener names it. Test responder's next call too.
- [x] Resolve mixed partnerships before enabling Puppet explanations. Ordinary Stayman applies unless both partners use Puppet. Human seats retain the existing Expert convention setting. Pass the same public partnership agreement to both surfaces and the bots. Test human plus bot and mixed bot levels. Changing hidden holdings must leave the explanation unchanged.
- [x] Preserve transfers and superaccepts on hands 57, 95 and 96. Check traits.ts for decisions that depend on explanation wording before editing strings.

## 3. Correct opener's rebid

- [x] Hand 14, after one initial pass and 1♣ – 1♠, T43.AK43.K52.AKJ should rebid 2NT with 18 balanced points. Verify through createBot at every level in both styles.
- [x] Trace the shared agreement and fallback paths in constructive.ts and player.ts. Require a longer first suit, four or more in the second and the agreed strength for a reverse. Keep the existing tested 16-point minimum and align the explanation. Test 16/17 boundaries, a genuine 5–4 reverse, a 4–4 hand and a lower-ranking second suit. Check legal continuations and forcing status.

## 4. Repair opening-lead reasons

- [x] Hand 111, 85.942.A742.A753 against 2♦. Expert selects ♦A. Ensure explainPlay describes the trump ace and never calls it low. Check the actual suggestPlay path and trait overrides. Cover singletons, touching honours, fourth-highest and unsupported aces. This change should leave selected cards unchanged.
- [x] Guard the prior club-lead fix against NT with hands 100, 102, 103 and 117. Current default leads are ♥5, ♠J, ♥4 and ♠K respectively. Preserve these through the explanation repair.

## 5. Evaluate opening-lead strategy separately

- [x] Extend core PlayContext with the optional public auction. Supply it in solo, online, hint and benchmark paths. Preserve existing behavior for absent auctions and MiniBridge. Never expose unseen hands.
- [x] Compare Advanced and Expert leads with and without a natural partner bid, artificial suit call or lead-directing double. Test paired auctions with identical leader cards. Preserve Beginner behavior. Check that trait overrides use the final card's reason.
- [x] Hand 27, AJ7543.KQ.T96.T2 against 2NT after 2♠ – double – 2NT. Compare ♥K and spade alternatives accounting for the opponents' spade opening. Treat this as a judgment case. Evaluate sequence length and suit development on a fixed set of deals before changing defaults. Record gains and losses separately and defer changes without convincing evidence.

## Release checks

- [x] For each change run focused regressions, then pnpm test, pnpm typecheck and pnpm lint. Review replay differences by hand and explain every unexpected change. Check solo and online previews against auction history and verify no hidden information enters hints.
- [x] Record shipped behavior in CHANGES.md, update TODO.md and refresh affected table screenshots. Verify a current independent backup before release. Keep strategy changes separately revertible from correctness fixes.

## Replay results

After `pnpm build`, run `node scripts/audit-bots.mjs "/path/to/export.pbn" --trial > decisions.jsonl`. Each line lists hand ordinal, zero-based action index, system, skill, recorded action, proposed action, legality and explanation. Bid explanations refer to the recorded call. Lead reasons describe the proposed card. Standard error reports counts and optional paired lead trials.

The December export produced 8,072 bids and 896 leads without illegal proposals. Only hand 14 changed the selected call, from 2♥ to 2NT in all eight configurations. Live lead choices stayed unchanged.

The optional trial replays the recorded contract with all four seats at the same skill. It compares defensive trick totals after the default and experimental leads. Ten deals per level changed lead. Advanced gained on two, lost on six and tied on two, yielding eight fewer tricks. Expert gained on four, lost on two and tied on four, yielding five extra tricks. On hand 27 the ♠5 alternative to ♥K cost Advanced two tricks and gained Expert one. The same ten deals and rule-based continuations provide too little evidence to change defaults. Keep the experiment offline until a larger independent sample confirms a benefit.

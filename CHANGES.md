# Changes

## 0.1.94 - 2027-01-02

- Hints now asks BEN for bids and cards when you choose BEN for solo custom bots or any online seat. If BEN is unavailable, you’ll see a labeled Expert suggestion. Clicked calls still show the built-in system’s explanation.

## 0.1.93 - 2026-12-31

- **Auto play** at online tables now plays as an Expert bot instead of an Intermediate one, in both the bidding and the play. The Intermediate bot could give away a contract you had beaten, for example by playing low on partner's lead when its queen would have won the trick. A bot that takes over for a player who is away is now an Expert too.

## 0.1.92 - 2026-12-31

- BEN can play in the bot benchmarks. Admins can add a **BEN (neural network)** profile and use it in cohorts, and there is a ready-made **BEN** cohort with Sharp Kim, Bold Bea and Steady Sam. Its rating appears on the bot leaderboard. No other bot ever takes BEN's turn there, and the benchmark waits while people are playing with BEN.
- A finished benchmark board with BEN can be played from BEN's own seat, against its three built-in bots.

## 0.1.91 - 2026-12-31

- BEN gets up to 12 seconds for a call or card, instead of 7. In long slam auctions its hardest bids can take about 8 seconds, and a built-in bot was taking over. Most turns are as quick as before.

## 0.1.90 - 2026-12-31

- BEN is switched on. Signed-in players can now choose **BEN (beta)**, an open-source bridge engine that uses neural networks: in solo under **Custom bots play with**, and for any bot seat at an online table. BEN usually takes about a second or two for a call or card. The built-in bots take over any turn it doesn't answer.
- UI previews show the site with BEN switched on. New previews 66 and 67 show choosing BEN in the lobby, and playing with BEN as each person's partner.

## 0.1.89 - 2026-12-29

- Online tables are ready for BEN bots too. Once BEN is switched on, a signed-in player can give any bot seat to **BEN (beta)**, so you and a friend can play against two BEN bots, or each have one as partner. An Expert takes BEN's turn if it doesn't answer. MiniBridge tables, Auto play and stand-ins keep the built-in bots.
- UI preview 65 shows a table with two BEN bots.

## 0.1.88 - 2026-12-29

- Solo is ready for BEN, an open-source bridge engine that uses neural networks, to bid and play for your custom bots. It is not switched on yet: it needs a server of its own. Once it is, signed-in players will see **Custom bots play with** in solo **Settings** and the lobby's **Play** panel. Named characters keep their own bots, and the built-in bots take over any turn BEN doesn't answer.
- UI preview 64 shows the new setting.

## 0.1.87 - 2026-12-29

- Signing in again is clearer. The form now says that no password is needed, and that using the same email address brings back your account. After you ask for a link, it says the email can take a few minutes and may be in your spam folder.

## 0.1.86 - 2026-12-25

- Voice calls at online tables are ready for testing, and are not switched on for players yet. When they are, signed-in players at a table with two or more people will see **Join call**. Taking a seat never turns on a microphone, and a call never affects the card game or ratings.
- UI previews 56–60 show voice calls: joining, talking during play, the call menu, connection and microphone problems, and the hand result. Previews 61–63 show calls paused by an admin, the monthly limit reached, and the admin **Calls** tab.

## 0.1.85 - 2026-12-25

- Switching on AutoPlay no longer softens a rating loss in online rubbers. Above 5 HCP, a deal where AutoPlay made a choice still adds nothing to a rating gain, but it now counts in full towards a loss, less any reduction for Hints. Rubbers already rated keep their ratings.
- Rating history shows the weight that was actually applied to each result.

## 0.1.84 - 2026-12-24

- Any seated player at an online table can now change **Maximum hands per rubber** in **Settings**, not only the host. During a rubber, everyone else seated must still approve the change.
- In online **Settings**, the hand limit has a row of its own, apart from **Cards**.

## 0.1.83 - 2026-12-24

- **Replay** at online tables now also offers **Play it yourself**: play the finished hand again with bots in the other seats. Everyone else at the table can watch it live, with all four hands face up, and go **Back to result** whenever they like.
- An online replay changes no scores, ratings or saved hands. The next deal waits until the player replaying is ready too, and **Stop replay** in the game menu (☰) ends it early.

## 0.1.82 - 2026-12-24

- A finished solo hand now has one **Replay** button. Choose **Play it yourself** to play the same cards again, or **Watch Expert bots** to replay it with Expert bots as before. This works after rubber hands too, and after deals that were themselves repeats of an older one.
- A hand you replay does not count: it leaves the rubber score and your results with named bots alone, and its result says so. **Next deal** then carries on with your rubber. Before, a deal played again did count in your results with named bots.
- Replaying a MiniBridge hand keeps the same declarer and contract.

## 0.1.81 - 2026-12-24

- The status card (top right) now always says where you are: the online table's name with a green dot, **Solo**, **Solo · All seats** without bots, **Solo · Deal again** for a saved deal you play again, **Practice**, **Review**, **Expert replay**, **Replay** or **Watching**.
- A dark frame around the screen means you are looking back at a hand, not playing it. Watching a live bot table has a thinner one.

## 0.1.80 - 2026-12-24

- Every table now looks like the online one. Solo hands against bots, MiniBridge, and hands you review or replay from **Recent hands** hold your cards at your seat, grouped by suit and at the same size as online, and the bidding box no longer crowds your partner's seat.
- While you review a hand, **Previous**, **Next** and **Exit review** are stacked in the corner where **Hints** is during play, beside your cards.
- At a manual table (no bots), the table turns so the player to bid or defend sits at the bottom. When declarer's side plays, declarer is at the bottom and dummy across.
- The table in a completed bot benchmark replay uses the full width of the page.

## 0.1.79 - 2026-12-23

- You stay signed in for as long as you keep playing. Each device's 30 days now start again whenever you open the lobby or an online table, or finish a solo hand against bots, so you need a new sign-in email only after 30 days away or after signing out.

## 0.1.78 - 2026-12-23

- **Ask about leads and carding** is now a button beside **Take back**, at solo and online tables, instead of an entry in the game menu (☰). When you play the declaring side it appears after the opening lead and stays until play ends, dimmed while the defenders play or a claim is waiting. Online, a defender asked to explain partner's play sees the same button in gold, to reopen the question after closing it.

## 0.1.77 - 2026-12-23

- In **Recent hands**, **Your partners** and **Your opponents** start closed, each with its number of players. Tap one to see your results.

## 0.1.76 - 2026-12-23

- **Recent hands** opens at the top, on your latest hands, instead of scrolled down to **Close**. Hands are grouped by day, newest first: the latest day is open, and you tap an earlier day to see its hands.

## 0.1.75 - 2026-12-23

- The game menu (☰) is shorter: **Human leaderboard** and **Recent hands** are no longer listed at solo and online tables. Both are in the lobby: choose **Back to lobby**, which keeps your hand and your seat. While you review a saved hand, its menu still has **Recent hands** to pick another.

## 0.1.74 - 2026-12-23

- **Take back** is now a button right beside the game menu (☰), at solo and online tables, so it takes one tap instead of two. It is dimmed when there is nothing you can take back, and is no longer listed in the menu.

## 0.1.73 - 2026-12-23

- After an opening bid, a 1♥ or 1♠ response and opener's 1NT rebid, bots and hints now agree on what responder's major shows. Three of the major is exactly five cards with 11 or more points and forces to game; opener picks four of the major with three-card support, otherwise 3NT. With six cards and 10 or more points, responder bids game directly, and with five cards and only 10 points stops in two. Before, 3♠ was also bid on 10 points or a six-card suit, and was explained as an invitation. Expert still uses checkback instead after a minor-suit opening.

## 0.1.72 - 2026-12-23

- Suggested calls and their explanations agree more often. A raise after the opponents' Michaels cue bid, such as 1♥ (2♥) 3♥, is no longer explained as a cue bid that is "not an offer to play in hearts".
- Explanations now say when an Advanced or Expert bot may open on 10–11 points, that a takeout double can be a strong hand of any shape, that a penalty double can rest on general strength, and that going back to partner's first suit can be a preference with only two cards. The point ranges for overcalls and competitive raises match what the bots bid. The 2/1 forcing 1NT now says that opener may pass with a light opening. This covers the hints and explanations for your own calls, with a bot or a human partner, as well as the bots' calls. The bidding itself has not changed.

## 0.1.71 - 2026-12-22

- Click or tap anywhere outside something you've opened to close it. This now covers the bidding history (opened from the contract box), the last trick, the claim picker, the rubber progress note, **Previous result**, and **Leads and carding**, as it already did the game menu and the other dialogs. The click still does what it was aimed at, and Escape works too. A claim waiting for an answer stays until it is answered or withdrawn.

## 0.1.70 - 2026-12-22

- At online tables with two or more people, nobody can take back a call once the opening lead has been made, even if the lead itself is taken back. Otherwise a player could bid again after seeing dummy's or declarer's cards. Cards can still be taken back, and playing alone against bots is unchanged.

## 0.1.69 - 2026-12-22

- At online tables, dummy can no longer take back their last call after the opening lead has shown them a human partner's hand.

## 0.1.68 - 2026-12-22

- At online tables, dummy now sees declarer's cards as well as their own once the opening lead is made, so both partners can follow the play. Declarer still plays both hands. Before, dummy saw them only when a bot was declarer.
- Human partners no longer swap seats automatically to take turns declaring. Seats change only when one partner chooses **Swap seats with partner** in the game menu and the other agrees.

## 0.1.67 - 2026-12-22

- The bot benchmark starts a new ladder, version 2. Its Expert bot now plays like the Expert bots at online tables, with the stronger last five tricks and key-card Blackwood, and all its bots have the improvements made since the first ladder last ran on 1 December.
- Version 2 ratings start afresh, because results against the old bots don't compare. The version 1 bots are retired from the leaderboard; their results and replays are kept.
- Practising a benchmark deal gives you the bots that played it: version 1 deals keep the old ones.

## 0.1.66 - 2026-12-22

- Expert bots at online tables play the end of the hand better. In the last five tricks they work out which hands the other players can still hold and play the card that makes or beats the contract most often, as solo Expert bots already do. In offline matches this gained about 1 IMP a board over the previous online Expert bots.
- They also play key-card Blackwood with an Expert partner or with you: over 4NT they count the trump king as a fifth ace and can show the trump queen. They no longer pass a call their system makes forcing.
- Online hints and call explanations match. In the last five tricks a card hint says how often the card makes or beats the contract. When your partner is another person, hints keep plain Blackwood.
- Other bot levels and benchmark tables are unchanged. Online Expert bots still don't simulate earlier cards or bids as solo ones on **Simulation** do.

## 0.1.65 - 2026-12-22

- Bots bid more good games when the opponents have joined the auction. They used to count only the fewest points partner could hold, and passed when that fell just short of game. Now, when partner's calls leave a wide range of strength, they count on part of it for a major-suit game with a known fit, 3NT, or a penalty double.
- This applies to bots at every level, in solo and online, and to bid hints. It changes about 1 deal in 40 for each pair. In offline matches between Intermediate, Advanced and Expert pairs and the same pairs without the change, those deals gained about 2 IMPs each, or 0.05 IMPs a board overall.

## 0.1.64 - 2026-12-22

- In solo, Expert bots on **Simulation** judge games and slams better. When deciding whether to go on, the bot now only considers likely hands on which the other players would really have made their calls, as it already did in contested auctions. It finds more good games and slams and stays out of more bad ones. In offline tests, each changed decision gained about 1 to 3 IMPs, and less when partner and the opponents weren't Experts.
- If too few hands fit the auction, the bot makes its normal call instead of guessing.
- Bid hints follow the same calls. These decisions typically take 0.1–0.4 seconds longer on a desktop computer, and more on slow devices.

## 0.1.63 - 2026-12-22

- In solo, Expert bots on **Simulation** now take the vulnerability into account when they judge whether to go on to game or slam. A vulnerable game earns more, so when vulnerable they bid games that make a little under half the time and used to be passed. Not vulnerable, nothing changes. This adds a game on about 3 in 100 vulnerable deals; the gain is small, too small to measure reliably on 10,000 deals.
- Bid hints follow the same calls, and the IMPs they quote for a game or slam now match the vulnerability.

## 0.1.62 - 2026-12-22

- After an opponent's opening and partner's direct 1NT overcall, a bid of two in the opened suit, such as 1♦–(1NT)–Pass–(2♦), is now treated as natural by both partners: five or more cards and a hand too weak for game. Bots already bid it that way, but the overcaller took it as a question about majors and bid on. It now passes. Over a 1♣ opening, the natural bid is 3♣, because 2♣ is Stayman.
- With 10 or more points and no four-card major, partner of the 1NT overcaller now bids 3NT. With a long minor it used to bid the minor, and could stop short of game.
- Call explanations and bid hints match. Stayman, and transfers when 1NT is bid in the pass-out seat, are unchanged.

## 0.1.61 - 2026-12-22

- Bots no longer stop in three of a minor with enough for game. With support for partner's 1♣ or 1♦, 13 or more points and no four-card major to show, a bot used to raise to three, which only invites game and which partner usually passed. It now bids 3NT, or asks for aces with 4NT when it is strong enough for slam (19 points, or 17 with an unbalanced hand). The raise to three again means 10–12 points. This applies to bots at every level, in solo and online, and to bid hints. The hand comes up about once in 1,000 deals, and the new call gains about 6 IMPs when it does.

## 0.1.60 - 2026-12-22

- Call explanations and bid hints now match what the bots really hold, in solo and at online tables. We checked every kind of explanation against the bots' own hands and corrected the ones that were wrong. For Expert bots, stated points that didn't fit the hand fell from 7% of calls to 3%, and wrong suit lengths from 2% to almost none.
- "Forcing" now appears only when partner really must bid. It used to be claimed for a passed hand's new suit, for example, which partner may pass.
- Explanations now say the most points a limited hand can have, for example "Rebids hearts … Up to 16 points".
- Several calls that were described as ordinary bids are now named: checkback after a 1NT rebid, Smolen, Texas transfers over 2NT, Stayman and transfers after 1NT is doubled or over a 1NT overcall, a weak two's feature, answers to a reopening double, and a strong hand's bid after its takeout double.

## 0.1.59 - 2026-12-22

- In solo, Expert bots on **Simulation** and simulated hints now do all their thinking in the background, so the table no longer freezes for a moment while they work, which was most noticeable on phones. Their calls, cards and hints are unchanged.

## 0.1.58 - 2026-12-22

- In solo, the table now says "Thinking…" while a bid or card hint is being worked out, if it takes more than a moment.

## 0.1.57 - 2026-12-22

- In solo with Expert bots on **Simulation**, bid hints now suggest the simulated Expert's call, as card hints already did. The reason gives the call's meaning first. Where the bot simulated the decision, it adds how the call did on likely sets of the other hands, for example "Makes on 14 of 20 likely layouts (about +3 IMPs a board over Pass)". In a contested auction it says how often the call beats the one the rules would make.
- When a game or slam was considered but makes too seldom, the hint says so ("4♥ makes on 7 of 20 likely layouts, too few to bid it").
- These hints can take a second or more to appear, and longer on slow devices. On a phone held sideways, the solo bid hint is wider and no longer covers the call of the player on your right. Online tables, and solo with Expert bots on **Rules**, keep the rules' hints.

## 0.1.56 - 2026-12-22

- In solo, Expert bots on **Simulation** now think through contested auctions. When the opponents have bid over your side, the bot deals up to 20 likely sets of the other hands, finishes the auction on each one after a pass, a double or a further bid, and picks the call that scores best. It takes the vulnerability into account, so it sacrifices more readily when not vulnerable. In offline matches this gained about 0.4 IMPs a board. A decision can take a second or more, and longer on slow devices.
- These bots double for penalties only when their pass would end the auction, and bid only suits their hand and partner's bidding support, so you can still trust what their calls show. Characters keep their temperament: one that **Sells out** is not talked into bidding on, and one that doubles **Rarely** is not talked into doubling.
- Simulation Expert bots no longer pass when partner's cue-bid of the opponents' suit is doubled. They used to leave the partnership playing in the opponents' suit.

## 0.1.55 - 2026-12-22

- In solo, Expert bots on **Simulation** now play **key-card Blackwood** (1430) with each other, and with you when your partner is one. 4NT asks for five key cards, the four aces and the king of trumps: 5♣ shows one or four, 5♦ none or three, 5♥ two without the queen of trumps, and 5♠ two with it. After 5♣ or 5♦, the cheapest suit other than trumps asks for the queen. 5NT asks for side-suit kings when a major is agreed. Call explanations and bid hints follow the same answers.
- Before bidding a slam they found by simulation, these bots usually ask for key cards first, and stop in five when too much is missing.
- These bots now read 4NT after Stayman or a transfer as an invitation to 6NT. They used to answer it with aces and could land in a suit nobody held.
- Bots set to Rules, weaker bots, pairs with a weaker partner and online tables keep plain Blackwood.

## 0.1.54 - 2026-12-21

- With **Expert card play** on **Simulation** (the solo default), Expert bots now judge game and slam the same way they plan their cards. Before passing partner's part-score, or partner's game, a bot deals 20 likely sets of the other hands that fit the auction, solves each double dummy, and bids game (or slam) when it pays on average. In offline matches this gained about 0.2 IMPs a board, mostly from games and slams the rules missed. A bidding decision can take up to about a second.
- The solo setting **Expert card play** is now called **Expert bots**, since its Simulation option now covers game and slam bidding as well as card play. Its options and your saved choice are unchanged.
- Simulation Expert bots also no longer pass a call that forces them to bid, such as partner's jump shift short of game, and no longer pass with 17 or more points over an opponent's one-level opening or with 18 or more after partner's 1NT response.

## 0.1.53 - 2026-12-21

- Solo's **Expert card play** is now **Simulation (stronger)** by default, so Expert bots plan their cards out of the box. Everyone starts on Simulation with this release, including players who saw Rules as the default in 0.1.52. To go back, choose **Rules** in the lobby's Play panel or solo Settings.
- With Simulation on, solo Hints follow the simulated Expert. A card hint says how often the card makes (or, defending, beats) the contract, for example "Makes the contract on 17 of 20 likely layouts of the unseen cards". When the rules agree, their reason comes first. An opening-lead hint gives the lead the auction points to, with why ("Lead partner's suit, hearts."). Online tables still give the rules hint.

## 0.1.52 - 2026-12-21

- Solo has a new setting, **Expert card play**, in the lobby's Play panel and in solo Settings. Choose **Simulation (stronger)** and Expert bots plan each card: they deal 20 likely layouts of the cards they can't see, solve each double dummy, and play the card that makes or beats the contract most often. In offline matches they won about 4 IMPs a board against the Rules Expert, giving away well under half as many tricks as declarer. They still see only their own cards and dummy. A card can take up to about a second to choose. It applies to bots at Expert skill (custom Expert bots and Patient Pat, Sharp Kim and Daring Dex); other bots, online tables and Hints keep the rules. The default stays **Rules**.

## 0.1.51 - 2026-12-21

- On the bot leaderboard, a profile's double-dummy diagnostics now judge the auction for the bot's own partnership: IMPs lost against par per table, the net result, and the kinds of loss (for example missed game or overbid). Before, every seat at a table got the same absolute gap, so a bot was charged for its opponents' bidding. Older benchmark jobs show these figures once an admin refreshes them.

## 0.1.50 - 2026-12-20

- In the top-right status card, the turn line (such as "Your play") and the hand or board line (such as "Hand 2") are now centered under the contract and scores, at solo and online tables.

## 0.1.49 - 2026-12-20

- In the rubber counter, the games-won circles for NS and EW now line up. EW's sat slightly to the right because "EW" is wider than "NS".

## 0.1.48 - 2026-12-20

- Fixed the explanation that opens from the rubber counter: since 0.1.45 its text ran on one line past the edge of the box and over the cards. It wraps inside the box again.

## 0.1.47 - 2026-12-20

- The rubber counter shows games won as two small circles again, one filling in for each game a side wins, in place of the words from 0.1.46. The counter and the Hints switch are back to their 0.1.45 width.

## 0.1.46 - 2026-12-20

- The rubber counter now shows games won as a number, for example "NS 1 game 40/100", in place of the circles, which looked like zeros. The counter and the Hints switch are a little wider to fit.

## 0.1.45 - 2026-12-20

- The rubber counter in the bottom-left corner now shows how many games each side has won, as two circles per side that fill in as games are won, next to the points toward the current game. Its explanation also says that the first side to win two games wins the rubber. The Hints switch is slightly wider to match.

## 0.1.44 - 2026-12-20

- New UI previews show swapping seats with a human partner: #52 asks your partner from the game menu, and #53 is your partner's view, where they accept or decline.

## 0.1.43 - 2026-12-20

- **Swap seats with partner** is now available only between hands, or while your side is declaring and dummy is face up, so a swap never shows either partner hidden cards. A hint you saw for your next card now counts for whoever takes over your seat.

## 0.1.42 - 2026-12-20

- When two people are partners at an online table, they now take turns declaring. If the same partner would declare for your side twice in a row, you swap seats before the opening lead, so the other plays the hand. Hands the opponents declare in between don't count. You can also choose **Swap seats with partner** in the game menu, and you swap once your partner accepts.

## 0.1.41 - 2026-12-20

- You can now send up to 20 feedback reports an hour, up from 5. If you reach the limit, the feedback form says so and keeps your message, instead of asking you to check your connection.

## 0.1.40 - 2026-12-20

- The top-right status card now shows the current rubber hand in solo and online play, including the limit when set. Passed-out deals now count in unlimited solo rubbers too.

## 0.1.39 - 2026-12-20

- Online hosts can change the hand limit in Menu → Settings before or between rubbers. During a rubber, all seated human players must approve. You can review a proposal while play continues.

## 0.1.38 - 2026-12-20

- Open UI preview #51 to see online Settings with a fixed 12-hand rubber limit. Solo Settings remains at #24.

## 0.1.37 - 2026-12-20

- Open Menu → Settings to adjust the hand limit during a solo rubber or check the fixed limit for an online table.

## 0.1.36 - 2026-12-20

- Choose a maximum of 1–100 hands for solo or online rubber bridge, or leave it unlimited. If neither side wins two games by the limit, the scorecard adds unfinished-rubber bonuses and shows the winner on points or a draw.

## 0.1.35 - 2026-12-20

- After a weak two opening, bots and hints now consider raising partner’s major to game even when the next opponent bids another suit. For example, after 2♦–2♥–3♣, West can show support with 4♥.

## 0.1.34 - 2026-12-20

- After an uncontested 1♣–1♦, hints and bots now show hearts first with four cards in each major. This leaves partner room to bid 1♠.

## 0.1.33 - 2026-12-17

- The Hints toggle now matches the compact width and height of the contract points counter.

## 0.1.32 - 2026-12-17

- Choose **First screen** in the preview bar or press **Home** to jump to mock 1. The shortcut also works with the bar hidden.

## 0.1.31 - 2026-12-17

- Hover over, focus or tap the rubber counter to see how partial contracts add up and how many points each partnership still needs.

## 0.1.30 - 2026-12-17

- During rubber bidding and play, see each partnership’s contract points toward 100 opposite Hints. Both counters reset when either side wins a game.

## 0.1.29 - 2026-12-17

- Open mock 50 to see **Scores** from the solo game menu. Press Space or choose Next on the last mock to return to mock 1.

## 0.1.28 - 2026-12-17

- Open **Previous result** to see all four original hands and each seat’s high-card points (HCP).
- Preview **Previous result** in mock 49 and reopen it from the game menu during the next auction.
- In UI previews, Space and the navigation arrows now work while the leads and carding reply is open. Click the reply box to type.

## 0.1.27 - 2026-12-16

- Open **Previous result** from the online game menu to check the last hand’s contract, outcome and score while the next hand continues. Only you see the panel.

## 0.1.26 - 2026-12-16

- **Back to result** now sits inside the Expert replay options and auction panels.
- Expert replay now shows the contract level and suit correctly in the options, auction and playback summary.
- UI previews 47 and 48 open the Expert replay options and the new auction.
- **Replay with Expert bots** now lets you keep the original contract or have all four Experts rebid the deal. Review their calls, then watch them play their contract or return to your result.

## 0.1.25 - 2026-12-16

- In solo and online games, Hints now switch off after the next call or card. Turn them back on whenever you need another suggestion.

## 0.1.24 - 2026-12-16

- You can return to an online table for seven days after the last person disconnects, up from one day. Tables nobody joins still close after ten minutes.

## 0.1.23 - 2026-12-14

- The scorecard groups Deal, Expert replay and Close together, with table navigation and voting below. Compact buttons leave more room for scores on tablets and phones.

## 0.1.22 - 2026-12-14

- When an Expert replay ends, select **Auto-play** again to watch the same hand from the beginning.

## 0.1.21 - 2026-12-14

- Choose **Replay with Expert bots** after a hand to watch Experts play the same contract. Step through the cards or let them play automatically, then compare declarer’s tricks with the original result.

## 0.1.20 - 2026-12-12

- Accidentally queued a card? Tap empty table space to cancel it, even during the brief pause as your turn starts. This works in solo and online play.

## 0.1.19 - 2026-12-12

- Click a defender’s gold-outlined card in the current or last trick to ask about leads and signals. Confirm before asking a human partner. Bots answer immediately.

## 0.1.18 - 2026-12-12

- As declarer, open the game menu on your turn or dummy’s to ask about defensive leads and carding. The defender’s partner replies privately. Bots explain their methods immediately.
- Try the question, private reply and sample explanation in previews 44–46.

## 0.1.17 - 2026-12-12

- Look for What’s new beside ContractPlay to see recent changes. If a newer web version is available, you can refresh when you’re ready without signing out.
- Try the release announcements in mocks 42 and 43. Refresh in mock 43 simulates an update without reloading the page.

## 0.1.16 - 2026-12-12

- Admins can correct a report’s title and description in the Feedback inbox. Contact details, screenshots and game diagnostics stay intact.

## 0.1.15 - 2026-12-12

- Open **Recent hands → Repeated hands** to see how your side did compared with your previous attempt, including a trend chart and assistance labels.
- The Human leaderboard ⓘ explains how Hints and AutoPlay affect rated rubbers. Two hinted choices per deal are free. AutoPlay is exempt on hands worth 5 HCP or less. Rating history shows reduced session weights.
- Preview five attempts at the same deal in mock 25 and check the Human leaderboard ⓘ in mock 1.

## 0.1.14 - 2026-12-12

- Click the ContractPlay title to open About and see the app version.

## 0.1.13 - 2026-12-12

- Everyone at an online table can now see which players have Hints on. Each player controls their own badge. Suggestions stay private and bots never show a badge.

## 0.1.12 - 2026-12-12

- Turning on Hints now marks only your own seat in solo and online games. Other players and bots no longer get your HINTS badge.

## 0.1.11 - 2026-12-12

- Click or tap empty table space to close Last trick and return to the current trick in solo and online games.

## 0.1.10 - 2026-12-11

- Hints now explain that you must respond to partner’s uncontested strong 2♣ opening. Third-hand hints explain why to play high without incorrectly claiming touching honors or the cheapest winning card.

## Unreleased

- Saved MiniBridge hands now carry a dedicated `[MiniBridge "Yes"]` tag in individual and bulk PBN exports. Online MiniBridge hands now retain their contract choice in Recent hands.

- Advanced and Expert bots now play low from holdings such as ♦KQ64 when partner leads the ♦A. Play hints follow the same rule.

- Use **Back to lobby** for the solo game's menu action that returns to the online lobby.

- **Export all saved hands together.** Recent hands now has **Export all hands as PBN**, combining every hand saved on this device/account into one multi-board PBN file. Each board retains PBN metadata and adds its saved hand ID, display name, and save time. Hand history is no longer capped at 25 solo plus 25 online hands.

- **Bidding and lead hints.** Stayman explanations now recognize the strong 2♣–2♦–2NT sequence. Over a direct 2NT opening, partners use Puppet Stayman only when both use Expert conventions. Mixed pairs use ordinary Stayman. Bots avoid showing a longer opening suit on a reverse when the suit is actually shorter or equal. Opening-lead hints distinguish trump aces, singletons and fourth-highest leads.

- **See hint status beside every seat.** A compact `HINTS` badge appears beside occupied player names in solo and online tables while hints are enabled, and disappears with the Hints switch.
- **Celebrate a rubber win.** A brief overlay names the winning partnership above the result and scorecard in solo and online tables, with reduced-motion support.
- **Replay a completed solo hand from its result.** Eligible saved hands now offer **Play this deal again** beside **Next deal**, starting a fresh attempt on the same deal with earlier results in its comparison field. Imported hands and invalidated results cannot be replayed this way.
- **Always play your side in solo MiniBridge.** Against bots, your partnership declares every hand, so the bots cannot play the whole deal when their side has more high-card points. Multiplayer MiniBridge still chooses the declaring side by high-card points.
- **Rotate the declaring side in two-human online MiniBridge.** On fresh hands with one human in each partnership, the strictly stronger HCP side alternates North-South, then East-West, so each human controls the declaring side. Tied deals are reshuffled; replay and duplicate-session boards keep their recorded deal.
- **Play with last settings from the lobby.** The Play panel now has a quick-start button beside its heading when set to Me and bots. It starts from the solo setup saved on this device without opening or scrolling through the setup form. An unfinished hand resumes when its game mode matches the selected mode; choosing another mode saves the new setup and starts that mode.
- **Open a human player's rating details.** Click a player on `#/players` to see what Glicko-2 and RD mean and review up to 100 completed sessions, with the result, opponents, and rating/RD before and after each one.
- **Explain suit responses to 1NT overcalls naturally.** Hints no longer describe a natural suit response to partner's 1NT overcall as a Jacoby transfer.
- **Continue with a strong opener after a takeout double.** After an opponent doubles a one-level opening and partner responds at the one level, a 15+ HCP opener no longer passes automatically; a five-card minor is rebid naturally. Minimum openers can still pass.
- **MiniBridge for solo and multiplayer.** Choose MiniBridge when starting a solo hand or creating an online table. HCP and declaring side are calculated automatically; the existing simple contract policy selects level and strain, then card play and scoring proceed. Equal side points go to North-South, with dealer order breaking ties for declarer. MiniBridge single-deal play alternates the dealer between partnerships while the solo player keeps their chosen seat. Duplicate sessions stay in auction mode.

- **Explain human leaderboard ratings.** An info icon beside the Human leaderboard heading opens a short explanation of Glicko-2, session results, and when a rating becomes ranked.
- **Keep lobby actions and ratings in separate columns.** Open tables, Play, and New duplicate session are grouped in the first column; Human leaderboard appears above Bot leaderboard in the second. The columns stack on narrow screens.
- **Human player leaderboard.** The lobby and solo/online game menus link to `#/players`; the lobby also shows its top human ratings in a panel above Bot leaderboard. The full page shows ranked and provisional individuals using one running Glicko-2 rating across completed authenticated sessions. Players are included automatically under their account display names; recording begins at rollout, with no historical backfill. Requires D1 migrations `0012_human_player_ratings.sql` and `0013_public_player_rating_ids.sql`.
- **Leave an email for feedback follow-up.** Players can optionally include an email with a feedback report; admins see a reply link in that report's private detail view.
- **Report a bidding or play concern separately from a bug.** The Feedback form and admin inbox now include **Bidding or play issue**, stored as its own report category while preserving existing reports.
- **Players can report bugs and request enhancements from the table.** The Feedback form attaches a screenshot when available, plus diagnostic game state to help reproduce the report. Players can review or remove the screenshot before sending. Reports are private in the admin Feedback inbox, where admins can inspect details and delete reports; active online diagnostics exclude hidden hands.
- **Dummy's suit rows overlap evenly.** The gap between suits now matches the overlap between cards, so the dummy hand has one consistent spacing across all four suits.
- **Beginner bots choose a notrump opening lead by suit length.** Rookie Ray no longer leads a singleton club just because clubs sort first; a sequence lead takes priority, otherwise it leads fourth-highest from its longest suit.
- **Rubber scorecards show deals played.** The status line on the scorecard now includes how many deals have been played in that rubber, including a current passed-out deal.
- **Invalidate a hand by agreement.** Solo players can mark a completed hand invalid; online, every human who played it must vote. Invalidated hands stay fully available for review, but add no points or vulnerability to a rubber. The decision is saved as `[Invalidated "Yes"]` in PBN, and result panels show invalidation and other saved flags when a hand is replayed.
- **2♠ over 1NT is natural.** The bidding explanation now describes a weak six-card spade suit. Bots no longer use 2♠ as a relay to find a minor; the 1NT opener passes a natural weak 2♠ signoff.
- **Dummy stays in suit rows during play.** The fan layout only applies to the viewer's held hand; dummy's cards remain grouped by suit, with the suit groups closer together.
- **Responsive table on phones through desktop.** The shared auction box fits narrow screens, keeps useful tap targets in portrait, and stays clear of player names in short landscape layouts. Portrait tablet sizing is bounded, while the card fan remains centered and fits the available width. The same layout applies across mocks and live tables.
- **Settings for solo and online tables.** The hamburger menu now has one Settings panel for card layout, **Bid with one tap**, and bidding history order. Choose whether the newest or earliest bid appears nearest each player's name; that choice is remembered in this browser. Replayed deals now arrive once every four hands, with server-side rotation to avoid offering the most recently replayed deal again while other eligible deals are available. Admins see the same settings list.
- **Review the last trick during play.** The Last trick badge opens the most recently completed trick immediately, including while another trick is in progress; hiding it restores the current trick.
- **The admin page has tabs.** `/admin` now shows one box at a time, picked from a row of tabs under the title: **Players**, **Online tables**, **Profiles**, **Cohorts** (with the private PBN board sets) and **Jobs**. Before, every box was stacked on one screen and squeezed until little more than their headings showed. The chosen box takes the rest of the screen and scrolls inside itself, which suits the job history as it grows. The address remembers the tab (`/admin#jobs`), so a reload or bookmark keeps it, and the Players tab shows how many new players are waiting for approval wherever you are. Each box has its own **Refresh**, and a message from a button (Job paused., Cohort saved.) shows in the box you used. The **Back to lobby** label is now centred in its button.
- **Players by invitation, managed on /admin.** ContractPlay is now for people the admins know. Someone new who asks for a sign-in link is held for approval instead of getting one; the sign-in screen now says "New players get theirs once an admin approves them", and the answer is the same for every address, so it doesn't reveal who has an account. On `/admin`, a new **Players** section lists everyone **Waiting for approval**: **Approve** emails them a sign-in link (and later requests get links straight away), **Deny** emails them that their request was declined (they can ask again), and **Block** turns the address away for good. It also lists every account with **Make admin** / **Remove admin**, and the blocked addresses, where you can block any address or unblock one. Blocking an account signs it out everywhere and stops its unused links. You can't remove your own admin rights or block yourself, and admins set in the deployment can't be changed from the page. Admins get an **Admin** link in the lobby's top row. The whole of `/admin`, including the online-table list and Remove table, now needs a signed-in admin; it used to be open to anyone. Preview 38 shows the Admin link. Needs the `0007_admin_accounts.sql` D1 migration; setting the Worker var `AUTH_SIGNUP_APPROVAL=off` lets new players straight in again.
- **Stop a bot benchmark run from Open tables.** For a benchmark admin, each bot benchmark table in Open tables has a **Stop** button beside **Watch**; it works like the watch screen's Stop below, and the list refreshes without the run's tables. Preview 38 (Open tables: a bot benchmark to watch) shows it as an admin sees it.
- **Stop a bot benchmark run from its table.** When a benchmark admin watches a bot-only benchmark table, a **Stop** button sits beside **Back to open tables**. After you confirm, it cancels the whole run: every table in it closes, its duplicate session is removed, and the run doesn't count toward ratings (results already recorded stay in the job's history). You return to Open tables. Other viewers don't see the button, and the service refuses anyone outside the benchmark admin list. Preview 39 (Watching a bot benchmark table) shows it as an admin sees it.
- **A line at the screen edge shows whose turn it is.** Besides the gold seat badge, a thin gold line now fades in and out along the edge of the screen on the side of the player to act: the bottom when it's you, the top for the seat across from you, and the left or right side for the opponents. It moves with each call and card, at solo and online tables and when watching, and goes away when the hand ends. It never blocks a tap, and it stays still (dimly lit) if your system asks for reduced motion. The README screenshots are retaken with it.
- **Check what a call means before you make it.** In the bidding box, a first tap now picks a call instead of making it: the call is ringed, and what it would tell partner shows under the box, next to a gold **Bid 2♠** button (**Pass**, **Double** or **Redouble** for the others). Tap the same call again or the button to make it, or tap other calls to compare them; Escape or a tap elsewhere clears the pick, and it clears itself when the auction moves on. The meaning comes from the public auction only, the same explanations as clicking a call already made, so it's safe at online tables. It works solo and online, and with Hints on the suggested call keeps its gold. On a phone held sideways the meaning shows beside the box so nothing else moves. It's on by default; **Bid with one tap** in the game menu (≡) brings back single-tap bidding, and this browser remembers the choice. Preview 40 (Auction: checking a call before making it) shows it, and the README's bidding and hints screenshots are retaken.
- **Seating moves to the game menu, and always leads back to the table.** At an online table, **Seating** is now in the ≡ game menu during a hand as well as after one, and it's no longer a button on the hand result or the rubber scorecard. The seating screen has a gold **Back to the table** button in its top bar. It returns you to the hand in play or the finished hand, instead of only offering Back to lobby (the old Show the hands link was easy to miss). Opened mid-hand, the seats are shown read-only with "A hand is in progress. Seats can change when it ends.", since seats, bots and skill levels can only change between hands. A new deal brings the table back by itself. If you aren't seated, the menu entry reads **Take a seat**. Previews 10 (Game menu) and 15 (Rubber won) show it.
- **Each seat's latest call comes first.** The calls shown beside each seat now read newest to oldest, so a player's most recent bid is the leftmost in their row instead of the rightmost. It applies during the auction, during play, and in the face-up review at the end of a hand, at solo and online tables alike, and screen readers read the calls in the same order. Preview 13 (Hand result) shows North's 4♠ ahead of 1♠.
- **Dummy's hand clears the Reload button.** At an online table, when you declare and dummy's hand sits along the top, its first cards could cover the ↻ **Reload page** button in the top-left corner (seen on an iPad). That corner has the menu above the full-screen and Reload buttons side by side, but the hand only left room for one button. It now starts past both, at every screen size. Preview 5 (Declaring 4♠ with dummy) shows it.
- **Your hand stays together at the hand result on a laptop.** When a hand ends at an online table, every hand is laid face-up and yours sits along the bottom in suit groups. On a wide screen, such as a laptop, your cards used to spread across the whole width with gaps between them. They now overlap like the other hands, as they already did on an iPad. Upright tablets and phones are unchanged. Preview 33 (Online: replay result) shows it.
- **Rename your table from the lobby.** In Open tables, a table you host now has **Rename** next to **Join**. It opens a small form for the new name (up to 40 characters), and it works at any time, even while a hand is being played, which the seating screen's Rename couldn't reach. Only the host gets the button, and the service refuses a rename from anyone else. Preview 1 (Lobby) shows it on Beginners welcome, which you host.
- **The bot leaderboard shows each bot's bidding style.** SAYC and 2/1 bots are rated in separate cohorts that never meet, so their ratings don't compare. Each entry now says which system it plays: first in the line under the bot's name in the lobby's Bot leaderboard panel ("SAYC · 304 boards · 608 hands"), and in a new **Style** column on the full leaderboard. Preview 38 shows a 2/1 bot next to SAYC ones.
- **The seating screen fits on a phone.** On a narrow phone the four seat boxes of an online table used to run off the right edge of the screen, cutting off names, bot pickers and buttons. Each box now keeps its contents inside it, and on screens up to 520 px wide North and South span the width with West and East side by side beneath North, so everything fits down to 320 px. Wider screens keep the diamond.
- **Rename a table.** The host of an online table now has a **Rename** button beside the table's name on the seating screen. The new name (up to 40 characters) shows at once for everyone at the table and in the lobby's Open tables. Other players don't get the button, and the service refuses a rename from anyone but the host. Renaming never interrupts a call or card in flight. Preview 2 (Seating) shows the button. Online tables now use protocol version 10, so open tabs reload once.
- **Fanned or in a line, your choice.** If you prefer the flat row of cards, choose **Cards: In a line** in solo Settings, or **Lay cards in a line** in an online table's game menu (it then reads **Hold cards in a fan** to switch back). It applies to your hand and the card backs, at solo and online tables, when watching a benchmark table and in benchmark replays, and this browser remembers it. Fanned stays the default. Previews 10 (Game menu) and 24 (Solo: settings) show the new entries.
- **Cards are held in a fan.** Your hand now arcs like a hand held at a real table: each card tilts a little from the middle and the middle bows up, with the cards overlapping as tightly as before. Card backs at the hidden seats fan the same way, opening toward the centre of the table from the top and from each side. Online, your own hand fans across its suit groups too, both at the bottom and along the top when you declare from dummy. Dummy and the face-up hands at the end of a deal keep their suit rows, laid out as dummy is on a real table. The fan fits in the space the flat row used, so it never adds a scrollbar or reaches the bidding box, the claim panel or the result panel. A raised card (on hover, as a hint or when queued) lifts out along its own tilt. The README screenshots show the fan.
- **Hands played on the bot leaderboard.** Next to boards, the leaderboard now shows how many hands each bot has played ("88 boards · 176 hands") in the lobby panel and as a **Hands** column on the full page. A board is one deal: every table in a round plays it, and the rating compares the tables' results on it, so with two tables each bot plays every board twice. On a phone the counts wrap under each other instead of squeezing the bots' names. Preview 38 shows it.
- **Long names keep the result panel wide.** A seat name can be up to 24 characters (your own bot characters) or longer for a stand-in ("bot playing for …"). When every hand is face up, a long name at a side seat used to stretch that seat, so the result panel was squeezed to about a third of the table and cut its scorecard and buttons; on a tablet held upright it gave up and covered the side hands. Side-seat names now wrap onto at most two lines beside their hand (hover for the full name), and the scorecard columns shrink with the panel. Preview 15 (Rubber won) now has West as Annabelle Fitzgerald, as long as a player name goes.
- **The result panel no longer covers any seat, and a won rubber stands out.** With every hand face-up at the end of a deal, the panel with the contract, scorecard and buttons used to judge the room beside it from card sizes alone, so a long seat label could end up under it. In one game, West's "Ania · away · HCP" was covered. The table now measures all four seats (cards, names, tags, high-card points and calls) and centres the panel in the space between them. On a phone held upright, where there is no room between the side hands, it spans the table over them and stays clear of the top and bottom seats. When a rubber is won, "E–W win the rubber 2–1" sits on a gold banner that pulses six times and then stays lit (steady if your system asks for reduced motion). The games score never breaks across lines, and the five buttons take a row under the whole card. Preview 15 (Rubber won) now has West as a player who has stepped away, to show it.
- **Imported benchmark deals can no longer be watched.** Benchmark tables playing boards from an uploaded PBN file are now unlisted: they don't appear in Open tables, and a signed-in visitor who knows a table's address is refused as an observer. Before, anyone signed in could watch the auction and every card played, which revealed the uploaded deals. Tables playing generated deals can be watched as before, and imported scores stay public while their deals and play stay admin-only.
- **Reload page button.** A ↻ **Reload page** button now sits beside the full-screen button at solo and online tables (including watching a bot benchmark), and at the right of the top bar in the lobby, seating screen, admin page, leaderboard and benchmark replays, so you can reconnect and fetch the latest without the browser's refresh (the desktop app has none). Your game is kept: solo hands are saved and online seats rejoin. It is a clockwise arrow labelled "Reload page", set apart from **Take back** in the game menu, which undoes a call or card. The README screenshots and the sign-in tour show it.
- **Bot leaderboard in the lobby.** The Bot leaderboard link in the lobby's top bar is now a **Bot leaderboard** panel below New duplicate session, open by default. It ranks the top five bots by rating (eligible bots first, provisional ones marked) with their boards played, says when no bots are rated yet, and has a **Full leaderboard** button for the complete page.
- **Clearer benchmark admin and observer screens.** Saving a benchmark profile that already exists now says so ("already exists; nothing was added") instead of "Profile version saved.", and a version clash with other settings asks for a new version. When watching a bot benchmark table, the "Watching bot benchmark · read-only" note now sits under Back to open tables instead of covering the contract and score card.
- **Continuous bot benchmark operations and replayable rankings.** The protected `/admin` benchmark section manages versioned skill/aggressiveness/bidding profiles, cohorts with selectable membership, generated or private PBN boards, scoring and cadence, and queued/running job recovery. Administrators can pause, resume, cancel, retry as a fresh rotation round, and run resumable double-dummy par/tricks analysis. The public **Bot leaderboard** shows Glicko-2 rating and deviation, provisional or eligible status, sample boards, timestamps and scoring versions; profile detail shows rolling IMP/board and matchpoint results, DDS diagnostics and rating history. Completed generated deals have a step-by-step replay with full hands revealed only at the final action; players can also take an assigned profile's seat, play the same deal against its other three bots, and compare their completed score with the released duplicate field. Practice stays in memory and does not enter ratings or account history. Imported board scores are public but imported deal/play remains admin-only. This source change needs migration `0006_bot_benchmarks.sql` and a configured `BENCHMARK_ADMIN_ACCOUNT_IDS` allowlist before production use. The existing legacy table-removal section on `/admin` remains separate and unauthenticated. UI previews 38–39 (`#/mocks/38`, `#/mocks/39`) show a benchmark table in Open tables and the read-only observer view.

- **Your own characters at online tables.** Between hands, any seated player can put one of their characters in a bot seat. The bot keeps the name, skill and dials it had when seated; everyone sees its name and non-standard dials, while only its owner records results with or against it. Other players record the seat as a custom bot. The Seating preview now shows Gentle Gina at North with her dials, while West waits open.
- **Your own bot characters.** Under the bot picks in the lobby's **Play** panel and in solo Settings, **Your characters** lets you make up to 12 bots of your own: a name, a short description, a skill, and a setting on each of six dials that change how it bids and plays: Openings (Sound, By the book, Light), Competing (Sells out, By the book, Pushes), Preempts (Sound, By the book, Wild), Penalty doubles (Rarely, By the book, Often), Leads (Passive, By the book, Attacking) and Second hand (Low, By the book, High). Start from a preset or copy any cast member, then adjust; the editor says what each setting does. Pick your characters as partner or opponents like the cast: they get a description under the picks, their name at the table, and records with and against them. Editing a character's skill or dials keeps its record and notes "edited since some of these hands"; deleting one keeps its results under its last name, marked "(deleted)". Signed-in players' characters follow them across devices (needs the `0005_bot_characters.sql` D1 migration). Behind this, the bots' aggressiveness is now six separate dials, and Conservative, Normal and Aggressive play exactly as before. Preview 17 (Solo: new deal) shows Gentle Gina, a character of your own, on your right; new preview 37 (Solo: your characters) shows the editor.
- **Your results with named bots, online and on your account.** Hands you finish at an online table with a named bot there now count towards your record with it (as partner) or against it (as an opponent), alongside your solo hands, so the picks in the lobby and **Your partners** and **Your opponents** in **Recent hands** cover both. When you're signed in, the record is saved to your account too and follows you to every device you sign in on; it syncs with your online hand history (when the lobby opens, when you join a table, and when Recent hands opens), and each hand you finish goes up straight away. The record now keeps up to 2,000 hands. Hands already in this browser's record go up the first time you sign in. Needs the `0004_bot_results.sql` D1 migration on the service.
- **Named bots at online tables.** On an online table's seating screen, each bot seat's picker (now called **Bot**) offers a table bot of any skill, which plays at the table's aggressiveness as before, or any of the twelve named bots, which plays at its own skill and aggressiveness. A named bot shows by name on the seating screen ("Bold Bea · Advanced · Aggressive"), beside its seat during play, on the scorecard, and in the lobby's table list; pick it again from the same list to swap it for another bot. Tables and players from before keep working unchanged. Previews 1 (Lobby: Careful Cora at the Beginners welcome table) and 2 (Seating: Bold Bea at East) show it.
- **Your results against each opponent.** Alongside your record with each partner, solo now keeps your record against each named bot opponent. When you pick an opponent, the description under the picks says how you've done against it ("16 hands against, +317 a hand"), and **Your opponents** in **Recent hands** lists every opponent you've met, most-met first, with hands against and your average score a hand. A hand counts when any of the three bots is a named one, so a custom partner no longer stops it counting against named opponents. Hands finished since partner results arrived already count, because each one recorded its opponents. Previews 17 (Solo: new deal) and 25 (Solo: recent hands) show it.
- **Your results with each partner.** Every solo hand you finish with a named bot partner now counts towards your record together. When you pick a partner, the description under the picks says how you've done ("14 hands together, +230 a hand"), and **Your partners** in **Recent hands** lists every partner you've played with, most-played first, with hands played, your average score a hand, and how many contracts you made when your side declared. The record stays in this browser and keeps growing beyond the recent-hands list; a hand taken back and finished again counts once. Previews 17 (Solo: new deal) and 25 (Solo: recent hands) show a few weeks of results with Bold Bea, Sharp Kim and Rookie Ray.
- **Named bots to pick as partner and opponents.** Solo now has a cast of twelve bots, one for each skill level and temperament, from Timid Tess (a cautious beginner) and Eager Eddie (a keen overbidder) to Patient Pat and Daring Dex (a careful and a daring expert). In the lobby's **Play** panel for **Me and bots**, or in solo Settings, choose your **Partner**, **Left opponent** and **Right opponent**; each pick shows a one-line description, and at the table the bot's name sits beside its seat and in the turn line ("Bold Bea · North to bid"). **Custom bot** keeps a seat on your own skill and aggressiveness choices, which now show only while a seat is custom. Your picks are remembered. Preview 17 (Solo: new deal) shows Bold Bea as partner, Careful Cora on the left and a custom bot on the right; preview 20 shows the names at the table.
- **Space steps past the email sign-in preview.** In `#/mocks`, screen 34 (Email sign-in) no longer catches Space and the arrow keys in its email field, which focused itself when the screen opened; they step through the previews again. Click into the field to type in it.
- **Bot aggressiveness.** Next to bot skill and bidding style there is now **Bot aggressiveness**: Conservative, Normal (as before), or Aggressive. Choose it in the lobby's **Play** panel for **Me and bots** (it is remembered with the rest of the solo setup and can be changed in solo Settings) or for **With other people**, where it applies to every bot and stand-in at the new table and the lobby lists it beside the bidding style ("SAYC · Rubber bridge · Aggressive bots"). Aggressive bots open light two-suiters, overcall on less, compete one more level in a fit, cash aces against suit contracts, and win second hand; Conservative bots need sounder hands to open, preempt, overcall, or double, play second hand low, and make safe opening leads. Neither passes a forcing call. Hints are unchanged. Previews 1 (Lobby) and 17 (Solo: new deal) show the new choice.

- **Open tables first, and the lobby's panels fold away.** In the online lobby, **Open tables** now comes before **Play**, and both start collapsed to their headers: Open tables shows how many tables are open in a gold badge, and Play shows the mode you last chose (Me and bots or With other people). Click a header (or use the keyboard) to open its table list or setup form, and again to close it; the chevron turns to show which are open, and **Refresh** appears once the table list is open. **New duplicate session** folds away the same way, and a small flask beside its title marks it as experimental (duplicate sessions haven't been tried in a real game yet). Preview 1 (Lobby) shows the collapsed panels, and the sign-in tour's lobby slide shows them open.
- **A tour of the table on the sign-in screen.** Under the sign-in panel's four points, a short tour now crossfades through seven screenshots of the table: hints explaining a call, declaring with dummy, the last trick laid out, Auto play, the result with the auction beside the face-up hands, a replayed deal scored in IMPs, and the lobby. Each shows for about four seconds with a caption and dots to jump between them; it pauses while you hover over or focus it, does not advance on its own when your system asks for reduced motion, and clicking a slide opens that screen's preview. Only the shown slide and the next one are loaded. `scripts/capture-sign-in-tour.mjs` retakes the screenshots from the previews.
- **Autopilot on the sign-in screen.** The sign-in panel's second point is now **Autopilot when you need it**: if a hand is dull or you're tired, switch on Auto play at any point in the bidding or the play and a bot finishes the hand for you. It replaces **Score against the field**, which hasn't been tried in a real game yet.
- **A smaller status card.** The contract, NS/EW trick counter, score, and whose-turn line in the top-right corner now sit in a tighter card with less padding, a smaller contract badge, and smaller text, so it takes up less of the table at solo and online tables. README screenshots refreshed.
- **What ContractPlay is for, on the sign-in screen.** Under the email sign-in form, a short panel now says what ContractPlay is built for, following your game over time, and what makes it different: replaying real deals and comparing your result in IMPs, scoring board sets against the field with matchpoints and the double-dummy par, keeping every finished hand on your account across devices, and practising with bots at four skill levels with hints that explain calls.
- **The auction stays on the table after the hand.** When a hand ends and every hand is face-up with its high-card points, each seat now keeps its calls in order beside its hand, so you can review the bidding alongside the cards and the score, at solo and online tables. At East and West the calls sit on their own row under the seat name, the width of the hand, so they stay clear of the result panel. Click a call there for its meaning, as during the auction.
- **Call meanings without Hints.** Clicking any call at a seat now explains what it means at solo and online tables even with Hints switched off; Hints still adds your high-card points and the suggested call or card.
- **Claimed tricks show in the trick counter.** When a hand ends on a claim, the NS/EW trick counter in the status card now adds the claimed tricks to each side, matching the result panel (for example EW 10 instead of the 8 played before the claim), at solo and online tables.
- **Everyone confirms before the next online hand, and new hands are shuffled on the table.** At an online table, when a hand ends, pressing **Deal** now says you are ready rather than dealing at once: the button reads **Ready** while others are still looking at the result, then **Waiting for East** (and so on) until every seated person who is present has confirmed, and the next hand is dealt as soon as the last one does. Bots, away players, and seats a bot is standing in for are not waited for, and if the people you were waiting on go away, **Deal** deals. The first hand at a table, and the hand after a cancelled one, still deal at once. Every newly dealt hand, solo and online, now opens with a short shuffle on the felt: the deck is riffled twice and cards are pitched to the four seats before the hands, calls, and bidding box fade in (about two seconds; skipped when the system asks for reduced motion, and not replayed when you reload or rejoin mid-hand). Online tables moved to protocol version 8. New preview 36 (Online: waiting for the next deal) shows the waiting state.
- **Bidding box reads from notrump down.** Each row of the bidding box now runs 1NT, 1♠, 1♥, 1♦, 1♣ (and so on up to 7), as on Trickster Cards, instead of clubs first. README screenshots refreshed.
- **Table corners swapped, and the last trick lies by its winner.** The game menu (☰) and full-screen button now sit in the top-left corner and the status card (contract, tricks, score, whose turn) in the top-right, at solo and online tables; the menu opens downward from the left, and the Auto play banner starts under the menu. The **Last trick** badge no longer sits under the menu: it lies on the table beside the place of the player who won the trick, as a won trick is gathered in front of its winner (beside the top or bottom card, or just outside a side seat's card), and it is hidden once the deal is over and every hand is face-up. At online tables a hand spread along the top now fits between the two corners. README screenshots refreshed.
- **Full screen at online tables and in older iPad Safari.** Online tables now have the full-screen button (four corners) beside the game menu, as solo tables already did, and the F key toggles it there too. Full screen also works in Safari versions that only offer the webkit-prefixed API (before iPadOS 16.4). iPhone Safari still has no full screen for web pages.
- **Your playing hand stays at the bottom when your bot partner declares.** When your bot partner wins the contract and you play its cards, the table now turns once dummy is down: the declaring hand you play sits at the bottom of the screen and your own hand lies across the table as dummy, just as when you declare yourself. Until the opening lead your own hand stays at the bottom. This applies in solo play against bots and at online tables with a bot partner. New preview 20 (Solo: dummy playing for a bot declarer) shows it; later solo, replay, and sign-in previews move up one.
- **Easier UI previews.** In `#/mocks`, Space steps to the next screen and Shift+Space back, alongside the arrow keys. A picker in the preview bar groups the 34 screens (lobby, seating and sign-in; bidding; card play; menus, claims and auto play; results and scoring; reviewing hands) and jumps straight to one; screen numbers are unchanged. The bar keeps a fixed width, so the ‹ and › buttons no longer move as titles change.
- **Table fixes from iPad play.** On touch screens a card no longer stays raised after a tap, so the card that slides into the tapped spot (such as an 8♦ after a K♥ lead) no longer looks suggested while Hints are off; card and bidding-box hover effects now apply only where a pointer can hover. A suggested 2♥ or 2♦ keeps its red suit on the gold highlight instead of turning black like 2♠. With every hand face-up at the end of a deal, the result panel stays between the North and South hands, with the rubber scorecard beside the last hand's points and the buttons, so North's and South's seat names and HCP badges are no longer hidden; on a short screen the panel scrolls.
- **Solo hands follow your account.** When you are signed in, every solo hand you finish on a dealt or replayed deal is saved to your account and comes back in Recent hands on any device you sign in on, even after the browser's data is gone. Solo hands already in the browser upload on its next sync. The account keeps your newest 25 solo hands and, separately, your newest 25 online hands. Hands from imported PBN files and board sets, "Play this deal again" repeats, unfinished play, and settings stay on the device; guests' solo hands stay local. Like online hands, these are personal records that never affect duplicate standings or the deal archive.
- **Fix "invalid link" when registering a second account on the same browser.** A browser that had signed out of one account still offered that account's guest identity when signing up with another email, and the server rejected the whole sign-in. The new account is now created and signed in with its own player identity; the guest identity stays with the account it belongs to.
- **One Play entry.** The lobby's **Play** panel replaces the **Solo play** button and the **New table** form. Choose **Me and bots** to deal a hand on this device at once (your seat, bot skill, bidding style, and scoring), or **With other people** to create an online table as before. If a solo hand is still being bid or played, Play resumes it as it was set up, and the panel's choices apply from the next deal; a hand left unfinished before this change stays at a manual table. Solo now remembers your opponents, seat, bot skill, and bidding style between visits and starts against bots when nothing is saved; Manual table stays in solo's settings. Solo's start screen links back with **Lobby** instead of **Play online**, and duplicate sessions keep their own bidding style.
- **Replayed deals.** Every second new hand, in solo play and at online tables outside duplicate sessions, may be a deal that someone first played at least 24 hours earlier, from a separate pool for solo and for online tables. A notice says when it was first played and that you may have played it before. When the hand ends, your result is compared with the deal's earlier results in IMPs against the average of the deal's earlier results (the Butler datum) from your side, with the original result (contract, declarer, tricks, score, date) and a note when earlier results were rescored at your vulnerability. The archive is anonymous (no names, ids or table ids), records finished hands only (online tables and solo hands against bots, never manual-table, imported, board-set or "Play this deal again" hands), and never blocks play: if no replay is available or the service cannot be reached, a fresh hand is dealt. It needs the `0003_deal_archive.sql` D1 migration applied to production. Previews 30-32 show the notice and the results.
- **Online hands remember your seat.** A finished online hand saved to Recent hands now records the seat you played, and the seat is kept when the hand syncs to your account. Hands watched without a seat and hands saved earlier have no seat.
- **Change your name in the lobby.** Signed-in players can choose **Change name** next to "Signed in as" to rename their account. The new name is used on every device, for new table names, and at a table from the next time you open or rejoin it. Previously an account kept the name it was created with: the browser's saved guest name, or "Player". On narrow screens the lobby's account buttons now wrap above the tables instead of running off the edge.
- **Open the production site on sign-in.** The bare online deployment URL now opens the account-gated lobby, so signed-out visitors see the email sign-in form instead of a previously saved solo hand. Solo play remains available from the lobby after sign-in.
- **Configure production email sign-in delivery.** The ContractPlay Worker uses the verified Resend domain `romaniuk.us` and its secret API key to send links from `signin@romaniuk.us`. Live delivery and sign-in have been verified; cross-device recovery still needs verification.
- **Require an account to browse the online lobby.** Signed-out visitors now see only the email sign-in form; open tables, table creation, recent online hands, and lobby shortcuts appear after the session is restored. Direct table links still allow guest play, and solo play remains account-free.
- **Email sign-in and account-owned online hands.** Online players can continue as guests or register/sign in with a single-use 15-minute email link and a 30-day browser session. Linking a guest preserves its seat; the same account on another device can recover that seat. Signed-in players sync their newest 25 completed online hands, including existing guest saves, for review and PBN export. History requests and table reconnects stop if another tab changes the signed-in account. Solo and online history have independent 25-hand limits; switching accounts preserves pending uploads, and Recent hands stays in newest-first order. These are personal, unverified archives and do not affect duplicate standings; solo data and settings stay local. History deletion currently removes only the browser cache, so archived hands return on sync. Delivery supports Cloudflare Email Service or Resend; production D1 and Resend are configured, with live delivery verification still pending. Sign-in does not protect the existing open `/admin` page or API; permissions and invitations remain planned.

- **Download a licensed practice set.** Recent hands includes an eight-board PBN set from Bridge Training's “Ruffing in the short hand — Level 1.” It preserves the deals, auctions, contracts, and opening leads, carries per-board source and CC0 tags, and links to the originating collection.

- **Play online duplicate sessions.** Create 2–8 tables with 4–32 shared boards, either generated or imported from a PBN file, scored by matchpoints or cross-IMPs. PBN imports send only validated deals, board numbers, dealers, and vulnerability; field rows and original play are discarded. The session coordinator releases boards in order after each table finishes, accepts safe score retries, and shows the current place and aggregate result. Passed-out boards count as zero; unfinished boards stay out of the ranking. Online tables moved to protocol version 5.

- **Import BBO LIN hand records.** The file picker accepts `.lin` files and imports their deal, board number, dealer, vulnerability, auction, and play into the existing hand-record flow. LIN records with invalid deals are reported as skipped; unsupported or illegal recorded actions are omitted from original play. A LIN record contains a table's play, not a full field traveller.
- **Pair PBN boards with USEBIO travellers.** Select a PBN and USEBIO XML file together to attach each board's scored results by board number. Player names and pair identifiers are discarded; adjusted percentage rows are shown as artificial and excluded from raw-score comparison.
- **Imported board set library.** Recent hands keeps several imported sets with saved progress, so you can resume, restart, or delete a set without selecting its file again. Export a portable JSON backup and import it on another device. The local library is capped at eight sets and 1.5 MB of serialized set data.
- **Neuberg matchpoints for incomplete PBN fields.** When boards in an imported set have different numbers of scored results, matchpoints on the shorter travellers are adjusted to the fullest board's result count and labeled Neuberg.
- **Double-dummy par for imported boards.** PBN `OptimumScore` tags are normalized to a North–South score; when absent, the browser computes dealer par with the DDS WebAssembly solver in a Web Worker. Solver failures leave hand review available. The worker dependency is Apache-2.0 licensed.
- PBN `Scoring` values with `Butler-2` now calculate the datum after excluding one highest and one lowest real traveller score; the result identifies the Butler-2 datum.
- **Polished PBN hand records and saved-hand review.** Valid deals remain playable when a recorded play is illegal, while **View original play** is withheld; skipped boards are reported for single-board imports too. Saved hands keep the seat used for field comparison, and original play opened during a saved review returns to that review and its position. PBN table diagnostics retain source line numbers through blank lines, preserve row indentation, ignore brace comments as rows, and avoid duplicate errors for inherited Dealer tags. Single-board imports reuse the parsed document, and exported hands use compact PBN tags and trick-by-trick seat columns.
- **Replay a random deal from Recent hands.** **Play this deal again** starts a fresh auction on that exact hand and keeps earlier attempts as matchpoint rows on its result, without mixing the repeat into a rubber.
- **Board sets from RealBridge and other PBN 2.1 files.** A RealBridge "full" PBN download, which lists every board once per table, now imports as one board per deal whose field is the tables' own results (from each table's Contract, Declarer, Result, and Score tags; unplayed tables are left out), with the first table's auction and play as the original play. Previously most of such a file was skipped. Import also now reads a Play section the way PBN 2.1 lays it out, one trick a line with each card in its seat's column and `-` for a card not played, instead of misreading any trick not led by the first column's player (files written in play order, as ContractPlay exports them, still import); accepts `[Vulnerable "-"]` for no one vulnerable; and ignores `%` lines such as `% PBN 2.1` and note marks such as `=1=` in the auction instead of warning about them.
- **Play a PBN board set against the field.** A PBN file with several boards, or with a `ScoreTable`, now opens from Recent hands as a board set: you play its boards one after another against bots (or from North–South at a manual table), with **Next board**, **Finish board set**, and **Leave the board set** in the menu. While a board set is in play, the status card in the top-left shows where you are under the turn, for example "Board 7 · 1 of 3", so an imported board is never mistaken for a random deal. When a board ends, the result panel compares your score with the file's field in the method its `Scoring` tag asks for: matchpoints by default, Butler IMPs for IMP or Butler, and cross-IMPs for Cross, with your percentage or IMPs shown beside the traveller. **View original play** steps through the real auction and play of that board with Previous and Next. **Back to your result**, beside Previous and Next and in the game menu, returns to the comparison; when the original play reaches its end, its result panel is headed "At the original table" and has the same button. Reviewing a saved hand likewise gains an **Exit review** button beside Previous and Next. Boards without a readable deal and dealer, or with an error in the file, are skipped, and one message says how many ("Skipped N board(s) that could not be read."). No pair names are kept from the file, only the deal and the results. A single board without a traveller still resumes where its recorded actions end. The UI previews gain "Solo: result against the field" and "Solo: viewing the original play", for 28 screens.
- **Saved hands are named after your cards.** Instead of a random two-word name such as "Bold Finesse", a newly saved hand (solo or online) is named after the hand you were dealt: each suit's letter followed by its cards from the ace down, T for ten, suits in the order spades, hearts, clubs, diamonds and joined by underscores, for example `SKT9_HKQJ32_CA2_D543`. A void shows as its letter alone. Against bots and online it is your own seat's hand; with no bots at the table it is South's. If the list already has a hand of that name, `_2`, `_3`, … is added. Hands saved earlier keep the names they had, and the oldest saves, which never had a name, are now named after South's cards. The UI preview's saved hand is renamed to match.
- **Recent hands from online play.** Finished online hands were already saved on your device, but could only be found from the solo game menu. The lobby now has a **Recent hands** button and the online game menu a **Recent hands** entry (your seat is kept, as with Back to lobby); both open the Recent hands list, where solo and online hands can be reviewed, exported to PBN, or deleted. The solo start screen also shows **Recent hands** when no hand is in progress, which previously left saved hands out of reach. Hands are kept in this browser only (the 25 most recent), and an online hand is saved only if your page was open on the table when it ended. The UI previews' Lobby and Game menu screens show the new buttons.
- **A rubber bridge scorecard like a paper pad**, in solo and online play. At the end of every hand the result now shows a cream bridge pad instead of the small score table. The two partnerships sit either side of a vertical divider ("We" and "They" against bots, the players' names online). Bonuses, overtricks, and penalties go above the line, newest highest; trick points go below it, game by game. Each won game closes with a dotted line and a small arrow pointing to the side that won it, and the **Total** row sits under a double rule. Below the pad, the last hand's points are explained line by line, for example "N–S: +120 for making 4♠ (below the line)", "N–S win game 1", and "N–S: +700 rubber bonus (2–0 in games)". When the rubber ends the card leads with the result and final score ("N–S win the rubber 2–1 · N–S by 640 points"). It then offers **Deal a new rubber**, **Seating**, **Back to lobby**, or **Leave the table** online, or **Play another rubber** or **Online tables** solo. **Close** puts the card away to look at the hands. The game menu's **Rubber score** is now **Scores** and opens the same card at any time, mid-hand included. Hands now keep their contract and score lines on the rubber, so the breakdown is available later; rubbers saved before this still show, with their hands explained as points above and below the line. The UI previews gain "Rubber won" and "Solo: rubber won", for 26 screens.
- **Online tables now score rubber bridge**, as solo play does. New tables score rubbers by default; choose "Running totals" under **Scoring** when creating a table to keep the old running totals (the lobby shows each table's scoring). At a rubber table the dealer rotates from North and vulnerability comes from games won; the hand result shows that hand's points above and below the line and the rubber scoresheet, the status card shows the rubber totals, the seating screen shows the scoresheet between hands, and **Rubber score** in the game menu opens it at any time. After a side wins the rubber, **Deal a new rubber** starts the next one. Tables created before this keep running totals. Online tables moved to protocol version 4, so an open page is asked to reload. The UI previews gain a "Rubber score" screen, for 24.
- Seats played by a bot now show a small computer with the seat letter on its screen instead of a circle, at the same size, in solo play (every seat but yours) and online (bot seats and seats a bot is playing for). The dealer, vulnerable, active, and dummy markings still apply.
- **Auto play this hand** can now be chosen during the auction as well as the card play, in solo and online play: a bot makes your calls and plays your cards until the hand ends, including a passed-out hand. The Auto play banner now starts in the top-right corner, under the menu and the last trick, instead of the top-left, where it covered the side seat's badge and dummy; it is also wider and shorter (two lines of text instead of four). Tall, narrow windows keep it just above your seat, and a spot you dragged it to is still remembered.
- Solo play now matches online tables. Its menu is the same game menu: Claim, **Take back**, and **Auto play this hand**, followed by Settings, Rubber score, Recent hands (review, export, and PBN import), and About, each opening a dialog, with **Deal a new hand** set apart at the end. The Take back and Redo buttons are gone from the table, and Redo is gone altogether. Auto play shows the same draggable "Auto play is on" banner with **Stop auto play** instead of a button beside Hints. Against bots your turn now reads "Your call", "Your play", "Play from dummy", or "Play declarer's hand", as online. The UI previews gain "Solo: settings" and "Solo: recent hands", for 23 screens.
- The UI previews at `#/mocks` now cover solo play: eight new screens (14–21) show the new-deal setup, your call against bots, declaring against bots, solo Auto play (the bots playing your cards, with **Stop auto play**), the claim picker, the table menu with the rubber so far and recent hands, the hand result with the rubber scoresheet, and reviewing a saved hand. They open the real solo app on a fixed hand, with bots, forced cards, and queued cards held still, and nothing is saved to the browser.
- Online, your hand is now grouped by suit while bidding exactly as it is during the play: the same four suit groups with the same gaps, at your seat, instead of one continuous fan along the bottom (the opening leader sees it this way too, before dummy goes down). On tall, narrow screens your hand now spans the full width with larger cards in both the bidding and the play, and the Hints switch sits above it.
- The end of a hand now shows the whole deal on the table: all 52 cards face-up at the North, East, South, and West seats, each with an HCP badge, around a centred panel with the contract, made or down, the score, and the next-deal controls. Online this replaces the seating screen's single row of hand text: the panel shows the table score with **Deal** and **Seating**, and the seating screen keeps a short summary of the last hand with **Show the hands** to go back. Solo hands lay out the deal around the existing score panel (rubber scoresheet and **Next deal**) once the last trick clears. The bidding calls are hidden at the seats on this screen. The UI preview's "Hand result" screen shows the new layout.
- Online, the Auto play banner (and the "A bot is playing for you" banner) no longer covers your cards. It now sits in the top-left corner under the status card, or just above your seat in tall, narrow windows. Drag it anywhere on the table by its ⠿ grip or its background, or focus the grip and use the arrow keys; Home or a double-click on the grip puts it back. The spot is remembered on this device.
- Added **claims**: on your turn during play, claim all the remaining tricks or a number of them. Against robots they check the claim; online every human opponent must Accept (one Reject cancels it), and robots accept only a claim an exact search proves. The claimer can withdraw, and their hand is shown to the opponents while it waits. A claimed hand is saved, reviewed ("Claimed by South (declarer): 3 of the remaining 4 tricks"), and exported to PBN. Online tables moved to protocol version 3.
- Added a **card queue**: while someone else is to play, click one of your cards (or dummy's, if you control it) to queue it. It plays half a second after your turn starts if it is still legal; click it again to unqueue.
- Seats whose cards you cannot see now show one card back per card held, during card play. The UI previews gain two screens, "Card queued" and "Claim waiting on you", for 13 in all.
- iOS and iPadOS are on hold: CI no longer runs the iOS/iPadOS simulator build. The job stays in the workflow, switched off, so it can be turned back on.
- On the online seating screen, everything in the North, South, East, and West seat cards (seat label, name, badges, the bot skill list, and the buttons) is now centered across and down the card.
- Online tables moved to protocol version 2, so a page left open from before Auto play is asked to reload ("ContractPlay was updated. Reload to keep playing.") instead of quietly missing the new menu entry.
- A card that is your only legal play (a singleton in the led suit, or your last card) is now played for you after half a second, in solo and online play, including for dummy when you declare. A card you just took back waits for you instead of being replayed. Turn this off with "Play forced cards automatically" in the deal settings; online tables follow the same choice.
- Added **Auto play**: during card play, a bot plays your cards for the rest of the deal and gives them back when it ends. In solo play it is the Auto play button beside Hints (Stop auto play takes control back). Online it is **Auto play this hand** in the game menu; the seat shows an "auto play" badge, **Stop auto play** takes the seat back early, and reconnecting does not cancel it. The UI previews gain an eleventh screen showing it.
- Suits are easier to tell apart in a hand, without making it any wider. Hands now alternate colours (♠♥♣♦), and when a suit is void the order shifts so two suits of one colour still never sit side by side (with no clubs: ♥♠♦). Cards in a suit overlap a little more so each change of suit gets a clearer gap, keeping the hand's overall width. Card corners and pips draw their suits as crisp shapes instead of font symbols: a sharply pointed spade against a three-lobed club, a broad round heart against a slim pointed diamond. Dummy and face-up hands use the same suit order.
- The top-left table status is now one compact card: the contract on the left, NS and EW columns with tricks won this hand (gold) over the running table score in online play, and whose turn it is underneath. It replaces the separate contract, trick, score, and status chips, and the score moved there from the top-right corner, which now holds only the game menu and the last trick.
- Online tables now keep their controls in a game menu, closed until you open it with the ☰ button in the top-right corner. Besides **Back to lobby** (which keeps your seat), it has: **Take back**, which undoes your last call or card, and any bot play made since, so you can choose again. It is unavailable once another person has acted after you. **Cancel this hand** (host only) abandons the hand for everyone without scoring it and returns to seating. **Leave the table** gives up your seat at any time; during a hand a bot finishes it for you, or the hand is abandoned if nobody else is seated. The UI previews gain a tenth screen showing the open menu.
- Added a UI preview mode at `#/mocks`: full-window screens (lobby, seating, the auction with and without hints, declaring with dummy, dummy playing for a bot declarer, defending with dummy on either side, and the hand result) to step through with Previous/Next or the arrow keys, without playing a hand. The screens use the real rules engine, server view, and table components, so they follow layout changes; how to use them is at the top of the README.
- In online play, your hand now sits on the bottom edge of the window, so it no longer runs into the cards played to the trick. Your seat letter and name sit on one row above its left end. A hand along the top has its name row underneath. Hands along the top or bottom stay clear of the score, Back to lobby, and Hints corners.
- Dummy is now shown by its seat badge instead of a separate DUMMY text tag: the badge turns from a circle into a rounded square inside a gold ring, in online and solo play. Screen readers announce the seat as dummy.
- The last trick is now a small "Last trick" badge showing the card that won it, instead of a permanent thumbnail of all four cards. Clicking it lays the trick out on the table; clicking again hides it.
- During an online auction, the bidding box and your hand are a size smaller, so the box no longer covers the seats above and below it.
- Clarified the online table creation limit in the lobby and documentation: 10 tables per public IP in a rolling hour, shared across users behind that IP, and deleting tables does not reset it.
- Removed automatic GitHub Pages deployments; Cloudflare is the only maintained web deployment.
- In online play, Dummy's hand is face-up at its seat for everyone after the opening lead, marked clearly as DUMMY; when the human controls a bot partner's contract, the card belonging to the seat whose turn it is remains playable in either hand.
- Online play spreads horizontal hands across most of the viewport while keeping each hand at its fixed seat; hint messages move away from a Dummy hand on the right.
- Once Dummy is face-up in online play, the felt fills the whole window again instead of leaving an empty band at the bottom that pushed your hand up into the middle of the table.
- When Dummy sits at your left or right in online play, your hand now fits in the space beside Dummy's column instead of running under it.
- A Dummy hand spread along the top or bottom of the online table no longer runs a few pixels past the window edges; its DUMMY tag sits under the hand instead of taking up room in the row.
- A hand spread along the top of the online table now starts to the right of the contract, score, and status corner instead of running under it; long status text wraps within that corner.
- When the human and bot partner win the contract, the human now controls both declaring-side hands after the opening lead, including turns where the bot is nominally Declarer.
- Online tables now transfer both declaring-side hands to a human in dummy when Declarer is a bot; the server authorizes those plays and reveals Declarer's cards only to that human after the opening lead.
- Solo play now scores rubber bridge by default. Contract points go below the line and overtricks, undertricks, slam bonuses, the doubled insult, and honors go above it; part scores carry over until a side reaches 100, a side that has won a game is vulnerable, the dealer rotates each deal, and the rubber ends with a 700 or 500 bonus when a side wins two games. The scoresheet is shown after each hand and in the table menu, survives a reload, and "Start a new rubber" resets it. "Single deals" in the new Scoring setting keeps the previous behavior with a chosen dealer and vulnerability.
- The hand result now says whether the contract made or went down, the tricks taken against the tricks needed, and the number of overtricks or undertricks, followed by the points.
- Hints can also be switched on in the deal settings before a hand starts, as well as with the Hints switch at the table during bidding and play.
- Added online tables, live at https://contractplay.niuk.workers.dev (the GitHub Pages web app is built without the online entries; desktop and iOS builds do not offer online play yet). From "Play online" on the start screen or "Online tables" in the table menu you can open a lobby, create a listed or unlisted table, share its link, and take a seat with a display name; no account is needed. Each seat can be a person or a bot at a skill level you choose, and a hand starts when all four seats are filled and at least one is a person.
- Online play is dealt and checked by the service, so you see only your own cards, dummy after the opening lead, and all hands when the hand ends. Tables keep running totals. If a player is away, another seated player can hand the seat to a bot, and the player takes it back on return; the host can hand an idle player to a bot after two minutes.
- Finished online hands are saved to the hand history for review and PBN export. Online tables have no take-back, PBN import, chat, voice, or video, and a seat is tied to the browser, so clearing browser data or changing device loses it.
- Online tables now include the same off-by-default Hints switch as solo play: high-card points and a suggested call or card with a reason, plus clickable call meanings. Hints are calculated from the player's visible cards and public play.
- Online hand results now show tricks taken against the contract target and how many were short or over. Between hands, the four seats use a compact grid with Deal directly below.
- Online table seats now keep their compass cross layout at every screen width, with North and South centered and West and East at the sides.
- Added a development-only `/admin` page to list listed and unlisted online tables and remove a table after confirmation. It is currently open without sign-in; add RBAC before public production use.
- Bots now follow a full set of SAYC and 2/1 agreements. Beyond the earlier rules they answer Jacoby 2NT, limit raises and game tries, continue after a strong 2♣ and a weak two (including the 2NT feature ask), use and answer Blackwood with the king ask, bid on after fourth suit, and never stop below game in a 2/1 game-forcing auction. SAYC and 2/1 differ where the systems do, for example after 1♠–1NT.
- Bots compete more fully. Partner's takeout double is advanced by strength (jump with 9–11, cue bid with 12+), and from Intermediate up bots double or overcall the opponents' preempts and 1NT openings, rebid as overcaller and doubler, and compete as opener and responder after interference. Advanced and Expert also balance in the pass-out seat, reopen with a double, and open light in third and fourth seat.
- Bots bid game in contested auctions when the partnership has shown the points for it. In simulated deals, hands with 27+ points stopping in a partscore fell from just under 3% to about 1%.
- Skill levels now play the cards differently. Advanced draws trumps as declarer, ruffs when void, plays third hand high, and discards from its weakest suit; Expert also cashes cards that have become winners, leads a singleton against a suit contract, and keeps winners when discarding. Against the same contracts, each level takes more tricks than the one below it.
- Hints explain more calls: answers to Jacoby 2NT, a reopening double, and responder's waiting 2NT after a strong 2♣.
- Bots read every auction from the opening bid, so passes before the opening no longer need special handling.

## 0.1.9 - 2026-11-10

- Bots no longer pass partner's forcing bids. Opener now rebids naturally over a new-suit response and over a negative double, responder bids on over a reverse or a new suit after a two-level response, and a cue-bid raise is answered. Before this, a bot passed one of these in about 3% of deals, sometimes with 20 or more points.
- Bots now compete after a pass before the opening bid. Overcalls, takeout doubles, balancing, and most follow-up bids used to work only when the opener was the dealer.
- Bots reach game more often: responder answers one of a suit with 6+ points and 1NT with 8+ points even with an awkward shape, a strong opener jumps or reverses with 19+ points, and a hand that knows the partnership has 26 points bids game. Simulated deals with 27+ points stopping in a partscore fell from about 8% to under 3%.
- The web app is live on GitHub Pages at https://irom77.github.io/ContractPlay/.

## 0.1.8 - 2026-11-10

- Added About ContractPlay to the table menu; it shows the app version.
- Recent hands now have a generated name such as "Quiet Squeeze" and show the date and time played, in place of "Hand 1", "Hand 2". Hands saved earlier get a name too.
- Added "Let bots finish this hand" to the table menu: bots make every remaining call and play for all four seats, at a manual table or against bots. "Take back control" in the menu, or Take back, returns the hand to you.
- The table is now a vibrant green felt, bright emerald at the center and deeper green at the edges, with a faint watermark of the bridge mark and the four suits at the center. Start-screen settings sit on dark panels so they stay readable.

## 0.1.7 - 2026-11-10

- Added a Hints switch (off by default, remembered on the device) in place of the Show hint button. With hints on, the auction shows your high-card points and highlights the suggested call in the bidding box with its meaning; clicking any call beside a seat explains what it shows; and card play highlights one suggested card with a one-line reason. Suggestions follow the Expert bot and the selected bidding style, and a host solver still takes precedence for card hints.
- Fixed bots occasionally choosing a call that was no longer legal (about 1 auction in 75), which left the table waiting on the bot. This happened mostly after a strong 2♣ opening with a positive response, a 2♠ Stayman answer, and a few weak-two, 2/1, Unusual 2NT, and king-ask continuations. Those rules now bid at a legal level or stop, and a bot passes if any rule ever picks an unavailable call.
- Added screenshots of bidding, card play, and hints to the README.

## 0.1.6 - 2026-11-10

- The table now fills the window and never scrolls: the header, footer, and "Auction" / "Playing as" headings are gone, and every size follows the window. Contract, NS/EW tricks, and whose turn it is sit top-left; the last trick stays in view top-right with its winner outlined; Take back / Redo and Show hint sit in the bottom corners. The hand result and a Next deal button appear at the center of the table.
- Added full-screen mode: use the button at the top-right or press F (Esc leaves it). The desktop app switches its window to full screen.
- Redesigned the playing cards with bold black and red suits, large corner indices, printed-style pip layouts, and framed court cards; pips never sit under a rank. The hand is fanned along the bottom edge, and dummy is laid out as real cards and played by clicking them while declarer's own cards stay visible.
- Each seat shows its full call history as bidding-box chips during the auction; during play, click the contract to show or hide the bidding. A red ring marks a vulnerable side and "D" marks the dealer. The table is drawn from the user's seat against bots, and from declarer's seat at a manual table.
- Auction calls now appear beside the seats that made them while the bidding controls stay compact at center; the table no longer repeats auction/play phase headings. Dummy appears at its compass seat after the opening lead and remains visible through hand completion.

## 0.1.5 - 2026-10-28

- Replaced the auction call selector with a Trickster-style bidding box: calls are arranged by level and strain, unavailable contract bids and doubles are disabled, and the auction history is aligned by seat.

## 0.1.4 - 2026-10-28

- Played cards now sit by compass seat; completed tricks remain visible for two seconds, the last trick can be reopened, and live NS/EW trick totals stay in view.
- Show hint and Take back sit beside the hand cards. Card input and bot play pause until the completed trick display clears.
- Moved completed roadmap checklist history into `TODO-archive.md` to keep the active roadmap focused.

## 0.1.3 - 2026-10-28

- During card play, the auction is tucked into a right-edge drawer that opens on hover, focus, or click; classic card faces and clear “to play” / “played” seat markers make the table easier to follow.

## 0.1.2 - 2026-10-28

- Imported deals now show the current player's 13 cards during the auction; cards remain non-interactive until play begins.
- Added a Tauri 2 host for Windows, macOS, iOS, and iPadOS, native PBN file pickers with scoped text-file access, and save-on-suspend lifecycle handling. Added a shared SVG app icon and relative web asset paths.
- Added Windows/macOS installer and iPad simulator CI workflows, GitHub Pages deployment, and draft desktop releases from version tags. Windows/macOS installers and the iPad simulator build/install/launch passed in [GitHub Actions](https://github.com/irom77/ContractPlay/actions/runs/40745554895).
- Documented local platform builds, web deployment, signing, store submission, and account/device requirements in [the platform delivery guide](docs/platform-delivery.md).
- Expert can use Blackwood after 3♥–3♠ establishes a spade fit and the Grand Slam Force after a weak-three major fit reaches game. Weak-three Blackwood skips an unproductive king ask when responder holds no kings and places 7M directly when responder holds all four.
- In a 2/1 game force after opener raises responder's minor, responder can show a three-card major fit below game with 15+ HCP; opener completes game, while 13–14 HCP fast-arrives.
- Expert can continue Blackwood after 3♣/3♦–3♥/3♠–4M confirms a major fit, asking for aces and kings before placing small or grand slam.
- Expert can investigate slam after an uncontested 3♣/3♦ opening with 19+ HCP and five-card support, using Blackwood ace and king asks.
- SAYC and 2/1 bots now invite or place game after a simple major raise, and SAYC openers accept limit raises only with game values; same-suit raises are no longer classified as jump shifts.
- Expert Blackwood over an uncontested weak three major now asks for kings after all four aces are accounted for and places grand slam only when all four kings are known.
- Expert Blackwood now continues after a direct 2/1 response, opener's natural side-major rebid, and responder's game raise; the sequence covers ace and king asks and slam placement.
- Expert does not treat a passed responder's later two-level suit response as a 2/1 game force for Blackwood.
- Intermediate, Advanced, and Expert bots cover an opponent's led honor with the cheapest higher honor when acting second hand; they retain second-hand-low when no cover applies.
- Expert 2/1 bidding now continues Blackwood after opener raises responder's minor to the three level, including the ace response, king ask, and minor-slam placement.
- After a 2/1 game-forcing response and opener's balanced 2NT rebid, responder can show a four-card side major without support for opener; opener raises a three-card fit or places 3NT.
- After a 2/1 opener repeats the major following a two-club response, responder can show a four-card side major naturally at the two level; opener finds the fit or places 3NT.

- Expert 2/1 slam tools now continue through the side-major fit route: responder can ask for aces with 4NT, ask for kings with 5NT after all aces are known, and place a grand slam only when all kings are confirmed. See [implementation plan](docs/superpowers/plans/2026-10-26-expert-two-over-one-blackwood.md).
- After an uncontested 1M–2♣–2♦ 2/1 game force, responder can show a four-card side major at the two level without three-card support for opener; opener raises a three-card fit and responder places game, or opener places 3NT without one. See [implementation plan](docs/superpowers/plans/2026-10-26-two-over-one-responder-side-major.md).
- SAYC bots now use a natural jump-shift response with a five-card suit and 19+ HCP, continue with opener's fit or natural description, and place game; 2/1 response selection remains distinct.
- SAYC openers now require 16+ HCP to reverse to 2♠ after 1♥–2♦; below that strength they repeat hearts when no eligible side suit applies.
- Expert bots can use the Grand Slam Force after a SAYC strong jump shift finds a major fit at game; with fewer than two top trump honors, they retain the Blackwood route and king ask.
- After SAYC 1M–2m, balanced openers with 18–19 HCP now rebid 2NT; responder places game in a three-card major fit or in 3NT.
- Maximum unbalanced SAYC openers after 1M–2m now jump-raise a supported responder minor, jump-shift to a four-card side suit, or jump-rebid a six-card major; responder continues to game.
- SAYC 1♠–2♥ now has natural opener rebids and responder continuations for a heart fit, a repeated spade suit, a side suit, and strong balanced notrump.

- Expert bots use Smolen after Stayman denial over 1NT to show a game-forcing 5-4 major pattern; opener raises the longer major with three-card support, and responder corrects 3NT only with a six-card major.
- After 1M–1NT–2m, responders with 13+ HCP and three-card support now raise opener's major to game; 11–12 HCP still invites at the three level.
- Expert 2/1 bots now use New Minor Forcing after 1m–1M–1NT: responder asks with the unbid minor, opener shows major support or a side major, and responder places the contract. SAYC keeps its existing Expert Checkback sequence.

Project changes are recorded here, newest first. Keep entries short and link implementation plans when useful.

- Centered the auction on the table, enlarged the cards, moved setup/import/history into a compact table menu, and displayed the current app version in the header.

- Over a weak three-level opening, responders with three to six trumps now place a preemptive raise one level above their trump length; stronger game, 3NT, and forcing-suit responses retain priority, and opener passes. See [implementation plan](docs/superpowers/plans/2026-10-27-intermediate-weak-three-preemptive-fit-raise.md).
- The client now exports completed hands as PBN and retains imported tags and comments through autosave and hand completion; PBN play import follows the trick winner when assigning the next lead.
- After an uncontested 3♥ opening, Intermediate, Advanced, and Expert responders with 16+ HCP and a six-card spade suit containing two honors can bid 3♠; after 3♠, the same agreement allows 4♥ with a six-card heart suit. Opener raises a three-card fit to game or repeats the preempt suit, then responder places the contract. See [implementation plan](docs/superpowers/plans/2026-10-26-intermediate-weak-three-major-new-suit-response.md).
- After an uncontested 3♣/3♦ opening, Intermediate, Advanced, and Expert responders with 16+ HCP and a six-card major containing two honors among ace through ten can make a natural forcing response; opener raises a three-card fit or repeats the minor, then responder places 4M. See [implementation plan](docs/superpowers/plans/2026-10-26-intermediate-weak-three-natural-major-response.md).
- Expert responders with 19+ HCP and three-card support can use direct 4NT Blackwood over an uncontested weak 3♥/3♠ opening; opener answers aces and responder places 5M or 6M. See [implementation plan](docs/superpowers/plans/2026-10-26-expert-blackwood-over-weak-three.md).
- Over partner's 3♣/3♦/3♥/3♠ preempt, Intermediate responders bid 3NT only with an eight-card AKQJ side suit, an outside ace, and stoppers in the other side suits; opener passes. See [implementation plan](docs/superpowers/plans/2026-10-26-intermediate-weak-three-notrump-response.md).
- After an uncontested partner 3♥/3♠ opening, Intermediate responders with four-card support and 15+ HCP, or 4.5+ estimated quick tricks, bid 4M; opener passes. See [implementation plan](docs/superpowers/plans/2026-10-26-intermediate-weak-three-quick-trick-game-response.md).
- Intermediate, Advanced, and Expert open 3♣/3♦/3♥/3♠ with 5–10 HCP, a seven-card suit with two honors among ace through ten, and no outside four-card major; Beginner behavior and responses to these openings are unchanged. See [implementation plan](docs/superpowers/plans/2026-10-26-intermediate-weak-three-opening.md).
- After 1M–1NT–2m, a weak responder with a doubleton in opener's major and fewer than four cards in opener's minor now prefers 2M; a five-card alternate major remains natural in both SAYC and 2/1. See [implementation plan](docs/superpowers/plans/2026-10-26-forcing-notrump-major-preference.md).
- After 1M–1NT–2m, an unbalanced responder with 11–12 HCP and five-card support now invites at 3m in both SAYC and 2/1; opener accepts in 3NT with 16+ HCP, four-card support, and stoppers in the other suits. See [implementation plan](docs/superpowers/plans/2026-10-26-forcing-notrump-minor-raise.md).
- After 1M–1NT–2m, a balanced responder with 11–12 HCP now needs stoppers in both unbid suits to invite in 2NT; with a doubleton in opener's major and a missing stopper, responder prefers 2M. See [implementation plan](docs/superpowers/plans/2026-10-26-forcing-notrump-stopper-requirement.md).
- Intermediate bots can make a balancing takeout double after a one-level opening and two passes with 10+ total points, shortness in opener's suit, and support for the unbid suits; a passed advancer can still make a natural minimum advance if opener passes. See [implementation plan](docs/superpowers/plans/2026-10-26-intermediate-balancing-double.md).
- SAYC responder continuations after 1♠–2♣ now include 2♠ preference, a balanced 2NT invitation, a six-card club rebid, or a diamond raise after opener's 2♦; after 2♥, responder can invite with a heart fit or club suit, or prefer spades. See [implementation plan](docs/superpowers/plans/2026-10-26-sayc-two-over-one-preference.md).
- After a direct 2/1 minor response, an unbalanced opener with 12+ HCP now shows a four-card fit with a three-level raise; responder places the minor game with four-card support. Balanced 18–19 HCP hands retain the 2NT rebid. See [implementation plan](docs/superpowers/plans/2026-10-26-two-over-one-minor-raise.md).
- After a direct 2/1 1M–2♦ response, opener can show four clubs with 3♣; responder shows a four-card side major, places 5♣ with four-card support, rebids six diamonds, or chooses 3NT without a fit. See [implementation plan](docs/superpowers/plans/2026-10-26-two-over-one-club-rebid.md).
- Expert opening leads against suit contracts no longer underlead an ace from the selected suit; notrump lead choices are unchanged. See [implementation plan](docs/superpowers/plans/2026-10-26-expert-suit-contract-ace-lead.md).
- Intermediate and Advanced bots now play the lowest legal card as second hand, avoiding unnecessary overtakes of an opponent's lead.
- After a SAYC major reverse to the alternate major, responder can invite with four-card support and 10+ HCP; opener accepts with three-card support and 16+ HCP. See [implementation plan](docs/superpowers/plans/2026-10-26-sayc-two-level-opener-rebid.md).
- Expert responders can use the Grand Slam Force after an accepted splinter raise with 18+ HCP and two top trump honors; opener bids 7M with two of A/K/Q in trumps, otherwise 6M. With 18+ HCP but fewer than two top trump honors, 4NT Blackwood remains available. See [implementation plan](docs/superpowers/plans/2026-10-26-expert-grand-slam-force-after-splinter.md).
- Splinter detection now matches the agreed level for the opening major, so a natural 1♠–3♥ jump is not treated as a splinter.
- Expert openers can use the Grand Slam Force after a 2/1 auction establishes a major fit and responder places game; responder bids 7M with two of A/K/Q in trumps, otherwise 6M. See [implementation plan](docs/superpowers/plans/2026-10-26-expert-grand-slam-force-two-over-one.md).
- Expert Blackwood auctions now ask for kings with 5NT after all four aces are confirmed; the bot uses the king count to choose 6M or 7M. The Jacoby Grand Slam Force remains separate. See [implementation plan](docs/superpowers/plans/2026-10-26-expert-blackwood-kings.md).
- Expert Puppet Stayman over 2NT now finds opener's four- or five-card major, with follow-ups to place a fit in game or choose notrump. A responder with a 6–4 major holding can transfer to game after opener denies a fit. See [implementation plan](docs/superpowers/plans/2026-10-26-expert-puppet-stayman.md).
- Expert responders use Texas transfers over notrump openings to place game in a six-card major while keeping opener as declarer. Over 1NT, use 8–9 HCP; over 2NT, use 0–9 HCP. See [implementation plan](docs/superpowers/plans/2026-10-26-expert-texas-transfers.md).
- Intermediate bots now use Support Doubles after a minor opening and a one-level major response: double with exactly three-card support or raise with four or more after an opponent's suit overcall. See [implementation plan](docs/superpowers/plans/2026-10-26-intermediate-support-doubles.md).
- Weak-two openings now deny an outside four-card major, protecting possible 4–4 major fits.
- Over a 1NT opening, a six-card minor with invitational values and two top honors can invite 3NT; opener accepts with a top honor and support. See [implementation plan](docs/superpowers/plans/2026-10-26-notrump-minor-invitations.md).
- After a weak-two opening, responder can show a natural five-card suit with 10–14 HCP; opener rebids the weak suit with a minimum or shows a feature with a maximum. See [implementation plan](docs/superpowers/plans/2026-10-26-weak-two-new-suit-response.md).
- After a 1NT opening, a weak hand with a six-card minor can use 2♠ to play in clubs or diamonds through opener's 3♣ relay. See [implementation plan](docs/superpowers/plans/2026-10-26-notrump-minor-signoff.md).
- Expert responders use Checkback Stayman after a minor opening, major response, and 1NT rebid to find major fits, then invite or place major game with an eight-card fit; balanced hands with stoppers can place or invite in notrump when the major fit is short or opener denies both majors.
- After a major opening and 1NT response, responders can show a five-card second major naturally after opener rebids a minor, below the direct two-level response strength. Opener invites with 3M on 16+ HCP and three-card support or returns to the opening major; responder accepts at 8+ HCP in SAYC or 10+ in 2/1.
- 2/1 bots now treat 1♥–2♠ as game-forcing when responder has 13+ HCP and five spades, and continue to game after opener shows spade support or a balanced 2NT rebid. SAYC keeps the natural one-level spade response.
- Expert bots now use Lebensohl after a natural 2♦/2♥/2♠ overcall of 1NT to show weak or invitational suits, distinguish 3NT stopper holdings, find a major through Stayman cue-bids, and start game-forcing three-level suit sequences. See [implementation plan](docs/superpowers/plans/2026-10-26-expert-lebensohl-weak-suits.md).
- Expert bots now use Reverse Drury after a third- or fourth-seat major opening: a passed responder with a limit raise starts with artificial 2♣, then both hands place or invite game based on their strength. See [implementation plan](docs/superpowers/plans/2026-10-26-expert-reverse-drury.md).
- After the Unusual 2NT overcaller shows a minimum in response to a strong cue-bid, advancer places game with 16+ HCP and three-card support or passes with 13–15 HCP.
- Added a game-invitational cue-bid after Unusual 2NT: advancer shows 13+ HCP and a fit; overcaller places game with 13+ HCP or rebids the preferred suit at level 3. See [implementation plan](docs/superpowers/plans/2026-10-26-intermediate-unusual-notrump-advance.md).
- Weak advancers with 5+ card support for a suit shown by partner's Unusual 2NT now jump to level 4 as a preemptive raise. See [implementation plan](docs/superpowers/plans/2026-10-26-intermediate-unusual-notrump-advance.md).
- After partner's Unusual 2NT overcall, balanced Intermediate advancers with 13+ HCP now place the contract in 3NT; weaker hands still prefer a shown suit. See [implementation plan](docs/superpowers/plans/2026-10-26-intermediate-unusual-notrump-advance.md).
- After an Intermediate partner's Unusual 2NT overcall, advancers now make a level-three preference for the better-supported shown suit when the next opponent passes. See [implementation plan](docs/superpowers/plans/2026-10-26-intermediate-unusual-notrump-advance.md).
- Intermediate bots now use a direct Unusual 2NT overcall over a one-level suit opening with at least five cards in each of the two lowest unbid suits. See [implementation plan](docs/superpowers/plans/2026-10-26-intermediate-unusual-notrump.md).
- Intermediate bots now use Michaels cue-bids over one-level openings and answer a partner's 2NT minor-suit ask after a major cue-bid.
- Intermediate bots now make preemptive jump overcalls in a six-card major or seven-card minor with 5–11 HCP and at least two honors.
- Added fourth-suit forcing after a one-level response and opener's suit rebid: with 10+ HCP, responder may bid the only unbid suit artificially, and opener continues by showing support, a notrump stopper, or the opening suit.
- Card-play hints now show a brief message if a host-provided solver fails; stale hint requests do not affect a replacement hand.
- After a SAYC 1M–2m sequence and opener's natural side-suit rebid, responder can show an unbid four-card major with 10+ HCP; opener raises with three-card support or continues in the original major without a fit. See [implementation plan](docs/superpowers/plans/2026-10-26-sayc-alternate-major-after-two-level-response.md).
- Corrected opener's rebid after sequences such as 1♦–1♠: a four-card heart suit now requires 16+ HCP and is shown at 2♥ as a reverse. See [implementation plan](docs/superpowers/plans/2026-10-26-opener-reverse-after-one-level-response.md).
- After an uncontested 1M–1NT response, opener now rebids 3NT with a balanced 20–21 HCP hand in both SAYC and 2/1. See [implementation plan](docs/superpowers/plans/2026-10-26-major-nt-rebid-20-21.md).
- Added the Expert Grand Slam Force after Jacoby 2NT: responder asks with 18+ HCP and two top trump honors; opener bids 7M with two of A/K/Q in trumps or 6M otherwise. See [implementation plan](docs/superpowers/plans/2026-10-26-expert-grand-slam-force.md).
- After an uncontested SAYC 1M–2m response, opener can show a natural four-card side suit or repeat the five-card major; responder can raise a four-card fit or place 3NT with balanced game values and stoppers.
- After a SAYC 1M–2m response and opener’s natural second-suit rebid, responder can invite in 2NT with balanced 10–12 HCP and stoppers, or show preference for opener’s major with 10+ HCP and two-card support.
- After a SAYC two-level response and opener’s repeated major, responder can invite with 2NT or raise with support; opener accepts a 3M invitation with 16+ HCP.
- Opener also accepts a 2NT invitation in that sequence with 3NT at 16+ HCP.
- Expert responders with 18+ HCP can ask for aces after opener accepts a splinter raise with game; opener answers and responder bids slam when at least three aces are known.
- Expert responders can also use Blackwood after a 2/1 game force establishes a major fit, with responder placing slam from the combined ace count.
- After an uncontested one-level suit response, opener can show a natural four-card lower-ranking side suit at the two level with an unbalanced 12–18 HCP hand in either bidding style.
- After a minor opening, one-level major response, and opener’s balanced 2NT rebid, responder accepts game with a balanced 8+ HCP hand in either style.
- After a SAYC 1♦–2♣ response, opener rebids five-card diamonds naturally; responder can raise with four-card support and 10+ HCP.
- After an uncontested major opening, responders with five-card support, a singleton or void, and fewer than 10 HCP can make a preemptive 4M raise.
- In SAYC, balanced 15–17 HCP responders with two-card support for opener's major can place the contract directly in 3NT when they have no four-card other major.
- In a 1♠–2♥ game force, opener now shows three-card heart support with 3♥ and responder places game in 4♥.
- After a one-level major response, openers with an unbalanced 19+ HCP hand and four-card support place game directly in the major.
- After 1♥–(1♦)–1♠, opener raises four spades by strength, rebids a six-card heart suit at 2♥/3♥ by strength, or shows a balanced hand with a diamond stopper at 1NT/2NT with 12–14/18–19 HCP.
- After 1♥–(1♦)–1♠–1NT, responders can invite with a balanced 10–12 HCP hand or five-card spade support, and place game with 13+ HCP.
- In 2/1, after responder rebids a six-card minor, opener shows three-card support for the minor game or places the contract in 3NT without support.
- After a major opening and a two-level minor overcall, responders can make a negative double with four or more cards in the unbid major and 6+ HCP.
- After a major opening and a one-level major overcall, responders can make a negative double with four or more diamonds and 6+ HCP.
- After a major opening and a one-level overcall, responders can bid an available new suit naturally at the one level with 4+ cards and 6+ HCP.
- After a major opening and 1NT response, opener places game with 19+ HCP and a six-card major when no side suit takes priority.
- After 1M–1NT–3M, responders accept the invitation at 8+ HCP in SAYC or 10+ in 2/1.
- In a direct 2/1 game force, responder chooses 3NT after opener's balanced 2NT rebid when no three-card major fit exists, even with a six-card minor.
- After responder shows a four-card side major in a direct 2/1 game force, opener raises to game with three-card support.
- Without three-card support for that side major, opener completes the game force in 3NT.
- A 2/1 continuation now stops at 4M after a major fit is agreed instead of incorrectly bidding 5M with a long responder suit.
- After 1♠–1NT–2♥, responders can invite with three-card heart support, place 4♥ with 13+ HCP, or invite/bid game in notrump with a balanced hand.
- After Jacoby 2NT and opener's shortness response, Expert can ask for aces with 4NT at 18+ HCP; opener answers with Blackwood steps and responder bids slam only when at least three aces are known.
- Expert responders can make a splinter raise after a one-level major opening with four-card support, one singleton or void, and 13+ support points; opener completes game in the major.
- After 1♥–(1♦), responders can bid 1♠ naturally with four or more spades and 6+ HCP in both SAYC and 2/1.
- After 1♠–(2♥), intermediate responders make a negative double with 4+ diamonds and 6+ HCP in both bidding styles.
- After 1NT–2♣–2♦ denies a major, responders can show a five-card major naturally at the two level, and opener raises with three-card support.
- Added an Expert bot skill with direct Gerber ace-asking over 1NT/2NT openings; its 4NT invitations remain quantitative.
- Added an Advanced bot skill: it follows Intermediate bidding and plays the top touching honor third hand when partner is winning.
- Responders now accept an opener's invitational jump raise to 3M with 10+ HCP, or pass with fewer points, in both bidding styles.
- Responders now continue after a 1♥–1NT–2♠ reverse by showing a major fit, bidding notrump with a spade stopper, or rebidding a natural minor.
- Added quantitative 4NT slam invitations after 1NT and 2NT openings when responder has a balanced hand without a major fit; notrump openers accept with maximum strength.
- Over a 2NT opening, responders can use Stayman with a four-card major, transfer with a five-card major, or bid 3NT with a balanced game hand; opener shows or denies a major fit, responder can find an alternate spade fit after a heart reply, and then places the contract.
- Strong 2♣ openings now include six-card-or-longer hands estimated at nine playing tricks below 22 HCP. Responders show a natural positive with an 8+ HCP five-card suit or balanced hand, and opener raises a supported positive major to game.
- After a waiting 2♦ response to strong 2♣, responders use Stayman or transfers after a balanced 2NT rebid, raise opener's natural suit rebid with support, place 3NT with balanced values and a stopper, or pass a weak hand without a fit.
- Extended the 2/1 game force after 1♠–2♣: opener can show four diamonds at 2♦ with 12–17 HCP, and responder can raise the suit to game with four-card support.
- Added the Jacoby 2NT game-forcing major raise in both SAYC and 2/1: responder shows 13+ HCP and four-card support; opener shows a singleton or void, or bids game without shortness.
- Added SAYC Stayman and Jacoby transfers over an uncontested 1NT opening, including opener's major response, transfer acceptance, game/invitation placement, and finding spades after a heart reply.
- SAYC and 2/1 bots now open balanced 20–21 HCP hands with 2NT and strong 22+ HCP hands with 2♣; after a waiting 2♦ response, opener rebids 2NT with 22–24 or 3NT with 25–27 balanced.
- Intermediate bots now open a natural weak two in a six-card major or diamond suit with 5–11 HCP and at least two honors among ace through ten.
- Over a weak two, Intermediate responders use forcing 2NT with game interest; opener shows a 5–8 HCP minimum, or with 9–11 shows an outside ace/king or bids 3NT without one.
- Weak-two responders can also raise to 3M/4M with trump support or bid 3NT directly with a balanced game hand and no major fit.
- Intermediate bots now use support points for partner’s overcalls: 6–10 points for a simple raise and 11+ points for a cue-bid raise.
- After partner’s strong-raise cue-bid, intermediate overcallers repeat their suit with a minimum, show a three-card side suit with 11+ HCP, or bid game with 15+ HCP.
- After a simple raise of an intermediate overcall, overcallers invite game with 11–14 HCP after a one-level overcall and bid game with 15+ HCP.
- Intermediate takeout doublers now pass minimum major advances, raise with 16–18 support points, jump-raise with 19+ support points, and accept game over a jump advance with 15+ support points.
- After advancer's strong cuebid of opener's suit, intermediate takeout doublers now name their longest available major, or longest available minor when no major is held.
- After opener's partner raises over a takeout double, intermediate advancers compete in a natural four-card suit with 6–8 support points, jump with 9–11, or cue-bid the raised suit with 12+.
- Intermediate bots now make a natural 1NT overcall with a balanced 15–18 HCP hand and a stopper in opener's suit.
- After a partner's natural 1NT overcall, responders with 8+ HCP and a four-card major can use 2♣ Stayman; the overcaller shows a four-card major or denies one with 2♦.
- After the Stayman reply, responders can invite in a shown major with 8–9 HCP, place major-suit game with 10+ HCP and support, or invite/bid game in notrump when there is no fit.
- After a 1NT overcaller shows hearts, responders with four spades and no heart fit can show spades; the overcaller raises a spade fit or bids notrump without one.
- Responders can also show a natural five-card suit at the two level with 6+ HCP, or a six-card club suit at 3♣ because 2♣ is Stayman.
- After a partner's 1NT overcall, responders without a four-card major can invite in 2NT with a balanced 8–9 HCP hand or bid 3NT with a balanced 10+ HCP hand.
- Intermediate bots now advance partner's takeout double with minimum or jump suit bids, natural notrump with a stopper, or a strong cuebid.
- Intermediate bots now make natural takeout doubles of one-level suit openings with opening values, shortness, and support for the unbid suits.
- Intermediate bots can advance partner's overcall in a natural five-card suit, requiring 6+ HCP for a one-level bid and 11+ HCP at the two level.
- Intermediate bots now advance partner's one-level overcall with natural 1NT on a balanced 8–11 HCP hand with a stopper in opener's suit.
- Intermediate bots now make simple raises with 6–10 support points and cue-bid strong raises with 11+ support points after partner's overcall.
- Intermediate bots now make natural direct overcalls after an opponent's one-level suit opening, showing a five-card suit and 8+ HCP at the one level or 10+ HCP at the two level.
- Added a simple competitive raise to 3M with 3+ card support and 6–9 HCP after a two-level overcall, in SAYC and 2/1.
- After 1m–1NT, opener now rebids a six-card minor with 12–17 HCP in both SAYC and 2/1.
- Added a natural two-level new-suit response with 5+ cards and 10+ HCP after a major opening and one-level overcall, in both SAYC and 2/1.
- Extended natural competitive notrump responses to minor openings in both SAYC and 2/1, using 1NT with balanced 6–9 HCP after a double or one-level overcall and 2NT with balanced 10–12 HCP after a two-level overcall with a stopper.
- Added a simple 2m competitive raise with five-card support and 6–9 HCP after an opponent's one-level overcall, for both SAYC and 2/1.
- Added negative doubles after a minor opening and one-level major overcall, showing 4+ cards in the unbid major and 6+ HCP; direct 1♠ responses over 1♥ now require five cards.
- Added natural one-level major responses after a minor opening and one-level minor overcall when the suit is available and responder has 4+ cards and 6+ HCP.
- Added natural one-level suit responses after a minor opening is doubled, with 4+ cards and 6+ HCP.
- Added a game-forcing cue-bid raise after a minor opening and one-level overcall, with three-card support and 10+ HCP.
- Added a strong raise cue-bid after a major opening and one- or two-level overcall, with three-card support and 10+ HCP.
- Added the 2NT limit raise or better after a takeout double in both styles, with four-card major or five-card minor support; opener shows a minimum at 3M and a maximum at game.
- Extended the simple major raise to takeout doubles: responder raises to 2M with three-card support and 6–9 HCP in both configured styles.
- Extended natural competitive responses to SAYC: after a double or one-level overcall, responder can bid 1NT with balanced 6–9 HCP (and a stopper over an overcall); after a two-level overcall, responder can bid 2NT with balanced 10–12 HCP and a stopper. A 6–9 HCP three-card major raise is also available after a one-level overcall.
- Improved intermediate opening leads: after honoring a touching sequence, the bot leads fourth-highest from its longest suit when that suit has at least four cards.
- Added 10–12 HCP responder invitations after 1M–1NT–2M: raise with three-card support or invite with 2NT on a balanced hand.
- Added a natural 2NT rebid with balanced 18–19 HCP after an uncontested direct 2/1 response.
- Added a strength-showing redouble with 10+ HCP after an opponent doubles partner's one-level suit opening.
- Added a 2/1 game-forcing continuation that shows a four-card side major when responder lacks support for opener's major.
- Completed the responder's game continuation after a balanced 2NT rebid in a direct 2/1 sequence.
- Added a six-card 2/1 response-suit rebid after opener repeats the major.
- Added a natural 2NT opener rebid with a balanced 18–19 HCP hand after 1m–1NT; responder accepts with 8+ HCP.
- Added a simple 2M raise with 6–9 HCP and three-card support after a one-level overcall in 2/1 style.

- Allow a direct 2/1 game-forcing response with three-card support for opener's major.

- Added the SAYC 3M invitational jump rebid with a six-card major and 16–18 HCP after 1M–1NT when no side suit takes priority.
- Added a natural SAYC 2M rebid after 1M–1NT with 12–15 HCP and no side suit to show.
- Added a natural, nonforcing 2NT response after a two-level overcall of a 2/1 major opening, with balanced 10–12 HCP and a stopper in the overcalled suit.
- Added natural, nonforcing 1NT responses after an opponent's double or one-level overcall in 2/1, requiring a balanced 6–9 HCP hand and a stopper over an overcall.
- Added 2/1 forcing 1NT responses and continuations, including passed-hand exceptions; responder can invite in notrump, show a three-card limit raise, or rebid a five-card heart suit below direct 2/1 strength.
- Corrected the SVG wordmark and app header mark to use ContractPlay branding.
- Rebranded the app and workspace packages as ContractPlay; existing `bridgelab.solo` saves migrate to the new storage key.
- Added a responder game acceptance: 3NT with 6+ HCP after 1M–1NT–2NT.
- Added an invitational 3M responder rebid with a five-card major and 10–12 HCP after opener's uncontested 1NT rebid.
- Added a solo setup choice for Beginner or Intermediate bot skill; the initial Intermediate skill reused Beginner bidding.
- Added the 1♥–1NT–2♠ opener reverse with 16+ HCP and four spades, after checking for an available lower side suit.
- Added an initial intermediate bot skill that conserves high cards when partner is winning and takes a trick with the cheapest winning card when an opponent is ahead. Its bidding still uses beginner rules.
- Added an intermediate opening lead that selects the top honor from a touching honor sequence.
- Added a natural four-card side-major rebid by opener after a direct 2/1 response with 12–17 HCP.
- Added responder's game raise of opener's shown side major with four-card support in a direct 2/1 game force.
- Added a natural 2♦ opener rebid after 1♥–2♣ with four diamonds and 12–17 HCP, unless a four-card spade suit is available.
- Added the natural 1♦–1♠–2♣ opener continuation with at least five diamonds, four clubs, and 12–17 HCP.
- Added an invitational opener jump raise to 3M with four-card support and 16–18 HCP after an uncontested one-level major response.
- Added balanced responder continuations after an uncontested opener 1NT rebid: 2NT with 10–12 HCP and 3NT with 13+ HCP.
- Added a natural 2M signoff after an uncontested 1NT rebid when responder has a five-card major and no more than 9 HCP.
- Added a natural lower side-suit rebid after an uncontested 1M–1NT response when opener has 12–17 HCP, five cards in the major, and four cards in the side suit.
- Added a natural 2M rebid after 1M–1NT when opener has 12–17 HCP, six cards in the major, and no lower four-card side suit to show.
- Added a balanced 2NT opener rebid with 18–19 HCP after an uncontested 1M–1NT auction.
- Added a 1NT response with a balanced 6–9 HCP hand after a major opening when responder lacks three-card support.
- Added a 1NT response with a balanced 6–9 HCP hand after a minor opening when responder lacks five-card support.
- Added natural one-level opener rebids in a separate four-card higher suit after an uncontested one-level response.
- Added an uncontested opener raise of responder's major with four-card support and 12–15 HCP.
- Added balanced opener rebids after a one-level new-suit response: 12–14 HCP in 1NT and 18–19 HCP in 2NT.
- Distinguished limited SAYC and 2/1 two-level responses: SAYC keeps the 10+ HCP response, while a 2/1 response after a major opening requires 13+ HCP and continues to game.
- Added a balanced 12–14 HCP 1NT rebid after a minor opening and partner's one-level suit response.
- Added a simple opener rebid of the original suit with six or more cards after an uncontested one-level new-suit response.
- Expanded uncontested minor-opening responses with five-card invitational raises and balanced 2NT/3NT ranges.
- Added limited uncontested two-level new-suit responses with four-card length and 10+ high-card points when no higher one-level suit is available.
- Added a limited uncontested raise after a minor opening with five-card support and 6–9 high-card points.
- Added one-level new-suit responses with four-card length and six high-card points after an uncontested partner opening.
- Added basic uncontested major raises after partner opens hearts or spades, scaled by responder high-card points and support.
- Added basic balanced 1NT responses after an uncontested partner opening, with the bot given its seat to identify partnership.
- Refined beginner opening bids to prefer five-card majors and use a minor when no major qualifies.
- Added advisory card-play hints that highlight legal cards, or optional solver recommendations when a host provides a solver.
- Added a platform-neutral beginner bot package with deterministic opening/pass bidding and legal card play, plus an optional solo table mode with automated opponents.
- Added local dealer/vulnerability setup and PBN deal import to the client.
- Added versioned browser autosave/resume, recent completed hands, JSON export/delete, and move-by-move review with take-back and redo.
- Verified the table and card hand at phone, tablet, and desktop widths without horizontal overflow.

## 2026-10-25

- Added a responsive React bridge table with reducer-backed auction, card play, rule feedback, trick progression, and hand results.
- Added the pnpm lockfile, focused core and PBN tests, and a separate `@contractplay/pbn` package; corrected redoubled undertrick penalties.
- Added the pnpm workspace foundation, shared strict TypeScript settings, core build/typecheck scripts, and CI workflow.
- Added immutable auction and card-play transitions, contract/declarer resolution, trick progression, and history reconstruction APIs in `packages/core`.
- Added full-deal validation and duplicate contract scoring, including vulnerability, doubles/redoubles, overtricks, undertricks, game, and slam bonuses; completed hands now include their score.
- Added PBN parsing and serialization for multi-board records, deals, auctions, card play, comments, preserved tags, and board-level diagnostics.
- Added the MIT license.
- Added the initial `packages/core` TypeScript scaffold for cards, dealing, play legality, action history, bot/hint interfaces, and basic PBN metadata utilities.
- Added the ContractPlay app roadmap and the initial project documentation and agent guidance.
- Corrected the SAYC direct 3NT response to a major opening to use the ACBL's 16–18 HCP range.

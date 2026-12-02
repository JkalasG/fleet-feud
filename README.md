# Fleet Feud

**Pick a side. Sink the other.**

Fleet Feud is a daily game for Reddit. Every day the community gets a light, silly question
("Pineapple on pizza?"). Each redditor picks a side and becomes a ship in that fleet. The two
fleets fight over the sea until midnight UTC, and the side that sinks the larger share of the
enemy fleet wins.

Built with [Devvit Web](https://developers.reddit.com/) for the Reddit Daily Games Hackathon 2026.

## How to play

1. **Pick a side.** Your ship joins that fleet. You can't switch today.
2. **Shoot.** You get one shot every hour at the enemy sea. Tap a square, then press fire.
3. **Sunk? Become a spy.** Every hour, scan an area of the enemy sea to reveal their ships to your team.
4. **Spotted? Move.** If an enemy spy reveals you, you get a warning and can move your ship once a day.
5. **Win.** The side with the highest percentage of the enemy fleet sunk at midnight UTC wins.
   If one side sinks an enemy fleet of at least 10 ships completely, the battle ends at once.

### Rules worth knowing

- **Underdog bonus.** The side with fewer ships gets a larger shot area, so late joiners can still turn a battle around.
- **Fog of war.** Enemy positions never leave the server. You only see what your team has hit or revealed.
- **Progression.** You earn XP for playing, sinking ships, scanning, surviving, winning and daily streaks.
  Ranks (Deckhand to Admiral) unlock new colors, sails, hulls and flags for your persistent ship.
- **Community questions.** The best `A vs B` comment on today's post can become tomorrow's question.
- **English and Spanish.** The interface is in English by default; switch with the `ES`/`EN` button.

## Reddit features used

- **Devvit Web** (Hono server + Vite client), with a lightweight splash screen in the feed and a full game in expanded mode.
- **Redis** for battles, ships, shots, scans, cooldowns and leaderboards.
- **Scheduler** for the daily cycle (00:00 UTC) and an hourly job that recalculates the underdog bonus.
- **Posts and comments**: a new battle post every day, an automatic results comment, and a suggested comment to share your result.
- **User flair**: your side (`▲` or `●`) shows next to your name.
- **Moderator menu actions and forms**: create today's post, replace the question, rename a ship, ban or readmit a user, add questions to the rotation.

## Tech

- TypeScript, Node 24, Hono, Vite
- Three.js for the 3D sea (instanced meshes, no shadows, on-demand rendering) with an automatic 2D canvas fallback
- Authoritative server: all rules (cooldowns, bonus, victory, XP) run on the server and are covered by unit tests

## Development

```bash
npm install
npm run dev          # playtest on Reddit (devvit playtest)
npm run test:types   # type check
npm run lint
npm run test:unit    # rules, daily cycle, moderation, a full simulated day
```

### Local preview (no Reddit needed)

```bash
npx vite --config preview/vite.config.js
# then open http://localhost:5199/preview/index.html?mode=3d&view=enemy&lang=en
```

`mode` is `2d` or `3d`, `view` is `enemy`, `mine` or `poll`, and `lang` is `en` or `es`.
The preview uses a simulated server, so the numbers on screen are fixed.

### Testing mode

While testing, `TEST_MODE` in `src/server/core/devvit.ts` removes the hourly shot and spy limits,
removes the daily move limit, and adds ghost ships (fake players) to each new battle. A moderator menu item,
**Add ghost ships (testing)**, adds them to the open battle. **Set `TEST_MODE` to `false` before publishing.**

## License

BSD-3-Clause

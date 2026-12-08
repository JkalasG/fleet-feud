[![Fleet Feud: pick a side, sink the other. Click to watch the video](https://raw.githubusercontent.com/JkalasG/fleet-feud/main/docs/readme/banner.jpg)](https://youtu.be/hI7N2qQuqZk)

# Fleet Feud

### Your community's silliest argument, settled with cannons.

**[▶️ Watch the 1-minute video](https://youtu.be/hI7N2qQuqZk)** · **[⚓ Play it on Reddit](https://www.reddit.com/r/fleet_feud_dev)** · **[💻 Source code](https://github.com/JkalasG/fleet-feud)**

---

**Pineapple on pizza?** You could argue in the comments. Or you could load a cannon.

Fleet Feud turns one light question a day into a naval war inside Reddit. Pick your answer and you become a ship in that fleet. Your side shares one sea, the other side hides in theirs, and every shot counts until midnight UTC. Tomorrow there is a new question, a new map and a new grudge.

- 🎯 **One tap to join.** Pick a side and you are in the battle.
- ⏱️ **Plays in short visits.** Fire your shots, leave, come back when more are loaded.
- 🕵️ **Nobody sits out.** Sunk ships come back as spies.
- ⚖️ **Underdogs can win.** The smaller fleet hits wider.

## ⚡ Try it in 60 seconds

No waiting for other players: open a post, tap **Pick a side**, then **Quick mode: 30 vs 30, no waiting**.

![Quick mode: open fire, dodge and explore the maps](https://raw.githubusercontent.com/JkalasG/fleet-feud/main/docs/readme/tour.jpg)

- **Open fire:** unlimited shots against bot crews.
- **Dodge:** the ghosts shoot back. Move and they lose you.
- **Explore:** it starts among volcanoes, and every map is open.

Quick mode gives no XP and never touches the daily battle. Tap **Normal** to join the real one. It also works on posts from past days.

## 🏴‍☠️ How to play

![Steps 1 to 3: the daily question, picking a side, firing](https://raw.githubusercontent.com/JkalasG/fleet-feud/main/docs/readme/how-to-play-1.jpg)

**1. A question lands in your feed.** Every day brings a new “A or B” question with its own artwork. The post already shows how both fleets are doing.

**2. Pick your side.** Your ship drops onto a random square of your team's sea. No switching until tomorrow, so choose with your heart.

**3. Aim, time it, FIRE.** Tap an enemy square and press **Fire**. The thermometer on the left stops where it is, and that number is your damage, from 1 to 5. The 5 is the thinnest band. Ships have **15 HP**. You hold up to **3 shots** and a new one loads every **20 minutes**.

![Steps 4 and 5: moving your ship and spying](https://raw.githubusercontent.com/JkalasG/fleet-feud/main/docs/readme/how-to-play-2.jpg)

**4. Dodge.** Once a day you can **move your ship**. Your damage stays, but everything the enemy knew about your old spot is now useless. If an enemy spy finds you, the game warns you.

**5. Sunk? Haunt them.** You come back as a **spy**. Once an hour, scan the enemy sea and light up their ships for your whole team. If one of your finds goes down, you get the credit.

### 🏆 Winning

At midnight UTC, the side that sank the **larger percentage** of the enemy fleet wins. Percentages mean a small crew can beat a crowd.

## 🔥 Come back tomorrow

![Results card, leaderboard and shipyard](https://raw.githubusercontent.com/JkalasG/fleet-feud/main/docs/readme/come-back.jpg)

- **Earn your rank:** XP, promotions and streaks.
- **Claim the glory:** gunners, spies and survivors. Who is today's Admiral?
- **Build your ship:** name it, paint it, fly your flag.

Every day in a row adds **20% more XP**, up to double. Your first hit already unlocks a new map.

## 💬 Made for Reddit

- **The community writes the game.** Comment `A vs B` on today's post. With 3 upvotes it can become tomorrow's question. There are also 100 built in.
- **The comments are the war room.** Squares are named like chess (`F7`), so teams can call targets.
- **Brag in public.** One tap posts your result, and each battle closes with a results comment.
- **Wear your colors.** User flair shows your side (`▲` or `●`), and your Snoovatar appears on the leaderboard.
- **Moderator tools** to create the day's post, replace a question, rename a ship, ban a player or add questions.

## 📜 Full rules

### Damage, shots and ships

- The thermometer runs 1-2-3-4-5-4-3-2-1. Low bands are wide and the 5 is the narrowest.
- You start with 3 shots. A new one charges every 20 minutes, and you can't store more than 3.
- You can join at any time of the day.
- You can move to any free square of your sea that has not been shot. Sunk ships can't move.
- Each sea is 15×15 for up to 15 ships and grows with the fleet, up to 64×64.
- Six computer-controlled ghost ships join each side every day and fire once an hour, so there is always something to shoot at.

### How the day is decided

- The larger percentage of the enemy fleet sunk wins.
- On a tie, the side that reached that percentage first wins.
- If nobody sank anything, it is a draw.
- Sinking all of an enemy fleet of 10 or more ships ends the battle at once.

### Underdog bonus

The side with fewer ships covers more squares with each shot and each scan.

- **Evenly matched** (bigger fleet under 1.5 times yours): 1 square per shot, 9 per scan.
- **1.5 times or more:** 3 per shot, 13 per scan.
- **2.5 times or more:** 5 per shot, 16 per scan.
- **4 times or more:** 9 per shot, 25 per scan.
- **7 times or more:** 13 per shot, 29 per scan.

### XP, ranks and unlocks

XP is awarded when the battle ends: playing (10), sinking a ship (50), a sinking from your scan (25), surviving (30) and winning (20). Streaks multiply it, up to double.

- **1 Deckhand** (0 XP): blue and red, plus the map of the day.
- **2 Sailor** (50 XP): green, striped sail, Archipelago map (also unlocked by your first hit).
- **3 Boatswain** (300 XP): yellow and teal, Canyon map.
- **4 Captain** (600 XP): purple, frigate hull, Atoll map.
- **5 Commodore** (1000 XP): orange, skull flag, Shipwreck graveyard map.
- **6 Admiral** (1600 XP): gold, Lava and ruins map.

### Controls

- **Tap a square:** aim a shot or a scan, or choose where to move.
- **`+` `−` and target:** zoom and recenter the sea.
- **`2D` / `3D`:** switch between the flat board and the 3D sea.
- **Map:** choose among your unlocked maps (3D).
- **Lightning:** open Quick mode.
- **Trophy:** leaderboard.
- **`i`:** in-game help.
- **`ES` / `EN`:** switch language (English by default).

## 🛠️ Under the hood

- Devvit Web: custom posts, scheduler and Redis
- TypeScript, Node, Hono, Vite
- [Three.js](https://threejs.org/) (MIT) for the 3D sea, with an automatic 2D canvas fallback
- Icons from [Lucide](https://lucide.dev) (ISC)
- Ships, maps and post illustrations are built in code, with no external models
- Enemy ship positions stay on the server during the daily battle

**Install it on your subreddit:** installing the app creates the first battle post, and a new one is published every day.

## Development

```bash
npm install
npm run dev          # playtest on Reddit (devvit playtest)
npm run test:types   # type check
npm run lint
npm run test:unit
```

Local preview with a simulated server, no Reddit needed:

```bash
npx vite --config preview/vite.config.js
# then open http://localhost:5199/preview/index.html?mode=3d&view=enemy&lang=en
```

*Screenshots were taken in the local preview, with sample names and scores.*

## License

BSD-3-Clause

# About

This module reads osu!droid replay files (`.odr`).

# Features

`ReplayDecoder` reads every replay version that osu!droid has written, from 0 to 9, as the game's `Replay.load()` does: the score's statistics and mods, every cursor's movements, and the result of every hit object.

osu!droid writes replays with Java serialization. This module reads them without a Java deserialization library, so it also runs in browsers.

# Installation

```
npm i @rian8337/osu-droid-replay
```

or

```
yarn add @rian8337/osu-droid-replay
```

# Usage

```js
import { readFile } from "fs/promises";
import { ReplayDecoder } from "@rian8337/osu-droid-replay";

const data = new ReplayDecoder().decode(await readFile("replay.odr"));

console.log(data.replayVersion, data.hash);

if (data.isReplayV3()) {
    console.log(data.playerName, data.score, data.convertedMods.toString());
}
```

Replays before version 3 record neither their mods nor their hit statistics. To fill those in, pass the beatmap (for the 300k and 100k counts) and the mods (to undo Hard Rock's flip of version 1 cursor positions):

```js
const data = new ReplayDecoder().decode(file, { beatmap, mods });
```

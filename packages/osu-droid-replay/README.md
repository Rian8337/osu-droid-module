# About

This module reads osu!droid replay files.

# Features

The replay decoder is not available yet. This module currently contains the Java object stream reader that it is built on, which reads the [Java Object Serialization Stream Protocol](https://docs.oracle.com/en/java/javase/21/docs/specs/serialization/protocol.html) that osu!droid writes replays in, without depending on a Java deserialization library, so it also runs in browsers.

# Installation

```
npm i @rian8337/osu-droid-replay
```

or

```
yarn add @rian8337/osu-droid-replay
```

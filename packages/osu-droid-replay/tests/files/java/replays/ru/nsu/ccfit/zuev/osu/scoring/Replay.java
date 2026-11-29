package ru.nsu.ccfit.zuev.osu.scoring;

import java.io.Serializable;

/**
 * Stands in for osu!droid's `Replay`, so that `ReplayVersion` is serialized with the game's class name and
 * `serialVersionUID`.
 */
public class Replay {
    public static class ReplayVersion implements Serializable {
        private static final long serialVersionUID = 4643121693566795335L;

        public int version;

        public ReplayVersion(int version) {
            this.version = version;
        }
    }
}

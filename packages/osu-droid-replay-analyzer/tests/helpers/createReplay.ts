import {
    Accuracy,
    Beatmap,
    Circle,
    DroidPlayableBeatmap,
    HitResult,
    ModMap,
    ObjectTypes,
    PathType,
    Slider,
    SliderPath,
    TimingControlPoint,
    Vector2,
} from "@rian8337/osu-base";
import {
    CursorData,
    MovementType,
    ReplayV3Data,
    ReplayVersions,
} from "@rian8337/osu-droid-replay";

/**
 * A touch in a created replay.
 */
export interface ReplayTouch {
    /**
     * The index of the cursor that made the touch.
     */
    readonly cursor: number;

    /**
     * The movements of the touch. The first one is its down event.
     */
    readonly path: readonly (readonly [time: number, x: number, y: number])[];

    /**
     * The time at which the touch was released. If omitted, it was never released.
     */
    readonly up?: number;
}

/**
 * Options for creating a replay.
 */
export interface CreateReplayOptions {
    /**
     * The position of every object, before mods are applied.
     */
    readonly positions: readonly Vector2[];

    /**
     * The touches in the replay. The touches of a cursor must be in order of time.
     */
    readonly touches: readonly ReplayTouch[];

    /**
     * The time between two objects, in milliseconds. Defaults to 200.
     */
    readonly interval?: number;

    /**
     * The mods of the replay.
     */
    readonly mods?: ModMap;

    /**
     * The version of the replay. Defaults to the latest one.
     */
    readonly replayVersion?: number;

    /**
     * The indices of the objects that were missed.
     */
    readonly misses?: readonly number[];

    /**
     * The indices of the objects that are sliders. Other objects are circles.
     */
    readonly sliders?: readonly number[];

    /**
     * The hit offset of objects by their index, in milliseconds. Defaults to 0.
     */
    readonly offsets?: Readonly<Record<number, number>>;
}

/**
 * The time at which the first object of a created replay starts, in milliseconds.
 */
export const firstObjectTime = 1000;

/**
 * Creates a beatmap and a replay of it from touches.
 */
export function createReplay(options: CreateReplayOptions): {
    beatmap: DroidPlayableBeatmap;
    data: ReplayV3Data;
} {
    const { positions, touches, interval = 200 } = options;
    const mods = options.mods ?? new ModMap();

    const beatmap = new Beatmap();

    beatmap.controlPoints.timing.add(
        new TimingControlPoint({ time: 0, msPerBeat: 500, timeSignature: 4 }),
    );

    for (const [i, position] of positions.entries()) {
        const startTime = firstObjectTime + i * interval;

        beatmap.hitObjects.add(
            options.sliders?.includes(i)
                ? new Slider({
                      startTime,
                      position,
                      type: ObjectTypes.Slider,
                      repeatCount: 0,
                      nodeSamples: [],
                      path: new SliderPath({
                          pathType: PathType.Linear,
                          controlPoints: [new Vector2(0), new Vector2(100, 0)],
                          expectedDistance: 100,
                      }),
                      tickDistanceMultiplier: 1,
                  })
                : new Circle({ startTime, position }),
        );
    }

    const cursorCount = Math.max(0, ...touches.map((t) => t.cursor + 1));

    return {
        beatmap: beatmap.createDroidPlayableBeatmap(mods),
        data: new ReplayV3Data({
            accuracy: new Accuracy({ n300: positions.length }),
            convertedMods: mods,
            cursorMovement: Array.from({ length: cursorCount }, (_, i) =>
                createCursor(touches.filter((t) => t.cursor === i)),
            ),
            fileName: "",
            folderName: "",
            hash: "",
            hit100k: 0,
            hit300k: 0,
            hitObjectData: positions.map((_, i) => {
                const isMiss = options.misses?.includes(i) ?? false;

                return {
                    accuracy: isMiss ? 10000 : (options.offsets?.[i] ?? 0),
                    result: isMiss ? HitResult.Miss : HitResult.Great,
                    tickset: [],
                };
            }),
            isFullCombo: true,
            maxCombo: positions.length,
            playerName: "",
            rank: "S",
            replayVersion: options.replayVersion ?? ReplayVersions.latest,
            score: 0,
            time: new Date(0),
        }),
    };
}

function createCursor(touches: readonly ReplayTouch[]): CursorData {
    const time: number[] = [];
    const x: number[] = [];
    const y: number[] = [];
    const id: MovementType[] = [];

    for (const touch of touches) {
        for (const [i, movement] of touch.path.entries()) {
            time.push(movement[0]);
            x.push(movement[1]);
            y.push(movement[2]);
            id.push(i === 0 ? MovementType.Down : MovementType.Move);
        }

        if (touch.up !== undefined) {
            // The game does not record the position of an up event.
            time.push(touch.up);
            x.push(-1);
            y.push(-1);
            id.push(MovementType.Up);
        }
    }

    return new CursorData({ size: time.length, time, x, y, id });
}

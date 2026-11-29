import java.io.FileOutputStream;
import java.io.IOException;
import java.io.ObjectOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.EnumSet;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import ru.nsu.ccfit.zuev.osu.game.mods.GameMod;
import ru.nsu.ccfit.zuev.osu.scoring.Replay.ReplayVersion;

/**
 * Writes a replay of each version from 0 to 9, in the format that osu!droid's `Replay.load()` reads, as the game did:
 * a zip whose `data` entry is a Java object stream.
 *
 * To regenerate them (Java 11 or newer), from the package folder:
 *
 *   javac -d /tmp/write-replays $(find tests/files/java/replays -name "*.java")
 *   java -cp /tmp/write-replays WriteReplays tests/files/replays
 *
 * The expected values in `ReplayDecoder.test.ts` mirror what this program writes, so change both together.
 */
public class WriteReplays {
    interface Writer {
        void write(ObjectOutputStream out) throws IOException;
    }

    static void write(Path folder, String name, Writer writer) throws IOException {
        try (var zip = new ZipOutputStream(new FileOutputStream(folder.resolve(name).toFile()))) {
            zip.putNextEntry(new ZipEntry("data"));

            var out = new ObjectOutputStream(zip);
            writer.write(out);
            out.flush();

            zip.closeEntry();
        }
    }

    /**
     * Writes a replay of a version, as the game did.
     *
     * @param mods The mods: an `EnumSet<GameMod>` before version 7, a JSON string from it.
     * @param extraModString The extra mod string, from version 4 to 6.
     */
    static void writeReplay(ObjectOutputStream out, int version, Object mods, String extraModString)
            throws IOException {
        if (version >= 1) {
            out.writeObject(new ReplayVersion(version));
        }

        out.writeObject("12345 Artist - Title");
        out.writeObject("Artist - Title (Mapper) [Diff]");
        out.writeObject("0123456789abcdef0123456789abcdef");

        if (version >= 3) {
            out.writeLong(1700000000000L);

            // 300k, 300, 100k, 100, 50, misses.
            out.writeInt(10);
            out.writeInt(20);
            out.writeInt(3);
            out.writeInt(4);
            out.writeInt(5);
            out.writeInt(6);

            if (version >= 9) {
                out.writeLong(5000000000L);
            } else {
                out.writeInt(123456);
            }

            // Max combo.
            out.writeInt(77);

            if (version < 6) {
                // Accuracy and "perfect", which the game no longer reads.
                out.writeFloat(0.9f);
                out.writeBoolean(true);
            }

            out.writeObject("Player");
            out.writeObject(mods);

            if (version >= 4 && version < 7) {
                out.writeObject(extraModString);
            }
        }

        // Two cursors: a down, a move, and an up, then nothing.
        out.writeInt(2);
        out.writeInt(3);
        writeMove(out, version, 100, 0, 200, 150);
        writeMove(out, version, 150, 1, 300.5f, 250.25f);
        writeMove(out, version, 200, 2, 0, 0);
        out.writeInt(0);

        // Three objects: no tickset, a two-byte tickset, and a 200-byte tickset, whose length the game writes as the
        // low byte of 200.
        out.writeInt(3);
        writeObjectData(out, version, (short) -12, new byte[0], (byte) 4);
        writeObjectData(out, version, (short) 5, new byte[] { 0x01, 0x05 }, (byte) 3);

        var longTickset = new byte[200];
        longTickset[0] = (byte) 0x80;
        longTickset[199] = 0x01;
        writeObjectData(out, version, (short) 20, longTickset, (byte) 2);
    }

    static void writeMove(ObjectOutputStream out, int version, int time, int type, float x, float y)
            throws IOException {
        out.writeInt((time << 2) + type);

        if (type == 2) {
            return;
        }

        if (version >= 5) {
            out.writeFloat(x);
            out.writeFloat(y);
        } else {
            out.writeShort((short) x);
            out.writeShort((short) y);
        }
    }

    static void writeObjectData(ObjectOutputStream out, int version, short accuracy, byte[] tickset, byte result)
            throws IOException {
        out.writeShort(accuracy);
        out.writeByte(tickset.length);
        out.write(tickset);

        if (version >= 1) {
            out.writeByte(result);
        }
    }

    public static void main(String[] args) throws IOException {
        var folder = Path.of(args.length > 0 ? args[0] : ".");
        Files.createDirectories(folder);

        write(folder, "v0.odr", out -> writeReplay(out, 0, null, null));
        write(folder, "v1.odr", out -> writeReplay(out, 1, null, null));
        write(folder, "v2.odr", out -> writeReplay(out, 2, null, null));
        write(folder, "v3.odr",
                out -> writeReplay(out, 3, EnumSet.of(GameMod.MOD_HIDDEN, GameMod.MOD_NIGHTCORE), null));
        write(folder, "v4.odr", out -> writeReplay(out, 4, EnumSet.of(GameMod.MOD_HARDROCK), "x1,25|AR9,5"));
        write(folder, "v5.odr", out -> writeReplay(out, 5, EnumSet.of(GameMod.MOD_FLASHLIGHT), "FLD0.24"));
        write(folder, "v6.odr",
                out -> writeReplay(out, 6, EnumSet.of(GameMod.MOD_DOUBLETIME, GameMod.MOD_PRECISE), ""));
        write(folder, "v7.odr", out -> writeReplay(out, 7,
                "[{\"acronym\":\"HD\"},{\"acronym\":\"CS\",\"settings\":{\"rateMultiplier\":1.25}}]", null));
        write(folder, "v8.odr", out -> writeReplay(out, 8, "[]", null));
        write(folder, "v9.odr", out -> writeReplay(out, 9, "[{\"acronym\":\"HR\"}]", null));
    }
}

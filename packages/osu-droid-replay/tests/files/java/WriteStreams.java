import java.io.FileOutputStream;
import java.io.IOException;
import java.io.ObjectOutputStream;
import java.io.Serializable;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.EnumSet;

/**
 * Writes the Java object streams in this folder, so that `JavaObjectInputStream` is tested against
 * what a real `java.io.ObjectOutputStream` writes rather than only against the test writer.
 *
 * To regenerate them (Java 11 or newer), from the package folder:
 *
 *   java tests/files/java/WriteStreams.java tests/files/java
 *
 * The expected values in `JavaObjectInputStreamJvm.test.ts` mirror what this program writes, so
 * change both together.
 */
public class WriteStreams {
    enum GameMod {
        MOD_AUTO,
        MOD_HIDDEN,
        MOD_DOUBLETIME,
    }

    static class Parent implements Serializable {
        private static final long serialVersionUID = 1L;

        int parentInt = 11;
        String parentName = "parent";
    }

    static class Child extends Parent {
        private static final long serialVersionUID = 1L;

        boolean z = true;
        byte b = -2;
        char c = 'Ω';
        short s = -300;
        int i = 70000;
        long j = -5000000000L;
        float f = 0.25f;
        double d = 0.1;
        String str = "child";
        int[] ints = { 1, 2, 3 };
        Object nothing = null;
    }

    static class WithWriteObject implements Serializable {
        private static final long serialVersionUID = 1L;

        int x = 5;

        private void writeObject(ObjectOutputStream out) throws IOException {
            out.defaultWriteObject();
            out.writeInt(99);
            out.writeObject("custom");
        }
    }

    interface Writer {
        void write(ObjectOutputStream out) throws IOException;
    }

    static void write(Path folder, String name, Writer writer) throws IOException {
        try (var out = new ObjectOutputStream(new FileOutputStream(folder.resolve(name).toFile()))) {
            writer.write(out);
        }
    }

    public static void main(String[] args) throws IOException {
        var folder = Path.of(args.length > 0 ? args[0] : ".");
        Files.createDirectories(folder);

        write(folder, "primitives.bin", out -> {
            out.writeInt(-123456789);
            out.writeLong(1234567890123456789L);
            out.writeShort(-12345);
            out.writeByte(-7);
            out.writeFloat(1.5f);
            out.writeBoolean(true);
            out.writeObject("between");
            out.writeInt(42);
            out.write(new byte[] { 1, 2, 3, 4, 5 });
        });

        // A leading byte makes the 256th int span the 1024-byte block boundary.
        write(folder, "block-data-long.bin", out -> {
            out.writeByte(7);

            for (int i = 0; i < 300; ++i) {
                out.writeInt(i);
            }
        });

        write(folder, "objects.bin", out -> {
            out.writeObject(new Child());
            out.writeObject(new WithWriteObject());
            out.writeObject("after");
        });

        write(folder, "enums.bin", out -> {
            out.writeObject(GameMod.MOD_HIDDEN);
            out.writeObject(EnumSet.of(GameMod.MOD_AUTO, GameMod.MOD_DOUBLETIME));
            out.writeObject(EnumSet.noneOf(GameMod.class));
            out.writeObject(GameMod.MOD_HIDDEN);
        });

        write(folder, "references.bin", out -> {
            var shared = new String("shared");
            var parent = new Parent();

            out.writeObject(shared);
            out.writeObject(shared);
            out.writeObject(parent);
            out.writeObject(parent);
            out.reset();
            out.writeObject(shared);
        });

        write(folder, "strings.bin", out -> {
            out.writeObject("\u0000");
            out.writeObject("héllo wörld");
            out.writeObject("😀");
            out.writeObject("a".repeat(70000));
        });

        write(folder, "arrays.bin", out -> {
            out.writeObject(new byte[] { -1, 0, 1 });
            out.writeObject(new int[] { 10, -20, 30 });
            out.writeObject(new String[] { "a", null, "b" });
            out.writeObject(new int[][] { { 1 }, { 2, 3 } });
            out.writeObject(String.class);
        });
    }
}

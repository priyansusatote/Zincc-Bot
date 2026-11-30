package io.zincc.knowledge;

import java.io.*;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Comparator;
import java.util.function.BooleanSupplier;
import java.util.zip.CRC32;
import java.util.zip.DeflaterOutputStream;

/** Headless indexed-color APNG with a fixed frame clock and bounded working memory. */
final class StudioAnimation {

	static final String PROFILE = "apng-cpu-320x180-10fps-v1";

	private static final int WIDTH = 320, HEIGHT = 180;

	private StudioAnimation() {
	}

	static byte[] render(StudioSource s, BooleanSupplier current) throws IOException {
		var bytes = new ByteArrayOutputStream();
		var out = new DataOutputStream(bytes);
		out.writeLong(0x89504e470d0a1a0aL);
		var header = ByteBuffer.allocate(13).putInt(WIDTH).putInt(HEIGHT).put((byte) 8).put((byte) 3);
		chunk(out, "IHDR", header.array());
		var layers = s.layers().stream().sorted(Comparator.comparingInt(StudioSource.Layer::depth).reversed()).toList();
		var colors = new ByteArrayOutputStream();
		colors.write(java.util.HexFormat.of().parseHex(s.background().substring(1)));
		for (var layer : layers)
			colors.write(java.util.HexFormat.of().parseHex(layer.color().substring(1)));
		chunk(out, "PLTE", colors.toByteArray());
		int count = s.seconds() * 10, seq = 0;
		chunk(out, "acTL", ByteBuffer.allocate(8).putInt(count).putInt(1).array());
		byte[] raster = new byte[(WIDTH + 1) * HEIGHT];
		for (int frame = 0; frame < count; frame++) {
			if (frame % 10 == 0 && !current.getAsBoolean())
				throw new java.util.concurrent.CancellationException();
			chunk(out, "fcTL",
					ByteBuffer.allocate(26)
						.putInt(seq++)
						.putInt(WIDTH)
						.putInt(HEIGHT)
						.putInt(0)
						.putInt(0)
						.putShort((short) 1)
						.putShort((short) 10)
						.array());
			Arrays.fill(raster, (byte) 0);
			double time = (double) frame / (count - 1);
			int palette = 0;
			for (var l : layers)
				draw(raster, l, time, ++palette);
			var compressed = new ByteArrayOutputStream();
			if (frame > 0)
				new DataOutputStream(compressed).writeInt(seq++);
			try (var deflate = new DeflaterOutputStream(compressed)) {
				deflate.write(raster);
			}
			chunk(out, frame == 0 ? "IDAT" : "fdAT", compressed.toByteArray());
		}
		chunk(out, "IEND", new byte[0]);
		return bytes.toByteArray();
	}

	private static void draw(byte[] data, StudioSource.Layer l, double time, int palette) {
		double x = (l.x() + (l.endX() - l.x()) * time) * WIDTH / 100,
				y = (l.y() + (l.endY() - l.y()) * time) * HEIGHT / 100, radius = l.size() * HEIGHT / 200.;
		for (int row = Math.max(0, (int) Math.ceil(y - radius)); row < Math.min(HEIGHT, y + radius); row++) {
			double dy = (row - y) / radius;
			double width = switch (l.shape()) {
				case "circle" -> radius * Math.sqrt(Math.max(0, 1 - dy * dy));
				case "triangle" -> radius * (dy + 1) / 2;
				default -> radius;
			};
			int start = Math.max(0, (int) Math.ceil(x - width)), end = Math.min(WIDTH, (int) Math.ceil(x + width));
			if (start < end)
				Arrays.fill(data, row * (WIDTH + 1) + 1 + start, row * (WIDTH + 1) + 1 + end, (byte) palette);
		}
	}

	private static void chunk(DataOutputStream out, String kind, byte[] data) throws IOException {
		byte[] name = kind.getBytes(StandardCharsets.US_ASCII);
		var crc = new CRC32();
		crc.update(name);
		crc.update(data);
		out.writeInt(data.length);
		out.write(name);
		out.write(data);
		out.writeInt((int) crc.getValue());
	}

}

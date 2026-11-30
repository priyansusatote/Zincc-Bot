package io.zincc.knowledge;

import java.util.List;
import java.util.Set;

/** Editable, declarative source. Positions are percentages of the frame. */
record StudioSource(String title, String copy, String brand, String accent, String background, String credit,
		int seconds, List<Layer> layers) {

	record Layer(String shape, String color, int x, int y, int endX, int endY, int size, int depth) {
	}

	static final Set<String> SHAPES = Set.of("circle", "square", "triangle");

	StudioSource {
		if (!text(title, 100) || title.isBlank() || !text(copy, 2400) || !text(brand, 60) || !text(credit, 200)
				|| !color(accent) || !color(background) || seconds < 1 || seconds > 20 || layers == null
				|| layers.size() > 48)
			throw KnowledgeStore.bad("Invalid creative brief or scene settings");
		for (var l : layers) {
			if (l == null || l.shape() == null || !SHAPES.contains(l.shape()) || !color(l.color()) || !position(l.x())
					|| !position(l.y()) || !position(l.endX()) || !position(l.endY()) || l.size() < 1 || l.size() > 60
					|| l.depth() < 1 || l.depth() > 10)
				throw KnowledgeStore.bad("Invalid scene layer");
		}
		layers = List.copyOf(layers);
	}

	private static boolean text(String s, int limit) {
		return s != null && s.length() <= limit
				&& s.chars().allMatch(c -> c == '\n' || c == '\t' || !Character.isISOControl(c));
	}

	private static boolean color(String color) {
		return color != null && color.matches("#[0-9a-fA-F]{6}");
	}

	private static boolean position(int n) {
		return n >= 0 && n <= 100;
	}
}

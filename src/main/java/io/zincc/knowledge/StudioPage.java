package io.zincc.knowledge;

import java.util.Comparator;

/**
 * Interactive storyboard using native HTML controls and sanitized scalar SVG geometry.
 */
final class StudioPage {

	private StudioPage() {
	}

	static String storyboard(StudioSource source) {
		if (source.layers().isEmpty())
			return "";
		var out = new StringBuilder(
				"""
						<style>.shot{display:none;margin:1rem 0}.shot svg{width:100%;height:auto}fieldset{border:1px solid #ccd0cf;margin:2rem 0;padding:1rem}
						#opening:checked~.opening,#middle:checked~.middle,#closing:checked~.closing{display:block}
						@media print{fieldset{break-inside:avoid}fieldset input,fieldset label{display:none}}</style>
						<fieldset><legend>Scene storyboard</legend><input type="radio" id="opening" name="shot" checked><label for="opening">Opening</label>
						<input type="radio" id="middle" name="shot"><label for="middle">Midpoint</label>
						<input type="radio" id="closing" name="shot"><label for="closing">Closing</label>
						""");
		var layers = source.layers()
			.stream()
			.sorted(Comparator.comparingInt(StudioSource.Layer::depth).reversed())
			.toList();
		int i = 0;
		for (String label : new String[] { "opening", "middle", "closing" }) {
			double t = i++ * .5;
			out.append("<figure class=\"shot ")
				.append(label)
				.append("\"><svg viewBox=\"0 0 320 180\" role=\"img\" aria-label=\"")
				.append(label)
				.append(" scene\"><rect width=\"320\" height=\"180\" fill=\"")
				.append(source.background())
				.append("\"/>");
			for (var l : layers) {
				int x = (int) Math.round((l.x() + (l.endX() - l.x()) * t) * 3.2),
						y = (int) Math.round((l.y() + (l.endY() - l.y()) * t) * 1.8),
						r = (int) Math.round(l.size() * .9);
				out.append("<g fill=\"").append(l.color()).append("\">");
				out.append(switch (l.shape()) {
					case "circle" -> "<circle cx=\"" + x + "\" cy=\"" + y + "\" r=\"" + r + "\"/>";
					case "square" -> "<rect x=\"" + (x - r) + "\" y=\"" + (y - r) + "\" width=\"" + 2 * r
							+ "\" height=\"" + 2 * r + "\"/>";
					default -> "<polygon points=\"" + x + "," + (y - r) + " " + (x + r) + "," + (y + r) + " " + (x - r)
							+ "," + (y + r) + "\"/>";
				}).append("</g>");
			}
			out.append("</svg><figcaption>").append(t * source.seconds()).append(" seconds</figcaption></figure>");
		}
		return out.append("</fieldset>").toString();
	}

}

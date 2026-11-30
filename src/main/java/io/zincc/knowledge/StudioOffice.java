package io.zincc.knowledge;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.zip.*;

/**
 * Minimal native, editable packages. All document text enters the XML as character data.
 */
final class StudioOffice {

	static final String ODP = "application/vnd.oasis.opendocument.presentation";
	static final String DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

	private StudioOffice() {
	}

	static String xml(String s) {
		return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
	}

	static byte[] render(StudioSource source, boolean deck) {
		var bytes = new ByteArrayOutputStream();
		try (var zip = new ZipOutputStream(bytes)) {
			if (deck)
				slide(zip, source);
			else
				document(zip, source);
		}
		catch (IOException e) {
			throw new UncheckedIOException(e);
		}
		return bytes.toByteArray();
	}

	private static void entry(ZipOutputStream zip, String name, String data) throws IOException {
		var item = new ZipEntry(name);
		item.setTime(0);
		var bytes = data.getBytes(StandardCharsets.UTF_8);
		if (name.equals("mimetype")) {
			var crc = new CRC32();
			crc.update(bytes);
			item.setMethod(ZipEntry.STORED);
			item.setSize(bytes.length);
			item.setCompressedSize(bytes.length);
			item.setCrc(crc.getValue());
		}
		zip.putNextEntry(item);
		zip.write(bytes);
		zip.closeEntry();
	}

	private static String paragraph(String text, int size, boolean bold) {
		return "<w:p><w:r><w:rPr>" + (bold ? "<w:b/>" : "") + "<w:sz w:val=\"" + size
				+ "\"/></w:rPr><w:t xml:space=\"preserve\">" + xml(text) + "</w:t></w:r></w:p>";
	}

	private static void document(ZipOutputStream zip, StudioSource s) throws IOException {
		entry(zip, "[Content_Types].xml",
				"<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Override PartName=\"/word/document.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml\"/></Types>");
		entry(zip, "_rels/.rels",
				"<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"r1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"word/document.xml\"/></Relationships>");
		var out = new StringBuilder(
				"<w:document xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"><w:body>");
		out.append(paragraph(s.brand(), 22, true)).append(paragraph(s.title(), 44, true));
		for (String line : s.copy().split("\\R", -1))
			out.append(paragraph(line, 24, false));
		out.append(paragraph(s.credit(), 18, false))
			.append("<w:sectPr><w:pgSz w:w=\"11906\" w:h=\"16838\"/><w:pgMar w:top=\"1440\" w:right=\"1440\" w:bottom=\"1440\" w:left=\"1440\"/></w:sectPr></w:body></w:document>");
		entry(zip, "word/document.xml", out.toString());
	}

	private static String frame(String style, double x, double y, double width, double height, String text) {
		return "<draw:frame svg:x=\"" + x + "cm\" svg:y=\"" + y + "cm\" svg:width=\"" + width + "cm\" svg:height=\""
				+ height + "cm\"><draw:text-box><text:p text:style-name=\"" + style + "\">" + xml(text)
				+ "</text:p></draw:text-box></draw:frame>";
	}

	private static void slide(ZipOutputStream zip, StudioSource s) throws IOException {
		entry(zip, "mimetype", ODP);
		entry(zip, "META-INF/manifest.xml",
				"<manifest:manifest xmlns:manifest=\"urn:oasis:names:tc:opendocument:xmlns:manifest:1.0\" manifest:version=\"1.3\"><manifest:file-entry manifest:full-path=\"/\" manifest:media-type=\""
						+ ODP
						+ "\"/><manifest:file-entry manifest:full-path=\"content.xml\" manifest:media-type=\"text/xml\"/><manifest:file-entry manifest:full-path=\"styles.xml\" manifest:media-type=\"text/xml\"/></manifest:manifest>");
		String ns = """
				 xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
				 xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"
				 xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.3"
				""";
		entry(zip, "styles.xml", "<office:document-styles " + ns
				+ "><office:automatic-styles><style:page-layout style:name=\"wide\"><style:page-layout-properties fo:page-width=\"28cm\" fo:page-height=\"15.75cm\" style:print-orientation=\"landscape\"/></style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name=\"Default\" style:page-layout-name=\"wide\"/></office:master-styles></office:document-styles>");
		var out = new StringBuilder("<office:document-content ").append(ns).append("><office:automatic-styles>");
		for (var p : new String[][] { { "brand", "16", s.accent() }, { "title", "32", "#182939" },
				{ "copy", "18", "#374957" } })
			out.append("<style:style style:name=\"")
				.append(p[0])
				.append("\" style:family=\"paragraph\"><style:text-properties fo:font-size=\"")
				.append(p[1])
				.append("pt\" fo:color=\"")
				.append(p[2])
				.append("\"/></style:style>");
		var layers = s.layers()
			.stream()
			.sorted(java.util.Comparator.comparingInt(StudioSource.Layer::depth).reversed())
			.toList();
		var palette = new java.util.ArrayList<String>();
		palette.add(s.background());
		layers.forEach(l -> palette.add(l.color()));
		for (int i = 0; i < palette.size(); i++)
			out.append("<style:style style:name=\"ink")
				.append(i)
				.append("\" style:family=\"graphic\"><style:graphic-properties draw:fill=\"solid\" draw:fill-color=\"")
				.append(palette.get(i))
				.append("\" draw:stroke=\"none\"/></style:style>");
		out.append(
				"</office:automatic-styles><office:body><office:presentation><draw:page draw:name=\"Brief\" draw:master-page-name=\"Default\">");
		out.append(
				"<draw:rect draw:style-name=\"ink0\" svg:x=\"14.8cm\" svg:y=\"0cm\" svg:width=\"13.2cm\" svg:height=\"15.75cm\"/>");
		for (int i = 0; i < layers.size(); i++) {
			var l = layers.get(i);
			double d = 13.2 * l.size() / 100, x = 14.8 + (13.2 - d) * l.x() / 100, y = (15.75 - d) * l.y() / 100;
			String tag = switch (l.shape()) {
				case "circle" -> "ellipse";
				case "triangle" -> "polygon";
				default -> "rect";
			};
			out.append("<draw:")
				.append(tag)
				.append(" draw:style-name=\"ink")
				.append(i + 1)
				.append("\" svg:x=\"")
				.append(x)
				.append("cm\" svg:y=\"")
				.append(y)
				.append("cm\" svg:width=\"")
				.append(d)
				.append("cm\" svg:height=\"")
				.append(d)
				.append("cm\"");
			if (tag.equals("polygon"))
				out.append(" svg:viewBox=\"0 0 100 100\" draw:points=\"50,0 100,100 0,100\"");
			out.append("/>");
		}
		out.append(frame("brand", 1, 1, 13, 1, s.brand())).append(frame("title", 1, 2.5, 13, 4.5, s.title()));
		// Paginate longer copy across editable slides.
		var points = s.copy().codePoints().toArray();
		for (int offset = 0; offset < points.length; offset += 240) {
			if (offset > 0)
				out.append("</draw:page><draw:page draw:name=\"Continuation")
					.append(offset / 240)
					.append("\" draw:master-page-name=\"Default\">")
					.append(frame("brand", 1, 1, 26, 1, s.brand()));
			out.append(frame("copy", 1, 7.2, offset == 0 ? 13 : 26, 6.3,
					new String(points, offset, Math.min(points.length - offset, 240))));
		}
		out.append(frame("brand", 1, 14, 26, 1, s.credit()))
			.append("</draw:page></office:presentation></office:body></office:document-content>");
		entry(zip, "content.xml", out.toString());
	}

}

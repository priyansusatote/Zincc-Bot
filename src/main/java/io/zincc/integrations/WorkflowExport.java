package io.zincc.integrations;

import java.nio.charset.StandardCharsets;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import tools.jackson.databind.json.JsonMapper;

final class WorkflowExport {

	record File(String extension, String type, byte[] bytes) {
	}

	static File file(WorkflowApi.Case c, JsonMapper json) {
		var f = c.fields();
		return switch (c.pack()) {
			case "recruiting", "home", "permits" -> {
				String title = switch (c.pack()) {
					case "home" -> f.get("task");
					case "permits" -> "Requested inspection: " + f.get("inspection");
					default -> "Proposed interview: " + f.get("contact");
				};
				var date = LocalDate.parse(f.get("date"));
				String content = String.join("\r\n", "BEGIN:VCALENDAR", "VERSION:2.0",
						"PRODID:-//Zincc//Workflow packs//EN", "BEGIN:VEVENT", "UID:" + c.id() + "@zincc",
						"DTSTAMP:" + DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'")
							.withZone(ZoneOffset.UTC)
							.format(c.createdAt()),
						"DTSTART;VALUE=DATE:" + date.format(DateTimeFormatter.BASIC_ISO_DATE),
						"DTEND;VALUE=DATE:" + date.plusDays(1).format(DateTimeFormatter.BASIC_ISO_DATE),
						folded("SUMMARY:" + escape(title)),
						folded("DESCRIPTION:" + escape(c.summary() + "\n" + f.get("source"))), "STATUS:TENTATIVE",
						"END:VEVENT", "END:VCALENDAR", "");
				yield file("ics", "text/calendar; charset=utf-8", content);
			}
			case "sales", "support", "returns" -> {
				String plain = f.get("message") + "\r\n\r\nSource: " + f.get("source") + "\r\n";
				String body = Base64.getMimeEncoder().encodeToString(plain.getBytes(StandardCharsets.UTF_8));
				yield file("eml", "message/rfc822", "X-Unsent: 1\r\nSubject: Zincc " + c.pack()
						+ " draft\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n"
						+ body + "\r\n");
			}
			case "expenses" -> {
				String line = String.join(",",
						List.of("reference", "currency", "net", "tax", "statement", "source")
							.stream()
							.map(k -> csv(f.get(k)))
							.toList());
				yield file("csv", "text/csv; charset=utf-8",
						"reference,currency,net,tax,statement,source\r\n" + line + "\r\n");
			}
			default -> file("json", "application/json", json.writeValueAsString(c));
		};
	}

	private static File file(String ext, String type, String content) {
		return new File(ext, type, content.getBytes(StandardCharsets.UTF_8));
	}

	private static String csv(String s) {
		return "\"" + ("=+-@".indexOf(s.charAt(0)) >= 0 ? "'" : "") + s.replace("\"", "\"\"") + "\"";
	}

	private static String escape(String s) {
		return s.replace("\\", "\\\\").replace("\n", "\\n").replace(";", "\\;").replace(",", "\\,");
	}

	private static String folded(String line) {
		var out = new StringBuilder();
		int width = 0;
		for (var cp : line.codePoints().toArray()) {
			String ch = Character.toString(cp);
			int length = ch.getBytes(StandardCharsets.UTF_8).length;
			if (width + length > 75) {
				out.append("\r\n ");
				width = 1;
			}
			out.append(ch);
			width += length;
		}
		return out.toString();
	}

}

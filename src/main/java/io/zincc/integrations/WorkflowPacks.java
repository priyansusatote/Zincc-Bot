package io.zincc.integrations;

import java.math.BigDecimal;
import java.net.URI;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.*;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;
import static io.zincc.integrations.IntegrationStore.bad;

@Component
class WorkflowPacks {

	static final String UUID_PATTERN = "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}";

	record Field(String key, String label, String type, List<String> options) {
	}

	record Pack(String id, String name, String description, String referenceLabel, String example, List<Field> fields) {
	}

	record Preview(Map<String, String> fields, String summary) {
	}

	final List<Pack> catalog;

	WorkflowPacks(JsonMapper json) throws java.io.IOException {
		try (var input = new ClassPathResource("integrations/workflow-packs.json").getInputStream()) {
			catalog = List.of(json.readValue(input, Pack[].class));
		}
	}

	Pack pack(String id) {
		return catalog.stream()
			.filter(p -> p.id().equals(id))
			.findFirst()
			.orElseThrow(() -> bad("Unknown workflow pack"));
	}

	Preview prepare(Pack pack, Map<String, String> raw) {
		if (raw == null || raw.size() != pack.fields().size() + 2)
			throw bad("Supply each workflow field");
		Map<String, String> f = new TreeMap<>();
		f.put("reference", text(raw.get("reference"), 160, false));
		String link = raw.get("source");
		f.put("source",
				Set.of("expenses", "booking").contains(pack.id()) && link != null && link.startsWith("/api/workspaces/")
						? text(link, 1024, false) : source(link));
		for (var field : pack.fields()) {
			String v = text(raw.get(field.key()), field.type().equals("notes") ? 1600 : 240,
					field.type().equals("notes"));
			switch (field.type()) {
				case "currency" -> {
					v = v.toUpperCase(Locale.ROOT);
					try {
						if (Currency.getInstance(v).getDefaultFractionDigits() < 0)
							throw new IllegalArgumentException();
					}
					catch (IllegalArgumentException ex) {
						throw bad("Choose a currency with a defined minor unit");
					}
				}
				case "decimal" -> {
					if (!v.matches("[0-9]{1,12}([.][0-9]{1,6})?"))
						throw bad("Enter a nonnegative decimal");
				}
				case "integer" -> {
					if (!v.matches("[1-9][0-9]{0,6}"))
						throw bad("Enter whole units from 1 to 9999999");
				}
				case "symbol" -> {
					v = v.toUpperCase(Locale.ROOT);
					if (!v.matches("[A-Z][A-Z0-9.-]{0,11}"))
						throw bad("Invalid symbol");
				}
				case "date" -> {
					try {
						v = LocalDate.parse(v).toString();
					}
					catch (DateTimeParseException ex) {
						throw bad("Enter an ISO calendar date");
					}
				}
				case "choice" -> {
					if (!field.options().contains(v))
						throw bad("Choose a listed option");
				}
				default -> {
				}
			}
			f.put(field.key(), v);
		}
		if (f.containsKey("currency")) {
			int scale = Currency.getInstance(f.get("currency")).getDefaultFractionDigits();
			for (var field : pack.fields())
				if (field.type().equals("decimal")) {
					try {
						f.put(field.key(), number(f, field.key()).setScale(scale, java.math.RoundingMode.UNNECESSARY)
							.toPlainString());
					}
					catch (ArithmeticException ex) {
						throw bad("Amount exceeds currency precision");
					}
				}
		}
		String summary = switch (pack.id()) {
			case "refund" -> {
				var amount = number(f, "amount");
				if (amount.signum() <= 0 || amount.stripTrailingZeros().scale() > 2
						|| !f.get("reference").matches("ch_[A-Za-z0-9]+"))
					throw bad("Enter a test charge ID and a positive refund in whole cents");
				yield "Refund " + amount.setScale(2).toPlainString() + " USD · ticket " + f.get("ticket");
			}
			case "sales" -> {
				var criteria = lines(f.get("criteria"));
				var matched = lines(f.get("matched"));
				if (!criteria.containsAll(matched))
					throw bad("Every met criterion must appear in the qualification criteria");
				yield matched.size() + " of " + criteria.size() + " listed criteria met · outreach draft";
			}
			case "recruiting" -> "Interview on " + f.get("date") + " · " + f.get("criterion") + " · human review";
			case "support" -> "Ticket " + f.get("reference") + " · reply prepared";
			case "expenses" -> {
				var total = number(f, "net").add(number(f, "tax"));
				if (total.compareTo(number(f, "statement")) != 0)
					throw bad("Receipt total differs from statement charge");
				yield total.toPlainString() + " " + f.get("currency") + " reconciled to the supplied statement charge";
			}
			case "returns" -> f.get("action") + " · deadline " + f.get("date");
			case "booking" -> {
				if (number(f, "quote").compareTo(number(f, "budget")) > 0)
					throw bad("Quote exceeds your maximum");
				yield f.get("quote") + " " + f.get("currency") + " within budget · " + f.get("itinerary");
			}
			case "permits" -> "San Francisco DBI · " + f.get("inspection") + " requested for " + f.get("date");
			case "home" -> f.get("task") + " · " + f.get("date") + " · " + f.get("contact");
			case "paper" -> {
				var price = number(f, "observed");
				var limit = number(f, "limit");
				int cmp = price.compareTo(limit);
				if (price.signum() == 0 || limit.signum() == 0)
					throw bad("Prices must be positive");
				boolean fill = f.get("side").equals("Buy") ? cmp <= 0 : cmp >= 0;
				yield fill
						? "Scenario fill · " + f.get("side") + " " + f.get("quantity") + " " + f.get("symbol") + " · "
								+ price.multiply(number(f, "quantity")).toPlainString() + " USD"
						: "Scenario open · limit not reached";
			}
			default -> throw bad("Unknown workflow pack");
		};
		return new Preview(Map.copyOf(f), summary);
	}

	private static Set<String> lines(String value) {
		var lines = new LinkedHashSet<String>();
		value.lines()
			.map(String::strip)
			.filter(s -> !s.isEmpty())
			.map(s -> s.toLowerCase(Locale.ROOT))
			.forEach(lines::add);
		if (lines.size() > 30)
			throw bad("Use at most 30 criteria");
		return lines;
	}

	private static BigDecimal number(Map<String, String> f, String key) {
		return new BigDecimal(f.get(key));
	}

	static String text(String raw, int limit, boolean multiline) {
		if (raw == null)
			throw bad("A required field is missing");
		String v = raw.strip().replace("\r\n", "\n");
		if (v.isBlank() || v.length() > limit
				|| v.chars().anyMatch(c -> Character.isISOControl(c) && !(multiline && c == '\n')))
			throw bad("Check the required field lengths and characters");
		return v;
	}

	static String source(String raw) {
		String value = text(raw, 1024, false);
		try {
			URI uri = URI.create(value);
			if ("https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null && uri.getRawUserInfo() == null)
				return value;
		}
		catch (IllegalArgumentException ignored) {
		}
		throw bad("Use an HTTPS source link without credentials");
	}

}

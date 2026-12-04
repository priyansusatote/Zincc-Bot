package io.zincc.integrations;

import io.zincc.integrations.IntegrationStore.Scope;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;
import static io.zincc.integrations.IntegrationStore.*;

@Component
class WorkflowProviders {

	record Target(String label, String destination, String binding) {
	}

	record Reply(int status, String body) {
	}

	private final Environment env;

	private final JsonMapper json;

	private final HttpClient http = HttpClient.newBuilder()
		.followRedirects(HttpClient.Redirect.NEVER)
		.connectTimeout(Duration.ofSeconds(5))
		.build();

	WorkflowProviders(Environment env, JsonMapper json) {
		this.env = env;
		this.json = json;
	}

	private String setting(String key) {
		return env.getProperty("ZINCC_PACK_" + key, "").strip();
	}

	private boolean bound(Scope s) {
		return setting("WORKSPACE").equals(s.workspace().toString()) && setting("OWNER").equals(s.owner().toString());
	}

	Map<String, Target> targets(Scope s) {
		if (!bound(s))
			return Map.of();
		var targets = new HashMap<String, Target>();
		URI calendar = calendar();
		boolean offline = env.getProperty("zincc.local-only", Boolean.class, false);
		if (!offline && setting("STRIPE_REFUND_TEST_KEY").matches("rk_test_[A-Za-z0-9]+"))
			targets.put("refund", new Target("Issue the reviewed Stripe test refund",
					"https://api.stripe.com/v1/refunds", binding(setting("STRIPE_REFUND_TEST_KEY"))));
		if (calendar != null && (!offline || loopback(calendar)) && !setting("CALDAV_USER").isEmpty()
				&& !setting("CALDAV_PASSWORD").isEmpty()) {
			var t = new Target("Add tentative event to calendar", calendar.toString(),
					binding(calendar + "|" + setting("CALDAV_USER")));
			for (var pack : List.of("home", "recruiting", "permits"))
				targets.put(pack, t);
		}
		if (!offline && !setting("ALPACA_PAPER_KEY").isEmpty() && !setting("ALPACA_PAPER_SECRET").isEmpty())
			targets.put("paper", new Target("Submit limit order to Alpaca Paper",
					"https://paper-api.alpaca.markets/v2/orders", binding(setting("ALPACA_PAPER_KEY"))));
		if (!offline && setting("STRIPE_TEST_KEY").matches("(sk|rk)_test_[A-Za-z0-9]+"))
			targets.put("returns", new Target("Stop renewal at period end in Stripe test mode",
					"https://api.stripe.com/v1/subscriptions", binding(setting("STRIPE_TEST_KEY"))));
		String base = setting("FRAPPE_ORIGIN");
		boolean trustedOrigin = base.matches("https://[a-zA-Z0-9.-]+(:[1-9][0-9]{0,4})?")
				|| base.matches("http://127[.]0[.]0[.]1:[1-9][0-9]{0,4}");
		if (!offline && trustedOrigin && !setting("FRAPPE_KEY").isBlank() && !setting("FRAPPE_SECRET").isBlank()) {
			var enable = Arrays.asList(setting("FRAPPE_PACKS").split(","));
			var labels = Map.of("sales", "Send reviewed outreach to the matching CRM lead", "support",
					"Send reviewed reply to the issue reporter", "recruiting",
					"Add job evidence to this ATS application");
			for (var entry : labels.entrySet())
				if (enable.contains(entry.getKey()))
					targets.put(entry.getKey(), new Target(entry.getValue(), base,
							binding(base + "|" + entry.getKey() + "|" + setting("FRAPPE_KEY"))));
		}
		return targets;
	}

	private static String binding(String value) {
		try {
			return HexFormat.of()
				.formatHex(java.security.MessageDigest.getInstance("SHA-256")
					.digest(value.getBytes(StandardCharsets.UTF_8)));
		}
		catch (java.security.NoSuchAlgorithmException ex) {
			throw new IllegalStateException(ex);
		}
	}

	private static boolean loopback(URI u) {
		return "127.0.0.1".equals(u.getHost()) || "[::1]".equals(u.getHost());
	}

	private URI calendar() {
		try {
			URI u = URI.create(setting("CALDAV_COLLECTION"));
			if (u.getHost() == null || u.getUserInfo() != null || u.getQuery() != null || u.getFragment() != null
					|| !u.getPath().endsWith("/"))
				return null;
			return "https".equals(u.getScheme()) || ("http".equals(u.getScheme()) && loopback(u)) ? u : null;
		}
		catch (IllegalArgumentException ex) {
			return null;
		}
	}

	String perform(Scope scope, WorkflowApi.Case c, Target expected, boolean send) {
		if (!expected.equals(targets(scope).get(c.pack())))
			throw conflict("Provider grant changed");
		if (c.pack().equals("paper"))
			return paper(c, expected, send);
		if (c.pack().equals("refund"))
			return refund(c, expected, send);
		if (c.pack().equals("returns"))
			return renewal(c, expected, send);
		if (expected.destination().equals(setting("FRAPPE_ORIGIN")))
			return new WorkflowFrappe(this, json, setting("FRAPPE_KEY"), setting("FRAPPE_SECRET")).perform(c, expected,
					send);
		URI location = URI.create(expected.destination()).resolve(c.id() + ".ics");
		var auth = Map.of("Authorization", "Basic " + Base64.getEncoder()
			.encodeToString(
					(setting("CALDAV_USER") + ":" + setting("CALDAV_PASSWORD")).getBytes(StandardCharsets.UTF_8)));
		String content = new String(WorkflowExport.file(c, json).bytes(), StandardCharsets.UTF_8);
		if (send) {
			var headers = new HashMap<>(auth);
			headers.put("If-None-Match", "*");
			headers.put("Content-Type", "text/calendar; charset=utf-8");
			int status = request("PUT", location, headers, content).status();
			if (status != 201 && status != 204 && status != 412)
				throw conflict("Calendar write needs reconciliation");
		}
		var result = request("GET", location, auth, null);
		if (result.status() != 200 || !sameEvent(content, result.body()))
			throw conflict("Matching event has not been confirmed");
		return location.toString();
	}

	void validateTarget(WorkflowApi.Case c, Target t) {
		if (c.pack().equals("returns") && (!"Cancel renewal".equals(c.fields().get("action"))
				|| !c.fields().get("reference").matches("sub_[A-Za-z0-9]+")))
			throw bad("Use a Stripe test subscription ID and the cancel renewal action");
		if (t.destination().equals(setting("FRAPPE_ORIGIN")))
			WorkflowFrappe.validate(c);
	}

	private String renewal(WorkflowApi.Case c, Target target, boolean send) {
		validateTarget(c, target);
		URI location = URI.create(target.destination() + "/" + c.fields().get("reference"));
		var headers = Map.of("Authorization", "Bearer " + setting("STRIPE_TEST_KEY"), "Content-Type",
				"application/x-www-form-urlencoded", "Idempotency-Key", "zincc-" + c.id());
		if (send && request("POST", location, headers, "cancel_at_period_end=true").status() / 100 != 2)
			throw conflict("Check the test subscription outcome");
		var r = request("GET", location, headers, null);
		if (r.status() != 200)
			throw conflict("Test subscription unavailable");
		var data = json.readTree(r.body());
		if (!c.fields().get("reference").equals(data.path("id").asString("")) || !data.path("livemode").isBoolean()
				|| data.path("livemode").asBoolean() || !data.path("cancel_at_period_end").asBoolean(false))
			throw conflict("Renewal cancellation is unconfirmed");
		return "https://dashboard.stripe.com/test/subscriptions/" + c.fields().get("reference");
	}

	private String refund(WorkflowApi.Case c, Target t, boolean send) {
		String charge = c.fields().get("reference");
		long cents = new java.math.BigDecimal(c.fields().get("amount")).movePointRight(2).longValueExact();
		var headers = Map.of("Authorization", "Bearer " + setting("STRIPE_REFUND_TEST_KEY"), "Content-Type",
				"application/x-www-form-urlencoded", "Idempotency-Key", "zincc-" + c.id());
		if (send) {
			var before = request("GET", URI.create("https://api.stripe.com/v1/charges/" + charge), headers, null);
			if (before.status() != 200)
				throw conflict("Test charge unavailable");
			var d = json.readTree(before.body());
			if (!charge.equals(d.path("id").asString("")) || !d.path("livemode").isBoolean()
					|| d.path("livemode").asBoolean() || !"usd".equals(d.path("currency").asString(""))
					|| !d.path("paid").asBoolean(false) || !d.path("amount_captured").isNumber()
					|| !d.path("amount_refunded").isNumber()
					|| d.path("amount_captured").asLong() - d.path("amount_refunded").asLong() < cents)
				throw conflict("Refund exceeds the available test charge or currency differs");
			if (request("POST", URI.create(t.destination()), headers,
					"charge=" + charge + "&amount=" + cents + "&metadata%5Bzincc_case%5D=" + c.id())
				.status() / 100 != 2)
				throw conflict("Check the test refund outcome");
		}
		var after = request("GET", URI.create(t.destination() + "?charge=" + charge + "&limit=100"), headers, null);
		if (after.status() == 200)
			for (var r : json.readTree(after.body()).path("data")) {
				if (c.id().toString().equals(r.path("metadata").path("zincc_case").asString(""))
						&& charge.equals(r.path("charge").asString("")) && r.path("amount").asLong(-1) == cents
						&& "usd".equals(r.path("currency").asString(""))
						&& "succeeded".equals(r.path("status").asString(""))
						&& r.path("id").asString("").matches("re_[A-Za-z0-9]+"))
					return "https://api.stripe.com/v1/refunds/" + r.path("id").asString();
			}
		throw conflict("Matching successful test refund has not been found");
	}

	record Filing(String number, String filed, String issued, String status, String source) {
	}

	record PriceAlert(String symbol, String price, String observed, String outcome) {
	}

	PriceAlert checkPrice(Scope scope, WorkflowApi.Case c) {
		if (!c.pack().equals("paper") || !targets(scope).containsKey("paper"))
			throw conflict("Enable the scoped paper account to read IEX trades");
		var f = c.fields();
		String symbol = f.get("symbol");
		var r = request("GET",
				URI.create("https://data.alpaca.markets/v2/stocks/" + symbol + "/trades/latest?feed=iex"),
				Map.of("APCA-API-KEY-ID", setting("ALPACA_PAPER_KEY"), "APCA-API-SECRET-KEY",
						setting("ALPACA_PAPER_SECRET")),
				null);
		if (r.status() != 200)
			throw conflict("Market observation unavailable");
		var data = json.readTree(r.body());
		var trade = data.path("trade");
		if (!symbol.equals(data.path("symbol").asString("")) || !trade.path("p").isNumber())
			throw conflict("Invalid market observation");
		var price = trade.path("p").decimalValue();
		var now = java.time.Instant.now();
		java.time.Instant observed;
		try {
			observed = java.time.Instant.parse(trade.path("t").asString(""));
		}
		catch (java.time.DateTimeException ex) {
			throw conflict("Invalid trade timestamp");
		}
		if (price.signum() <= 0 || observed.isAfter(now.plusSeconds(5)))
			throw conflict("Invalid market observation");
		int cmp = price.compareTo(new java.math.BigDecimal(f.get("limit")));
		boolean reached = f.get("side").equals("Buy") ? cmp <= 0 : cmp >= 0;
		return new PriceAlert(symbol, price.toPlainString(), observed.toString(),
				observed.isBefore(now.minusSeconds(300)) ? "Stale trade"
						: reached ? "Limit reached" : "Limit not reached");
	}

	Filing filing(String number) {
		if (env.getProperty("zincc.local-only", Boolean.class, false))
			throw conflict("Public permit checks are disabled in local-only mode");
		if (!number.matches("[0-9]{8,16}"))
			throw bad("Enter the numeric San Francisco building permit number");
		String url = "https://data.sf.gov/resource/i98e-djp9.json?permit_number=" + number
				+ "&%24select=permit_number,filed_date,issued_date,status&%24order=data_as_of%20DESC&%24limit=1";
		var response = request("GET", URI.create(url), Map.of("Accept", "application/json"), null);
		if (response.status() != 200)
			throw conflict("San Francisco filing registry unavailable");
		var data = json.readTree(response.body());
		if (!data.isArray() || data.size() != 1)
			throw conflict("No published filing found for this number");
		var r = data.get(0);
		String date = r.path("filed_date").asString("");
		if (!number.equals(r.path("permit_number").asString("")) || !date.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}T.*"))
			throw conflict("Published record does not confirm filing");
		return new Filing(number, date.substring(0, 10), r.path("issued_date").asString(""),
				r.path("status").asString(""), url);
	}

	static boolean sameEvent(String expected, String actual) {
		var names = Set.of("UID", "DTSTART", "DTEND", "DESCRIPTION", "SUMMARY", "STATUS");
		return properties(expected, names).size() == names.size()
				&& properties(expected, names).equals(properties(actual, names));
	}

	private static Map<String, String> properties(String input, Set<String> names) {
		Map<String, String> result = new HashMap<>();
		boolean event = false;
		int count = 0;
		for (String line : input.replace("\r\n", "\n").replace("\n ", "").replace("\n\t", "").split("\n")) {
			if (line.equals("BEGIN:VEVENT")) {
				event = true;
				count++;
			}
			if (line.equals("END:VEVENT"))
				event = false;
			int colon = line.indexOf(':');
			if (!event || colon < 1)
				continue;
			String key = line.substring(0, colon).split(";", 2)[0];
			if (names.contains(key) && result.put(key, line.substring(colon + 1)) != null)
				return Map.of();
		}
		return count == 1 && !event ? result : Map.of();
	}

	private String paper(WorkflowApi.Case c, Target t, boolean send) {
		var f = c.fields();
		String ref = "zincc-" + c.id();
		var headers = Map.of("APCA-API-KEY-ID", setting("ALPACA_PAPER_KEY"), "APCA-API-SECRET-KEY",
				setting("ALPACA_PAPER_SECRET"), "Content-Type", "application/json");
		var order = Map.of("symbol", f.get("symbol"), "qty", f.get("quantity"), "side",
				f.get("side").toLowerCase(Locale.ROOT), "type", "limit", "limit_price", f.get("limit"), "time_in_force",
				"day", "client_order_id", ref);
		if (send) {
			var posted = request("POST", URI.create(t.destination()), headers, json.writeValueAsString(order));
			if (posted.status() / 100 != 2)
				throw conflict("Paper order needs reconciliation");
		}
		URI lookup = URI.create(t.destination() + ":by_client_order_id?client_order_id=" + ref);
		var fetched = request("GET", lookup, headers, null);
		if (fetched.status() != 200)
			throw conflict("Paper order has not been confirmed");
		JsonNode r = json.readTree(fetched.body());
		if (!ref.equals(r.path("client_order_id").asString(""))
				|| !f.get("symbol").equals(r.path("symbol").asString(""))
				|| !order.get("side").equals(r.path("side").asString(""))
				|| !"limit".equals(r.path("type").asString("")) || !"day".equals(r.path("time_in_force").asString(""))
				|| !equalAmount(f.get("quantity"), r.path("qty").asString(""))
				|| !equalAmount(f.get("limit"), r.path("limit_price").asString(""))
				|| !Set.of("new", "accepted", "pending_new", "partially_filled", "filled")
					.contains(r.path("status").asString("")))
			throw conflict("Broker data differs from the approved paper order");
		return t.destination() + "/" + UUID.fromString(r.path("id").asString(""));
	}

	private static boolean equalAmount(String a, String b) {
		try {
			return new java.math.BigDecimal(a).compareTo(new java.math.BigDecimal(b)) == 0;
		}
		catch (NumberFormatException e) {
			return false;
		}
	}

	Reply request(String method, URI uri, Map<String, String> headers, String body) {
		try {
			var builder = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(12));
			headers.forEach(builder::header);
			var response = http
				.send(builder
					.method(method,
							body == null ? HttpRequest.BodyPublishers.noBody()
									: HttpRequest.BodyPublishers.ofString(body))
					.build(), HttpResponse.BodyHandlers.ofInputStream());
			try (var stream = response.body()) {
				byte[] bytes = stream.readNBytes(65537);
				if (bytes.length > 65536)
					throw conflict("Provider response exceeded limit");
				return new Reply(response.statusCode(), new String(bytes, StandardCharsets.UTF_8));
			}
		}
		catch (InterruptedException ex) {
			Thread.currentThread().interrupt();
			throw conflict("Provider outcome needs checking");
		}
		catch (java.io.IOException ex) {
			throw conflict("Provider outcome needs checking");
		}
	}

}

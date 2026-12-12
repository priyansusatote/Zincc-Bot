package io.zincc.integrations;

import java.net.URI;
import java.net.http.*;
import java.time.*;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

final class CurrentWeather {

	private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).build();

	private final JsonMapper json;

	CurrentWeather(JsonMapper json) {
		this.json = json;
	}

	private static final Pattern CITY = Pattern.compile(
			"(?iu)^(?:(?:what(?:'s| is)|how(?:'s| is)|show(?: me)?|get|check|tell me|give me|please|the|today'?s?|current|live|right now)\\s+)*(?:weather|temperature)(?:\\s+(?:right now|now|today|like|currently|in|for|at))*\\s+([\\p{L}][\\p{L}.' -]{1,55}?)(?:\\s+(?:right now|now|today|please|currently))*[?.!]*$");

	// A location fragment is meaningful only immediately after a weather turn.
	private static final Pattern FOLLOW_UP = Pattern.compile(
			"(?iu)^(?:(?:and|what about|how about|same|now)\\s+(?:(?:in|at|for)\\s+)?|(?:in|at|for)\\s+)([\\p{L}][\\p{L}.' -]{1,55}?)(?:\\s+(?:please|right now|currently|instead|now|today))*[?!.]*$");

	static String city(String question, String previousAssistance) {
		var explicit = city(question);
		if (!explicit.isEmpty() || !"weather".equals(previousAssistance) || question.length() > 128)
			return explicit;
		var match = FOLLOW_UP.matcher(question.strip());
		if (!match.matches())
			return "";
		String place = match.group(1).strip();
		if (place.matches(
				"(?iu).*\\b(?:this|that|it|what|about|why|how|please|english|hindi|gujarati|marathi|spanish|french|german|celsius|fahrenheit|degrees|kelvin|detail|brief|table|json|code|python|mail|inbox|calendar|slack|compare|humidity|rain|wind|tonight|week|yours|same|write|show|explain|check|at|to)\\b.*"))
			return "";
		return city("weather in " + place);
	}

	static String city(String question) {
		var q = question.strip().replace('’', '\'');
		if (q.length() > 128 || q.matches("(?is).*\\b(?:send|post|share|email|password|token|secret)\\b.*"))
			return "";
		var m = CITY.matcher(q);
		if (!m.matches())
			m = Pattern.compile(
					"(?iu)^([\\p{L}][\\p{L}.' -]{1,55}?)\\s+(?:weather|temperature)(?:\\s+(?:right now|now|today))?[?.!]*$")
				.matcher(q);
		if (!m.matches())
			return "";
		var city = m.group(1).strip();
		return city.split(" +").length > 5 || city.matches(
				"(?iu).*\\b(?:weather|and|then|or|my|our|home|work|me|tomorrow|next|forecast|yesterday|tool|tools|api|access|data|app|is|in|right now|today|now|near|for)\\b.*")
						? "" : city;
	}

	JsonNode get(String url) throws Exception {
		var req = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(8)).GET().build();
		var res = http.send(req, HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(), 64000));
		if (res.statusCode() != 200 || res.body().length > 64000)
			throw ToolTransport.unavailable();
		return json.readTree(res.body());
	}

	String answer(String city) {
		try {
			var first = get("https://geocoding-api.open-meteo.com/v1/search?name=" + ToolCatalog.encode(city)
					+ "&count=3&language=en&format=json")
				.path("results")
				.path(0);
			if (!first.path("latitude").isNumber() || !first.path("longitude").isNumber())
				return "I couldn't locate that city. Try a nearby city or a different spelling.";
			String url = "https://api.open-meteo.com/v1/forecast?latitude=" + first.path("latitude").asDouble()
					+ "&longitude=" + first.path("longitude").asDouble()
					+ "&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,precipitation&timezone=auto";
			return format(first, get(url), url, Instant.now());
		}
		catch (InterruptedException e) {
			Thread.currentThread().interrupt();
		}
		catch (Exception unavailable) {
			/* No estimated values without a valid reading. */}
		return "I couldn't verify current conditions with Open-Meteo. Try again shortly.";
	}

	static String format(JsonNode city, JsonNode forecast, String url, Instant now) {
		var c = forecast.path("current");
		var time = LocalDateTime.parse(c.path("time").asString());
		var zone = ZoneId.of(forecast.path("timezone").asString());
		if (Duration.between(time.atZone(zone).toInstant(), now).abs().toMinutes() > 60)
			throw ToolTransport.unavailable();
		for (String k : java.util.List.of("temperature_2m", "apparent_temperature", "relative_humidity_2m",
				"wind_speed_10m", "precipitation"))
			if (!c.path(k).isNumber())
				throw ToolTransport.unavailable();
		return "## " + city.path("name").asString() + ", " + city.path("country").asString() + " · "
				+ c.path("temperature_2m") + " °C\n\nFeels like **" + c.path("apparent_temperature")
				+ " °C** · Humidity **" + c.path("relative_humidity_2m") + "%**\n\nWind " + c.path("wind_speed_10m")
				+ " km/h · Precipitation " + c.path("precipitation") + " mm\n\n[Open-Meteo](" + url
				+ ") · Modeled conditions for " + time.toString().replace('T', ' ') + " (" + zone + ").";
	}

}

package io.zincc.integrations;

import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import io.zincc.model.ModelGateway;
import io.zincc.research.WebResearch;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class AssistedChatTest {

	private final JsonMapper json = new JsonMapper();

	@Test
	void naturalRequests() {
		assertThat(CurrentWeather.city("what's the weather right now in rajkot")).isEqualTo("rajkot");
		assertThat(CurrentWeather.city("Current weather in New York?")).isEqualTo("New York");
		assertThat(CurrentWeather.city("Paris weather now")).isEqualTo("Paris");
		assertThat(CurrentWeather.city("Temperature in my home")).isEmpty();
		assertThat(AssistedChat.direct("which and how many tool you have accesible right now")).isEqualTo("inventory");
		assertThat(AssistedChat.direct("Research open source databases")).isEqualTo("research");
		assertThat(AssistedChat.direct("Research our private project then send on Slack")).isEmpty();
		assertThat(AssistedChat.direct("Explain the water cycle")).isEmpty();
	}

	@Test
	void locationChangesRequireWeatherContext() {
		assertThat(AssistedChat.direct("what's the weather currently at pune")).isEqualTo("weather");
		assertThat(AssistedChat.direct("in delhi", "weather")).isEqualTo("weather");
		assertThat(CurrentWeather.city("in delhi", "weather")).isEqualTo("delhi");
		assertThat(CurrentWeather.city("What about New Delhi?", "weather")).isEqualTo("New Delhi");
		assertThat(CurrentWeather.city("and in São Paulo instead", "weather")).isEqualTo("São Paulo");
		assertThat(CurrentWeather.city("for Mumbai right now", "weather")).isEqualTo("Mumbai");
		assertThat(AssistedChat.direct("in delhi")).isEmpty();
		assertThat(AssistedChat.direct("in delhi", "research")).isEmpty();
		for (var other : List.of("in Hindi", "in a table", "and send an email", "at my home", "in Delhi tomorrow",
				"what about humidity?", "what about my password", "and in Delhi then share it",
				"in Delhi &token=secret", "in Paris or Pune", "and explain this"))
			assertThat(CurrentWeather.city(other, "weather")).as(other).isEmpty();
	}

	@Test
	void readingMustBeFreshAndComplete() {
		var city = json.readTree("{\"name\":\"Kochi\",\"country\":\"India\"}");
		var reading = json.readTree(
				"""
						{"timezone":"Asia/Kolkata","current":{"time":"2026-12-12T11:30","temperature_2m":21,"apparent_temperature":23,"wind_speed_10m":6,"precipitation":0,"relative_humidity_2m":60}}
						""");
		var now = Instant.parse("2026-12-12T06:05:00Z");
		assertThat(CurrentWeather.format(city, reading, "https://example.org", now)).contains("Kochi", "21 °C", "11:30",
				"60%");
		assertThatThrownBy(() -> CurrentWeather.format(city, reading, "", now.plusSeconds(7200)))
			.hasMessageContaining("502");
	}

	@Test
	void plannerAndReviewerStartBeforeEitherFinishes() {
		var model = mock(ModelGateway.class);
		var barrier = new CyclicBarrier(2);
		when(model.text(eq("route"), anyString())).thenAnswer(inv -> {
			barrier.await(3, TimeUnit.SECONDS);
			return reactor.core.publisher.Mono.just(new ModelGateway.Result(null, inv.getArgument(1), null, "stop"));
		});
		var service = new AssistedChat(mock(WebResearch.class), model, mock(ToolTransport.class),
				mock(ChatDiscovery.class), mock(IntegrationStore.class), json, "otherProvider");
		var a = service.assist(UUID.randomUUID(), UUID.randomUUID(), "analysis", "Question", "route", s -> {
		});
		assertThat(a.prompt()).contains("Independently critique", "Suggest a concise approach");
		verify(model, times(2)).text(eq("route"), anyString());
		assertThat(service.assist(UUID.randomUUID(), UUID.randomUUID(), "weather", "Rajkot weather", "route", s -> {
		}).answer()).contains("disabled");
	}

}

package io.zincc.integrations;

import java.net.URI;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import tools.jackson.databind.json.JsonMapper;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class WorkflowProviderContractTest {

	final JsonMapper json = new JsonMapper();

	final IntegrationStore.Scope scope = new IntegrationStore.Scope(UUID.randomUUID(), UUID.randomUUID());

	final MockEnvironment env = new MockEnvironment().withProperty("ZINCC_PACK_WORKSPACE", scope.workspace().toString())
		.withProperty("ZINCC_PACK_OWNER", scope.owner().toString());

	WorkflowApi.Case sample(String pack, Map<String, String> fields) {
		return new WorkflowApi.Case(UUID.randomUUID(), pack, fields, "", "recorded", "", Instant.now());
	}

	WorkflowProviders.Reply response(Object body) {
		return new WorkflowProviders.Reply(200, json.writeValueAsString(body));
	}

	@Test
	void refundRequiresSeparateTestGrantAndChecksChargeAndReceipt() {
		env.setProperty("ZINCC_PACK_STRIPE_TEST_KEY", "sk_test_renew");
		var p = spy(new WorkflowProviders(env, json));
		assertThat(p.targets(scope)).doesNotContainKey("refund");
		env.setProperty("ZINCC_PACK_STRIPE_REFUND_TEST_KEY", "rk_test_refunds");
		var c = sample("refund", Map.of("amount", "1.23", "reference", "ch_synthetic", "ticket", "fixture"));
		var t = p.targets(scope).get("refund");
		var charge = URI.create("https://api.stripe.com/v1/charges/ch_synthetic");
		doReturn(response(Map.of("id", "ch_synthetic", "paid", true, "livemode", false, "currency", "usd",
				"amount_captured", 123, "amount_refunded", 0)))
			.when(p)
			.request(eq("GET"), eq(charge), anyMap(), isNull());
		doReturn(response(Map.of())).when(p)
			.request(eq("POST"), eq(URI.create(t.destination())), anyMap(), contains("amount=123"));
		var result = Map.of("id", "re_synthetic", "charge", "ch_synthetic", "metadata",
				Map.of("zincc_case", c.id().toString()), "amount", 123, "currency", "usd", "status", "succeeded");
		doReturn(response(Map.of("data", List.of())), response(Map.of("data", List.of(result)))).when(p)
			.request(eq("GET"), eq(URI.create(t.destination() + "?charge=ch_synthetic&limit=100")), anyMap(), isNull());
		assertThatThrownBy(() -> p.perform(scope, c, t, true)).hasMessageContaining("has not been found");
		assertThat(p.perform(scope, c, t, false)).endsWith("/re_synthetic");
		verify(p, times(1)).request(eq("POST"), any(), anyMap(), anyString());
		env.setProperty("zincc.local-only", "true");
		assertThat(p.targets(scope)).isEmpty();
	}

	@Test
	void paperRouteMatchesBrokerOrderAndRejectsMismatchedReceipts() {
		env.setProperty("ZINCC_PACK_ALPACA_PAPER_KEY", "test");
		env.setProperty("ZINCC_PACK_ALPACA_PAPER_SECRET", "fixture");
		var p = spy(new WorkflowProviders(env, json));
		var t = p.targets(scope).get("paper");
		var c = sample("paper", Map.of("symbol", "TEST", "quantity", "1", "side", "Buy", "limit", "12.50"));
		var id = UUID.randomUUID();
		var good = new HashMap<String, Object>(Map.of("id", id.toString(), "client_order_id", "zincc-" + c.id(),
				"symbol", "TEST", "side", "buy", "type", "limit", "time_in_force", "day", "qty", "1", "limit_price",
				"12.5", "status", "accepted"));
		var wrong = new HashMap<>(good);
		wrong.put("limit_price", "15");
		doReturn(response(Map.of())).when(p)
			.request(eq("POST"), eq(URI.create(t.destination())), anyMap(), anyString());
		doReturn(response(wrong), response(good)).when(p).request(eq("GET"), any(), anyMap(), isNull());
		assertThatThrownBy(() -> p.perform(scope, c, t, true)).hasMessageContaining("differs");
		assertThat(p.perform(scope, c, t, false)).isEqualTo(t.destination() + "/" + id);
	}

	@Test
	void plannerDiscardsValuesAbsentFromUserBrief() {
		var data = WorkflowAssistant.extract(json.readTree("{\"currency\":\"USD\",\"statement\":\"99.00\"}"),
				"Paid 17.00 USD", Set.of("currency", "statement"));
		assertThat(data).containsExactlyEntriesOf(Map.of("currency", "USD"));
		assertThatThrownBy(
				() -> WorkflowAssistant.extract(json.readTree("{\"currency\":123}"), "Paid 123", Set.of("currency")))
			.hasMessageContaining("502");
		assertThatThrownBy(
				() -> WorkflowAssistant.extract(json.readTree("{\"send\":\"now\"}"), "send now", Set.of("currency")))
			.hasMessageContaining("unknown fields");
	}

	@Test
	void registryRequiresNumericIdentifierAndMatchingIndependentFiling() {
		var p = spy(new WorkflowProviders(env, json));
		assertThatThrownBy(() -> p.filing("invalid")).hasMessageContaining("numeric");
		doReturn(response(List
			.of(Map.of("permit_number", "000000000001", "filed_date", "2025-02-01T00:00:00", "status", "issued"))))
			.when(p)
			.request(eq("GET"), any(), anyMap(), isNull());
		assertThat(p.filing("000000000001").filed()).isEqualTo("2025-02-01");
		assertThatThrownBy(() -> p.filing("000000000002")).hasMessageContaining("does not confirm");
	}

}

package io.zincc.integrations;

import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.json.JsonMapper;
import static org.assertj.core.api.Assertions.*;

@EnabledIfEnvironmentVariable(named = "ZINCC_TEST_FRAPPE_ORIGIN", matches = "http://127[.]0[.]0[.]1:[0-9]+")
class WorkflowErpTest {

	@Test
	@EnabledIfEnvironmentVariable(named = "ZINCC_TEST_HRMS_APPLICANT", matches = ".+")
	void verifiesNoteOnRealApplicant() {
		var scope = new IntegrationStore.Scope(UUID.randomUUID(), UUID.randomUUID());
		var env = new MockEnvironment().withProperty("ZINCC_PACK_WORKSPACE", scope.workspace().toString())
			.withProperty("ZINCC_PACK_OWNER", scope.owner().toString())
			.withProperty("ZINCC_PACK_FRAPPE_PACKS", "recruiting")
			.withProperty("ZINCC_PACK_FRAPPE_ORIGIN", System.getenv("ZINCC_TEST_FRAPPE_ORIGIN"))
			.withProperty("ZINCC_PACK_FRAPPE_KEY", System.getenv("ZINCC_TEST_FRAPPE_KEY"))
			.withProperty("ZINCC_PACK_FRAPPE_SECRET", System.getenv("ZINCC_TEST_FRAPPE_SECRET"));
		var providers = new WorkflowProviders(env, new JsonMapper());
		var fields = Map.of("reference", System.getenv("ZINCC_TEST_HRMS_APPLICANT"), "criterion", "SQL", "evidence",
				"Completed a synthetic SQL exercise", "source", "https://example.org/fixture");
		var c = new WorkflowApi.Case(UUID.randomUUID(), "recruiting", fields, "", "recorded", "", Instant.now());
		var target = providers.targets(scope).get("recruiting");
		var receipt = providers.perform(scope, c, target, true);
		assertThat(receipt).startsWith(target.destination() + "/api/resource/Comment/");
		assertThat(providers.perform(scope, c, target, false)).isEqualTo(receipt);
	}

	@Test
	void verifiesCrmAndSupportThroughIsolatedMailTransport() throws Exception {
		var scope = new IntegrationStore.Scope(UUID.randomUUID(), UUID.randomUUID());
		var env = new MockEnvironment().withProperty("ZINCC_PACK_WORKSPACE", scope.workspace().toString())
			.withProperty("ZINCC_PACK_OWNER", scope.owner().toString())
			.withProperty("ZINCC_PACK_FRAPPE_ORIGIN", System.getenv("ZINCC_TEST_FRAPPE_ORIGIN"))
			.withProperty("ZINCC_PACK_FRAPPE_PACKS", "sales,support")
			.withProperty("ZINCC_PACK_FRAPPE_KEY", System.getenv("ZINCC_TEST_FRAPPE_KEY"))
			.withProperty("ZINCC_PACK_FRAPPE_SECRET", System.getenv("ZINCC_TEST_FRAPPE_SECRET"));
		var providers = new WorkflowProviders(env, new JsonMapper());
		String address = System.getenv("ZINCC_TEST_FRAPPE_RECIPIENT");
		for (String pack : List.of("sales", "support")) {
			var fields = Map.of("reference",
					pack.equals("sales") ? address : System.getenv("ZINCC_TEST_FRAPPE_ISSUE") + "/fixture", "recipient",
					address, "message", "Synthetic message for the isolated capture.");
			var c = new WorkflowApi.Case(UUID.randomUUID(), pack, fields, "", "recorded", "", Instant.now());
			var target = providers.targets(scope).get(pack);
			String receipt = "";
			for (int i = 0; i < 18; i++) {
				try {
					receipt = providers.perform(scope, c, target, i == 0);
					break;
				}
				catch (ResponseStatusException ex) {
					if (!Objects.toString(ex.getReason(), "").contains("confirmed the reviewed communication"))
						throw ex;
					Thread.sleep(1200);
				}
			}
			assertThat(receipt).startsWith(target.destination() + "/api/resource/Communication/");
		}
	}

}

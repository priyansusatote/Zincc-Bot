package io.zincc.integrations;

import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import static io.zincc.integrations.IntegrationStore.*;

final class WorkflowFrappe {

	private final WorkflowProviders transport;

	private final JsonMapper json;

	private final Map<String, String> headers;

	WorkflowFrappe(WorkflowProviders transport, JsonMapper json, String key, String secret) {
		this.transport = transport;
		this.json = json;
		headers = Map.of("Authorization", "token " + key + ":" + secret, "Content-Type", "application/json");
	}

	static void validate(WorkflowApi.Case c) {
		String ref = c.fields().get("reference");
		if (c.pack().equals("sales") && !email(ref))
			throw bad("Use the CRM lead's exact email as the reference");
		if (c.pack().equals("support")
				&& (!email(c.fields().get("recipient")) || !ref.matches("[A-Za-z0-9_-]+/[A-Za-z0-9_-]+")))
			throw bad("Enter the Frappe issue ID, a reply reference and a single reporter email");
		if (c.pack().equals("recruiting") && !ref.matches("[A-Za-z0-9@._-]{1,160}"))
			throw bad("Enter the exact ATS application ID");
	}

	private static boolean email(String s) {
		return s != null && s.matches("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+[.][A-Za-z]{2,63}");
	}

	private static String encode(String s) {
		return URLEncoder.encode(s, StandardCharsets.UTF_8).replace("+", "%20");
	}

	private static String html(String s) {
		return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\n", "<br>");
	}

	private JsonNode call(String base, String method, String path, Object payload) {
		var response = transport.request(method, URI.create(base + path), headers,
				payload == null ? null : json.writeValueAsString(payload));
		if (response.status() / 100 != 2)
			throw conflict("Frappe could not confirm the requested record");
		return json.readTree(response.body());
	}

	private JsonNode rows(String base, String type, Map<String, String> filter, List<String> fields) {
		return call(base, "GET", "/api/resource/" + encode(type) + "?limit_page_length=2&filters="
				+ encode(json.writeValueAsString(filter)) + "&fields=" + encode(json.writeValueAsString(fields)), null)
			.path("data");
	}

	private static JsonNode one(JsonNode records) {
		if (!records.isArray() || records.size() != 1)
			throw conflict("Frappe must return exactly one matching record");
		return records.get(0);
	}

	String perform(WorkflowApi.Case c, WorkflowProviders.Target t, boolean send) {
		validate(c);
		String base = t.destination();
		var f = c.fields();
		String ref = f.get("reference");
		if (c.pack().equals("recruiting")) {
			String note = "<p>" + html(f.get("criterion")) + " — " + html(f.get("evidence")) + "</p><p>"
					+ html(f.get("source")) + "</p><p>Zincc " + c.id() + "</p>";
			var filter = Map.of("comment_type", "Comment", "reference_doctype", "Job Applicant", "reference_name", ref,
					"content", note);
			if (send) {
				var applicant = call(base, "GET", "/api/resource/Job%20Applicant/" + encode(ref), null).path("data");
				if (!ref.equals(applicant.path("name").asString("")))
					throw conflict("ATS application changed");
				call(base, "POST", "/api/resource/Comment", filter);
			}
			var row = one(rows(base, "Comment", filter, List.of("name", "content")));
			if (!note.equals(row.path("content").asString("")))
				throw conflict("ATS note differs");
			return base + "/api/resource/Comment/" + encode(ProviderClient.required(row, "name"));
		}
		boolean sales = c.pack().equals("sales");
		String doc = sales ? "Lead" : "Issue";
		String recipient = sales ? ref : f.get("recipient");
		String name;
		if (sales) {
			var lead = one(rows(base, "Lead", Map.of("email_id", recipient), List.of("name", "email_id")));
			if (!recipient.equalsIgnoreCase(lead.path("email_id").asString("")))
				throw conflict("CRM lead changed");
			name = ProviderClient.required(lead, "name");
		}
		else {
			name = ref.split("/", 2)[0];
			var issue = call(base, "GET", "/api/resource/Issue/" + encode(name), null).path("data");
			if (!name.equals(issue.path("name").asString(""))
					|| !recipient.equalsIgnoreCase(issue.path("raised_by").asString("")))
				throw conflict("Reporter differs from reviewed recipient");
		}
		String subject = "Zincc " + (sales ? "outreach " : "reply ") + c.id();
		String body = "<p>" + html(f.get("message")) + "</p>";
		if (send)
			call(base, "POST", "/api/method/frappe.core.doctype.communication.email.make", Map.of("doctype", doc,
					"name", name, "subject", subject, "content", body, "recipients", recipient, "send_email", true));
		var mail = one(rows(base, "Communication",
				Map.of("subject", subject, "reference_doctype", doc, "reference_name", name),
				List.of("name", "recipients", "content", "delivery_status")));
		if (!recipient.equalsIgnoreCase(mail.path("recipients").asString(""))
				|| !body.equals(mail.path("content").asString(""))
				|| !Set.of("Sent", "Opened", "Read", "Clicked").contains(mail.path("delivery_status").asString("")))
			throw conflict("Frappe has not confirmed the reviewed communication was sent");
		return base + "/api/resource/Communication/" + encode(ProviderClient.required(mail, "name"));
	}

}

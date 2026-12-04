package io.zincc.integrations;

import java.time.Instant;
import java.math.BigDecimal;
import java.util.*;
import io.zincc.identity.SessionPrincipal;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import static io.zincc.integrations.IntegrationStore.*;

@RestController
@Profile("agents & oidc")
@RequestMapping(IntegrationApi.BASE + "/workflows/offers")
class WorkflowBookings {

	static final String TERMS = "Unpaid reservation. Cancel in Zincc before expiry to release the slot.";

	record Offer(UUID id, String itinerary, String currency, String price, String terms, Instant expires, int capacity,
			int available) {
	}

	record NewOffer(UUID id, String itinerary, String currency, String price, Instant expires, int capacity) {
	}

	private final IntegrationStore store;

	private final SessionPrincipal principals;

	private static final RowMapper<Offer> ROW = (rs, n) -> new Offer(rs.getObject("id", UUID.class),
			rs.getString("itinerary"), rs.getString("currency"), rs.getBigDecimal("price").toPlainString(),
			rs.getString("terms"), rs.getTimestamp("expires_at").toInstant(), rs.getInt("capacity"),
			rs.getInt("available"));

	WorkflowBookings(IntegrationStore store, SessionPrincipal principals) {
		this.store = store;
		this.principals = principals;
	}

	private Scope scope(OidcUser user, UUID workspace) {
		return new Scope(workspace, principals.resolve(user).orElseThrow(IntegrationStore::missing));
	}

	@GetMapping
	List<Offer> offers(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace) {
		return store.scoped(scope(user, workspace), () -> store.db
			.query("SELECT * FROM zincc.workflow_offer WHERE expires_at>now() ORDER BY expires_at,id LIMIT 100", ROW));
	}

	@PostMapping
	Offer publish(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace, @RequestBody NewOffer cmd) {
		return store.scoped(scope(user, workspace), () -> {
			if (!Boolean.TRUE.equals(store.db.queryForObject(
					"SELECT EXISTS(SELECT 1 FROM zincc.workspace_membership WHERE role='owner')", Boolean.class)))
				throw missing();
			String title = WorkflowPacks.text(cmd.itinerary(), 240, false);
			String code = WorkflowPacks.text(cmd.currency(), 3, false).toUpperCase(Locale.ROOT);
			BigDecimal price;
			try {
				int scale = Currency.getInstance(code).getDefaultFractionDigits();
				if (scale < 0 || !Objects.toString(cmd.price(), "").matches("[0-9]{1,12}([.][0-9]{1,6})?"))
					throw new IllegalArgumentException();
				price = new BigDecimal(cmd.price()).setScale(scale, java.math.RoundingMode.UNNECESSARY);
			}
			catch (IllegalArgumentException | ArithmeticException ex) {
				throw bad("Invalid offer currency or price");
			}
			Instant now = Instant.now();
			if (cmd.id() == null || cmd.expires() == null || !cmd.expires().isAfter(now)
					|| cmd.expires().isAfter(now.plusSeconds(86400L * 730)) || cmd.capacity() < 1
					|| cmd.capacity() > 1000)
				throw bad("Check the expiry and capacity");
			var expires = cmd.expires().truncatedTo(java.time.temporal.ChronoUnit.MILLIS);
			store.db.update("INSERT INTO zincc.workflow_offer VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
					workspace, cmd.id(), title, code, price, TERMS, java.sql.Timestamp.from(expires), cmd.capacity(),
					cmd.capacity());
			var offer = store.db.queryForObject("SELECT * FROM zincc.workflow_offer WHERE id=?", ROW, cmd.id());
			if (!offer.itinerary().equals(title) || !offer.currency().equals(code)
					|| !offer.price().equals(price.toPlainString()) || offer.capacity() != cmd.capacity()
					|| !offer.expires().equals(expires))
				throw conflict("Offer ID already used");
			return offer;
		});
	}

	static String reference(UUID id) {
		return "offer/" + id;
	}

	static void update(IntegrationStore store, WorkflowApi.Case c, boolean cancel) {
		if (!c.pack().equals("booking") || !c.fields().get("reference").matches("offer/" + WorkflowPacks.UUID_PATTERN))
			throw bad("Choose a workspace offer first");
		UUID id = UUID.fromString(c.fields().get("reference").substring(6));
		var offer = store.db
			.query("SELECT * FROM zincc.workflow_offer WHERE id=? AND expires_at>now() FOR UPDATE", ROW, id)
			.stream()
			.findFirst()
			.orElseThrow(() -> conflict("Offer expired or unavailable"));
		var f = c.fields();
		if (!offer.itinerary().equals(f.get("itinerary")) || !offer.terms().equals(f.get("terms"))
				|| !offer.currency().equals(f.get("currency"))
				|| new BigDecimal(offer.price()).compareTo(new BigDecimal(f.get("quote"))) != 0)
			throw conflict("Offer differs from reviewed itinerary or price");
		if (!cancel && offer.available() <= 0)
			throw conflict("No slots remain");
		store.db.update("UPDATE zincc.workflow_offer SET available=available+? WHERE id=?", cancel ? 1 : -1, id);
	}

}

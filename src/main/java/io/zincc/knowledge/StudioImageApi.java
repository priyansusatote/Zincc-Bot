package io.zincc.knowledge;

import io.zincc.identity.SessionPrincipal;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import reactor.core.publisher.Mono;

@RestController
@Profile("oidc & knowledge")
@RequestMapping("/api/workspaces/{workspace}/studio/images")
class StudioImageApi {

	private final SessionPrincipal principals;

	private final KnowledgeStore store;

	private final StudioImages images;

	StudioImageApi(SessionPrincipal principals, KnowledgeStore store, StudioImages images) {
		this.principals = principals;
		this.store = store;
		this.images = images;
	}

	private KnowledgeStore.Scope member(OidcUser user, UUID workspace) {
		var s = new KnowledgeStore.Scope(workspace, principals.resolve(user).orElseThrow(KnowledgeStore::missing));
		return store.scoped(s, () -> s);
	}

	@GetMapping
	StudioImages.Capability capability(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace) {
		member(user, workspace);
		return images.capability();
	}

	@PostMapping("/{attempt}")
	Mono<StudioImages.Output> request(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace,
			@PathVariable UUID attempt, @RequestBody StudioImages.Input input) {
		var scope = member(user, workspace);
		return images.run(new StudioImages.Key(scope, attempt), input)
			.publishOn(reactor.core.scheduler.Schedulers.boundedElastic())
			.map(result -> store.scoped(scope, () -> result));
	}

	@DeleteMapping("/{attempt}")
	void cancel(@AuthenticationPrincipal OidcUser user, @PathVariable UUID workspace, @PathVariable UUID attempt) {
		images.cancel(new StudioImages.Key(member(user, workspace), attempt));
	}

}

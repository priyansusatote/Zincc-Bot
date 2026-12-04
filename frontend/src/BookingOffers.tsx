import { useEffect, useState } from "react";
import { client, type Session } from "./client";
import type { components } from "./generated/api";
type Offer = components["schemas"]["WorkflowOffer"];
const path = "/api/workspaces/{workspaceId}/integrations/workflows/offers";
export function BookingOffers({
	workspace,
	session,
	canPublish,
	choose,
	revision,
}: {
	workspace: string;
	session: Session;
	canPublish: boolean;
	choose: (o: Offer) => void;
	revision: number;
}) {
	const [offers, setOffers] = useState<Offer[]>([]);
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const [attempt, setAttempt] = useState(() => crypto.randomUUID());
	// biome-ignore lint/correctness/useExhaustiveDependencies: refresh capacity after a booking or cancellation.
	useEffect(() => {
		const ctl = new AbortController();
		void client
			.GET(path, {
				params: { path: { workspaceId: workspace } },
				signal: ctl.signal,
			})
			.then((r) => {
				if (ctl.signal.aborted) return;
				if (!r.data) throw Error();
				setOffers(r.data);
			})
			.catch(() => {
				if (!ctl.signal.aborted) setError("Couldn’t load workspace offers.");
			});
		return () => ctl.abort();
	}, [workspace, revision]);
	return (
		<section aria-label="Workspace offers">
			<h4>Workspace reservations</h4>
			{error && <p role="alert">{error}</p>}
			{offers.map((o) => (
				<p key={o.id}>
					{o.itinerary} · {o.price} {o.currency} · {o.available} slots{" "}
					<button
						type="button"
						disabled={!o.available}
						onClick={() => choose(o)}
					>
						Use offer
					</button>
				</p>
			))}
			{canPublish && (
				<details>
					<summary>Publish a workspace offer</summary>
					<form
						onSubmit={async (e) => {
							e.preventDefault();
							if (busy) return;
							const form = e.currentTarget;
							const data = new FormData(form);
							setBusy(true);
							setError("");
							try {
								const r = await client.POST(path, {
									params: { path: { workspaceId: workspace } },
									headers: { [session.csrfHeader]: session.csrfToken },
									body: {
										id: attempt,
										itinerary: String(data.get("itinerary")),
										currency: String(data.get("currency")),
										price: String(data.get("price")),
										capacity: Number(data.get("capacity")),
										expires: new Date(
											String(data.get("expires")),
										).toISOString(),
									},
								});
								if (!r.data) throw Error();
								const offer = r.data;
								setOffers((all) => [
									offer,
									...all.filter((o) => o.id !== offer.id),
								]);
								setAttempt(crypto.randomUUID());
								form.reset();
							} catch {
								setError(
									"Couldn’t publish. Check your owner access, currency, price and future expiry.",
								);
							} finally {
								setBusy(false);
							}
						}}
					>
						<label>
							Slot or itinerary
							<input name="itinerary" maxLength={240} required />
						</label>
						<label>
							Offer currency
							<input name="currency" maxLength={3} required />
						</label>
						<label>
							Offer price
							<input name="price" inputMode="decimal" required />
						</label>
						<label>
							Capacity
							<input
								type="number"
								name="capacity"
								defaultValue={1}
								min={1}
								max={1000}
								required
							/>
						</label>
						<label>
							Offer expires (local time)
							<input type="datetime-local" name="expires" required />
						</label>
						<button type="submit" disabled={busy}>
							Publish offer to workspace
						</button>
					</form>
				</details>
			)}
		</section>
	);
}

export function briefingTime(instant: string, zone: string) {
	const date = new Date(instant);
	const options: Intl.DateTimeFormatOptions = {
		weekday: "short",
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
		timeZoneName: "short",
	};
	try {
		return date.toLocaleString(undefined, { ...options, timeZone: zone });
	} catch {
		return date.toLocaleString(undefined, options);
	}
}

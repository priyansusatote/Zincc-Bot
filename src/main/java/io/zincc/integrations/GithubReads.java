package io.zincc.integrations;

import java.util.regex.Pattern;

// Only complete, unambiguous read requests bypass model planning.
final class GithubReads {

	private static final String ISSUES = "issu+e+s*";

	private static final String PREFIX = "(?:(?:please )?(?:show|list|get|find)(?: me)? )?(?:(?:my|our|the) )?(?:open )?(?:github )?";

	private static final Pattern LIST = Pattern.compile(PREFIX + ISSUES + "[?!.]*", Pattern.CASE_INSENSITIVE);

	private static final String LOGIN = "[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?";

	private static final Pattern ASSIGNED = Pattern.compile(
			"(?:" + PREFIX + ISSUES + "|anything|what(?:'s| is)) assigned to (me|@" + LOGIN + ")[?!.]*",
			Pattern.CASE_INSENSITIVE);

	private static final Pattern MINE = Pattern.compile("(?:only mine|just mine|what about mine|and mine)[?!.]*",
			Pattern.CASE_INSENSITIVE);

	private GithubReads() {
	}

	static String action(String request, boolean githubContext) {
		var text = request.strip().replaceAll("\\s+", " ");
		if (text.matches("(?i)" + PREFIX + "(?:pull requests?|prs)[?!.]*"))
			return "pulls";
		if (text.matches("(?i)" + PREFIX + "(?:(?:latest|recent) )?commits?[?!.]*"))
			return "commits";
		if (LIST.matcher(text).matches())
			return "list";
		if (ASSIGNED.matcher(text).matches() || (githubContext && MINE.matcher(text).matches()))
			return "assigned";
		return "";
	}

	static String handle(String request) {
		var match = ASSIGNED.matcher(request.strip().replaceAll("\\s+", " "));
		if (!match.matches() || !match.group(1).startsWith("@"))
			return "";
		var login = match.group(1).substring(1);
		if (login.equalsIgnoreCase("none"))
			return "";
		return login;
	}

}

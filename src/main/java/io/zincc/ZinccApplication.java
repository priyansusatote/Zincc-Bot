package io.zincc;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class ZinccApplication {

	public static void main(String[] args) {
		if (args.length == 1 && "--migrate".equals(args[0])) {
			var migration = org.flywaydb.core.Flyway.configure()
				.dataSource(System.getenv("FLYWAY_URL"), System.getenv("FLYWAY_USER"), System.getenv("FLYWAY_PASSWORD"))
				.defaultSchema("zincc")
				.cleanDisabled(true)
				.load();
			migration.migrate();
			migration.validate();
			return;
		}
		SpringApplication.run(ZinccApplication.class, args);
	}

}

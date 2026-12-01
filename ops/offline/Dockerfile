FROM eclipse-temurin@sha256:e7c82c0971967388515e64f063e4dd5a162c5250991ba514a3f33d2146037185
WORKDIR /opt/zincc
COPY --chmod=0444 app.jar /opt/zincc/app.jar
USER 10001:10001
ENTRYPOINT ["java", "-jar", "/opt/zincc/app.jar"]
